import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_INSTITUTION_ID } from './data/aiouSeed';
import type {
  AdminUser,
  AppLanguage,
  AppView,
  Building,
  PublicCampusPayload,
  RoutingMode,
} from './types/campus';
import { ApiError, fetchPublicCampus } from './utils/api';
import { DashboardView } from './components/DashboardView';
import { DirectoryView } from './components/DirectoryView';
import { EscortRequestModal } from './components/EscortRequestModal';
import { GatePassView } from './components/GatePassView';
import { NavigateView } from './components/NavigateView';
import { ReportBarrierModal } from './components/ReportBarrierModal';
import { StartupScreen, type StartupRoleChoice } from './components/StartupScreen';
import { TopBar } from './components/TopBar';
import { TransportView } from './components/TransportView';

interface RouteParams {
  view: AppView;
  gateId: string;
  gateMode: 'check-in' | 'standees';
  scannedViaLink: boolean;
  requestedInstitution: string;
  fromBuildingId: string;
  toBuildingId: string;
  routingMode: RoutingMode;
  passCode: string | null;
  receiptToken: string | null;
  autostart: boolean;
  hasDeepLink: boolean;
}

const VALID_VIEWS = new Set<AppView>([
  'navigate',
  'directory',
  'transport',
  'gate-pass',
  'dashboard',
]);
const VALID_MODES = new Set<RoutingMode>(['wheelchair', 'standard', 'visual', 'shaded']);

function readUrlRoute(): RouteParams {
  if (typeof window === 'undefined') {
    return {
      view: 'navigate',
      gateId: 'aiou-gate-1',
      gateMode: 'standees',
      scannedViaLink: false,
      requestedInstitution: DEFAULT_INSTITUTION_ID,
      fromBuildingId: 'aiou-gate-1',
      toBuildingId: 'aiou-central-library',
      routingMode: 'wheelchair',
      passCode: null,
      receiptToken: null,
      autostart: false,
      hasDeepLink: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawView = params.get('view') as AppView | null;
  const view: AppView = rawView && VALID_VIEWS.has(rawView) ? rawView : 'navigate';
  const gateId = params.get('gate') || 'aiou-gate-1';
  const rawMode = params.get('mode');
  const passCode = params.get('pass')?.trim() || null;
  const receiptToken = params.get('token')?.trim() || null;
  const gateMode: 'check-in' | 'standees' =
    rawMode === 'check-in' || rawMode === 'pass' || params.has('gate') || Boolean(passCode)
      ? 'check-in'
      : 'standees';
  const scannedViaLink = view === 'gate-pass' && params.has('gate');
  const requestedInstitution = params.get('institution') || DEFAULT_INSTITUTION_ID;
  const fromBuildingId = params.get('from')?.trim() || 'aiou-gate-1';
  const toBuildingId = params.get('to')?.trim() || 'aiou-central-library';
  const rawRoutingMode = params.get('mode') as RoutingMode | null;
  const routingMode: RoutingMode =
    view === 'navigate' && rawRoutingMode && VALID_MODES.has(rawRoutingMode)
      ? rawRoutingMode
      : 'wheelchair';
  const autostart = params.get('autostart') === '1';
  const hasDeepLink =
    params.has('view') ||
    params.has('gate') ||
    params.has('pass') ||
    params.has('from') ||
    params.has('to');
  return {
    view,
    gateId,
    gateMode,
    scannedViaLink,
    requestedInstitution,
    fromBuildingId,
    toBuildingId,
    routingMode,
    passCode,
    receiptToken,
    autostart,
    hasDeepLink,
  };
}

function pushUrlRoute(view: AppView, extras: Record<string, string | undefined> = {}): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams();
  if (view !== 'navigate') {
    params.set('view', view);
  }
  for (const [key, val] of Object.entries(extras)) {
    if (val) params.set(key, val);
  }
  const query = params.toString();
  const nextUrl = query ? `/?${query}` : '/';
  if (window.location.pathname + window.location.search !== nextUrl) {
    window.history.pushState({}, '', nextUrl);
  }
}

export function App() {
  const initial = readUrlRoute();
  const [institutionId] = useState<string>(DEFAULT_INSTITUTION_ID);
  const [activeView, setActiveView] = useState<AppView>(initial.view);
  const [gatePassGateId, setGatePassGateId] = useState<string>(initial.gateId);
  const [gatePassMode, setGatePassMode] = useState<'check-in' | 'standees'>(initial.gateMode);
  const [scannedViaLink, setScannedViaLink] = useState<boolean>(initial.scannedViaLink);
  const [initialPassCode, setInitialPassCode] = useState<string | null>(initial.passCode);
  const [initialReceiptToken, setInitialReceiptToken] = useState<string | null>(initial.receiptToken);
  const [showStartup, setShowStartup] = useState<boolean>(
    !initial.autostart && !initial.hasDeepLink,
  );
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(false);

  const [campus, setCampus] = useState<PublicCampusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unconfiguredNotice, setUnconfiguredNotice] = useState<string | null>(
    initial.requestedInstitution !== DEFAULT_INSTITUTION_ID
      ? `Requested institution "${initial.requestedInstitution}" is not yet configured. Showing the active pilot campus: Allama Iqbal Open University (AIOU), Sector H-8, Islamabad.`
      : null,
  );

  // Wayfinding state (defaults to step-free wheelchair path from Gate 1 to Central Library)
  const [fromBuildingId, setFromBuildingId] = useState(initial.fromBuildingId);
  const [toBuildingId, setToBuildingId] = useState(initial.toBuildingId);
  const [routingMode, setRoutingMode] = useState<RoutingMode>(initial.routingMode);

  // Accessibility reading & bilingual UI preferences
  const [highContrast, setHighContrast] = useState(false);
  const [largeText, setLargeText] = useState(false);
  const [language, setLanguage] = useState<AppLanguage>('en');

  // Barrier report & wheelchair escort dialog state
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportBuilding, setReportBuilding] = useState<Building | null>(null);
  const [escortModalOpen, setEscortModalOpen] = useState(false);
  const [escortPickupId, setEscortPickupId] = useState<string | undefined>(undefined);
  const [escortDestId, setEscortDestId] = useState<string | undefined>(undefined);

  // Staff Bearer session held strictly in React memory (never persisted in browser storage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AdminUser | null>(null);

  const loadCampus = useCallback(async () => {
    try {
      const payload = await fetchPublicCampus(institutionId);
      setCampus(payload);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to load AIOU Sector H-8 campus data.',
      );
    } finally {
      setLoading(false);
    }
  }, [institutionId]);

  useEffect(() => {
    loadCampus();
  }, [loadCampus]);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const parsed = readUrlRoute();
      setActiveView(parsed.view);
      setGatePassGateId(parsed.gateId);
      setGatePassMode(parsed.gateMode);
      setScannedViaLink(parsed.scannedViaLink);
      setInitialPassCode(parsed.passCode);
      setInitialReceiptToken(parsed.receiptToken);
      setFromBuildingId(parsed.fromBuildingId);
      setToBuildingId(parsed.toBuildingId);
      setRoutingMode(parsed.routingMode);
      setShowStartup(!parsed.autostart && !parsed.hasDeepLink);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.contrast = highContrast ? 'high' : 'normal';
  }, [highContrast]);

  useEffect(() => {
    document.documentElement.dataset.textScale = largeText ? 'large' : 'normal';
  }, [largeText]);

  useEffect(() => {
    document.documentElement.lang = language === 'ur' ? 'ur' : 'en';
  }, [language]);

  const toggleLanguage = () => setLanguage((prev) => (prev === 'en' ? 'ur' : 'en'));

  const openEscortModal = (pickupId?: string, destId?: string) => {
    setEscortPickupId(pickupId);
    setEscortDestId(destId);
    setEscortModalOpen(true);
  };

  const navigateToView = (view: AppView) => {
    setActiveView(view);
    setInitialPassCode(null);
    setInitialReceiptToken(null);
    if (view === 'gate-pass') {
      setGatePassMode('standees');
      setScannedViaLink(false);
      pushUrlRoute('gate-pass', { mode: 'standees', institution: institutionId });
    } else {
      pushUrlRoute(view);
    }
    window.scrollTo({ top: 0 });
  };

  const openGateCheckIn = (gateId: string) => {
    setGatePassGateId(gateId);
    setGatePassMode('check-in');
    setScannedViaLink(true);
    setInitialPassCode(null);
    setInitialReceiptToken(null);
    setActiveView('gate-pass');
    pushUrlRoute('gate-pass', { mode: 'check-in', gate: gateId, institution: institutionId });
    window.scrollTo({ top: 0 });
  };

  const handleRouteToBuilding = (buildingId: string) => {
    setToBuildingId(buildingId);
    setActiveView('navigate');
    pushUrlRoute('navigate');
    window.scrollTo({ top: 0 });
  };

  const handleNavigateFromGate = (gateId: string, destinationBuildingId: string) => {
    setFromBuildingId(gateId);
    setToBuildingId(destinationBuildingId);
    setRoutingMode('wheelchair');
    setActiveView('navigate');
    pushUrlRoute('navigate');
    window.scrollTo({ top: 0 });
  };

  const handleStartupChoice = (choice: StartupRoleChoice) => {
    setShowStartup(false);
    if (choice === 'visitor') {
      openGateCheckIn('aiou-gate-1');
      return;
    }
    if (choice === 'student') {
      setFromBuildingId('aiou-gate-1');
      setToBuildingId('aiou-central-library');
      setRoutingMode('wheelchair');
      navigateToView('navigate');
      return;
    }
    if (choice === 'admin') {
      navigateToView('dashboard');
      return;
    }
    navigateToView('navigate');
  };

  const quotaBanner = quotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (showStartup) {
    return (
      <>
        {quotaBanner}
        <StartupScreen
          campus={campus}
          language={language}
          onToggleLanguage={toggleLanguage}
          onSelectRole={handleStartupChoice}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8F6] text-[#102019] relative">
      {/* Fixed very dim AIOU emblem watermark across the entire app */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 flex items-center justify-center overflow-hidden"
      >
        <img
          src="/assets/aistudio/image_deee92d0.png"
          alt=""
          className="w-[min(65vw,560px)] h-auto opacity-[0.12] brightness-110 contrast-150 select-none mix-blend-multiply"
        />
      </div>

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#0B5D3B] focus:text-white focus:rounded-lg focus:text-sm"
      >
        Skip to main content
      </a>

      {quotaBanner}

      <TopBar
        activeView={activeView}
        onNavigate={navigateToView}
        onQuickGateScan={() => openGateCheckIn('aiou-gate-1')}
        onOpenStartup={() => setShowStartup(true)}
      />

      {unconfiguredNotice && (
        <div className="relative z-10 bg-[#FDF6E9] border-b border-[#E7CE9C] px-4 py-2.5 text-center text-xs text-[#6E4404] flex items-center justify-center gap-3">
          <span>{unconfiguredNotice}</span>
          <button
            type="button"
            onClick={() => setUnconfiguredNotice(null)}
            className="font-semibold underline underline-offset-2 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <main id="main-content" className="relative z-10 flex-1">
        {loading ? (
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-5">
            <div className="h-7 w-72 bg-[#E6ECE7] rounded animate-pulse" />
            <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5">
              <div className="h-[580px] bg-white border border-[#DDE3DF] rounded-xl animate-pulse" />
              <div className="h-[580px] bg-[#E9EFEA] border border-[#DDE3DF] rounded-xl animate-pulse" />
            </div>
          </div>
        ) : loadError || !campus ? (
          <div className="max-w-md mx-auto px-4 py-16 text-center space-y-3">
            <h1 className="font-display text-xl font-bold text-[#0F1F18]">
              Campus data unavailable
            </h1>
            <p className="text-sm text-[#4D6056]">
              {loadError ?? 'Unable to connect to the server.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadCampus();
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] rounded-lg hover:bg-[#08472D] cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : (
          <>
            {activeView === 'navigate' && (
              <NavigateView
                campus={campus}
                fromBuildingId={fromBuildingId}
                toBuildingId={toBuildingId}
                routingMode={routingMode}
                highContrast={highContrast}
                largeText={largeText}
                language={language}
                onFromChange={setFromBuildingId}
                onToChange={setToBuildingId}
                onModeChange={setRoutingMode}
                onSwapEndpoints={() => {
                  setFromBuildingId(toBuildingId);
                  setToBuildingId(fromBuildingId);
                }}
                onToggleContrast={() => setHighContrast((v) => !v)}
                onToggleLargeText={() => setLargeText((v) => !v)}
                onToggleLanguage={toggleLanguage}
                onOpenReportModal={(building) => {
                  setReportBuilding(building ?? null);
                  setReportModalOpen(true);
                }}
                onOpenEscortModal={openEscortModal}
                onOpenView={navigateToView}
                onOpenGateCheckIn={openGateCheckIn}
              />
            )}

            {activeView === 'directory' && (
              <DirectoryView
                campus={campus}
                onRouteToBuilding={handleRouteToBuilding}
                onOpenReportModal={(building) => {
                  setReportBuilding(building ?? null);
                  setReportModalOpen(true);
                }}
                onOpenGateCheckIn={openGateCheckIn}
              />
            )}

            {activeView === 'transport' && (
              <TransportView
                campus={campus}
                onShowBoardingStop={handleRouteToBuilding}
              />
            )}

            {activeView === 'gate-pass' && (
              <GatePassView
                campus={campus}
                initialGateId={gatePassGateId}
                initialMode={gatePassMode}
                scannedViaLink={scannedViaLink}
                initialPassCode={initialPassCode}
                initialReceiptToken={initialReceiptToken}
                language={language}
                onToggleLanguage={toggleLanguage}
                onOpenEscortModal={openEscortModal}
                onNavigateFromGate={handleNavigateFromGate}
                onModeSync={(mode, gateId) => {
                  setInitialPassCode(null);
                  setInitialReceiptToken(null);
                  setGatePassMode(mode);
                  setGatePassGateId(gateId);
                  pushUrlRoute('gate-pass', {
                    mode,
                    gate: mode === 'check-in' ? gateId : undefined,
                    institution: institutionId,
                  });
                }}
              />
            )}

            {activeView === 'dashboard' && (
              <DashboardView
                campus={campus}
                authToken={authToken}
                authUser={authUser}
                onAuthChange={(token, user) => {
                  setAuthToken(token);
                  setAuthUser(user);
                }}
                onCampusDataChanged={loadCampus}
                onOpenWalkInCheckIn={() => openGateCheckIn('aiou-gate-1')}
              />
            )}

            <ReportBarrierModal
              open={reportModalOpen}
              institutionId={campus.institution.id}
              buildings={campus.buildings}
              edges={campus.edges}
              initialBuilding={reportBuilding}
              onClose={() => setReportModalOpen(false)}
              onSubmitted={loadCampus}
            />

            <EscortRequestModal
              open={escortModalOpen}
              institutionId={campus.institution.id}
              facilitationPhone={campus.institution.facilitationPhone}
              emergencyPhone={campus.institution.emergencyPhone}
              buildings={campus.buildings}
              language={language}
              initialPickupId={escortPickupId}
              initialDestinationId={escortDestId}
              onClose={() => setEscortModalOpen(false)}
            />
          </>
        )}
      </main>

      {activeView !== 'dashboard' && (
        <footer className="relative z-10 border-t border-[#DDE3DF] bg-white/95 no-print">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#54665D]">
            <p>
              <span className="font-semibold text-[#0F1F18]">AccessMate</span>
              <span aria-hidden="true"> · </span>
              <span>Pilot Campus: Allama Iqbal Open University (AIOU), Sector H-8, Islamabad</span>
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-mono text-[11px]">{institutionId}</span>
              <button
                type="button"
                onClick={() => openGateCheckIn('aiou-gate-1')}
                className="hover:text-[#0B5D3B] cursor-pointer"
              >
                Gate Check-In
              </button>
              <button
                type="button"
                onClick={() => navigateToView('dashboard')}
                className="hover:text-[#0B5D3B] cursor-pointer"
              >
                Staff Dashboard
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

export default App;
