import { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Building2,
  Bus,
  ClipboardList,
  Download,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type {
  AccessibilityReport,
  AdminUser,
  AuthStatusPayload,
  Building,
  DashboardOverviewPayload,
  DashboardTab,
  EscortRequest,
  GateEntryPublic,
  Institution,
  PublicCampusPayload,
  StaffAccountPublic,
  TransportRoute,
  WatchlistRulePublic,
} from '../types/campus';
import {
  ApiError,
  bootstrapAdminAccount,
  downloadGateRegisterCsv,
  fetchAdminEscortRequests,
  fetchAdminGateEntries,
  fetchAdminInstitutions,
  fetchAdminOverview,
  fetchAdminReports,
  fetchAdminStaff,
  fetchAdminWatchlist,
  fetchAuthStatus,
  loginAdminAccount,
  logoutAdminAccount,
} from '../utils/api';
import { formatPassTime } from '../utils/validation';
import {
  DashboardBuildingsTab,
  DashboardEscortsTab,
  DashboardInstitutionsTab,
  DashboardReportsTab,
  DashboardStaffTab,
  DashboardTransportTab,
  DashboardWatchlistTab,
} from './DashboardCatalogTabs';
import { DashboardGateRegister } from './DashboardGateRegister';

interface DashboardViewProps {
  campus: PublicCampusPayload;
  authToken: string | null;
  authUser: AdminUser | null;
  onAuthChange: (token: string | null, user: AdminUser | null) => void;
  onCampusDataChanged: () => Promise<void>;
  onOpenWalkInCheckIn: () => void;
}

const SIDEBAR_ITEMS: Array<{
  id: DashboardTab;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'gate-register', label: 'Gate Register', icon: ClipboardList },
  { id: 'escorts', label: 'Escort Dispatch', icon: Accessibility },
  { id: 'watchlist', label: 'Watchlist', icon: ShieldAlert },
  { id: 'buildings', label: 'Buildings', icon: Building2, adminOnly: true },
  { id: 'reports', label: 'Access Reports', icon: AlertTriangle, adminOnly: true },
  { id: 'transport', label: 'Transport', icon: Bus, adminOnly: true },
  { id: 'staff', label: 'Staff & Roles', icon: Users, adminOnly: true },
  { id: 'institutions', label: 'Institutions', icon: Globe, adminOnly: true },
];

export function DashboardView({
  campus,
  authToken,
  authUser,
  onAuthChange,
  onCampusDataChanged,
  onOpenWalkInCheckIn,
}: DashboardViewProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusPayload | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Setup / Login form inputs
  const [setupName, setSetupName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Authenticated console state
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [overview, setOverview] = useState<DashboardOverviewPayload | null>(null);
  const [gateEntries, setGateEntries] = useState<GateEntryPublic[]>([]);
  const [escortRequests, setEscortRequests] = useState<EscortRequest[]>([]);
  const [watchlistRules, setWatchlistRules] = useState<WatchlistRulePublic[]>([]);
  const [adminReports, setAdminReports] = useState<AccessibilityReport[]>([]);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccountPublic[]>([]);

  // Context primary action modal toggles
  const [buildingEditorOpen, setBuildingEditorOpen] = useState(false);
  const [editingBuilding, setEditingBuilding] = useState<Building | null>(null);
  const [transportEditorOpen, setTransportEditorOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<TransportRoute | null>(null);
  const [draftInstModalOpen, setDraftInstModalOpen] = useState(false);

  const isAdmin = authUser?.role === 'Campus Administrator';

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        if (status.adminEmailHint) {
          setEmail(status.adminEmailHint);
        }
      })
      .catch(() => {
        if (active) setAuthError('Unable to reach the authentication service.');
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  const loadAdminData = useCallback(async () => {
    if (!authToken || !authUser) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const basePromises = [
        fetchAdminOverview(campus.institution.id, authToken),
        fetchAdminGateEntries(campus.institution.id, authToken),
        fetchAdminEscortRequests(campus.institution.id, authToken),
        fetchAdminWatchlist(campus.institution.id, authToken),
      ] as const;

      const [ov, ge, esc, wl] = await Promise.all(basePromises);
      setOverview(ov);
      setGateEntries(ge.entries);
      setEscortRequests(esc.requests);
      setWatchlistRules(wl.rules);

      if (authUser.role === 'Campus Administrator') {
        const [rep, inst, stf] = await Promise.all([
          fetchAdminReports(campus.institution.id, authToken),
          fetchAdminInstitutions(authToken),
          fetchAdminStaff(authToken),
        ]);
        setAdminReports(rep.reports);
        setInstitutions(inst.institutions);
        setStaffAccounts(stf.staff);
      } else {
        setAdminReports([]);
        setInstitutions([]);
        setStaffAccounts([]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthChange(null, null);
        setAuthError('Your staff session expired. Sign in again to continue.');
      } else {
        setDataError(err instanceof ApiError ? err.message : 'Unable to load dashboard records.');
      }
    } finally {
      setLoadingData(false);
    }
  }, [authToken, authUser, campus.institution.id, onAuthChange]);

  useEffect(() => {
    if (authToken && authUser) {
      loadAdminData();
    }
  }, [authToken, authUser, loadAdminData]);

  useEffect(() => {
    if (!isAdmin) {
      const currentMeta = SIDEBAR_ITEMS.find((i) => i.id === activeTab);
      if (currentMeta?.adminOnly) {
        setActiveTab('overview');
      }
    }
  }, [isAdmin, activeTab]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setSubmittingAuth(true);
    try {
      const res = await bootstrapAdminAccount({ name: setupName, email, password });
      setPassword('');
      setConfirmPassword('');
      onAuthChange(res.token, res.user);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Unable to complete administrator setup.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      const res = await loginAdminAccount({ email, password });
      setPassword('');
      onAuthChange(res.token, res.user);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    if (authToken) {
      await logoutAdminAccount(authToken).catch(() => {});
    }
    onAuthChange(null, null);
  };

  const handleMutated = async () => {
    await Promise.all([onCampusDataChanged(), loadAdminData()]);
  };

  const handleExportCsv = async () => {
    if (!authToken) return;
    try {
      await downloadGateRegisterCsv(campus.institution.id, authToken);
    } catch (err) {
      setDataError(err instanceof ApiError ? err.message : 'Unable to export CSV.');
    }
  };

  // Unauthenticated gate (supports first-run admin setup or standard sign-in)
  if (!authToken || !authUser) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="surface-panel bg-white border border-[#D8E0DA] rounded-xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="w-10 h-10 rounded-lg bg-[#ECF5F0] text-[#0B5D3B] inline-flex items-center justify-center">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-xs text-[#54665D] pt-1">
              {campus.institution.name} · Sector H-8, Islamabad
            </p>
            <h1 className="font-display text-2xl font-bold text-[#0F1F18]">
              {authStatus?.needsSetup
                ? 'Set up campus administrator'
                : 'Campus management sign-in'}
            </h1>
            <p className="text-sm text-[#4B5D54] leading-relaxed">
              {authStatus?.needsSetup
                ? 'Claim the initial administrator account to secure AIOU Sector H-8 campus records, accessibility reports, and visitor CNIC logs.'
                : authStatus?.usesEnvOverride
                  ? 'Enter the administrator passcode configured for this deployment to access campus records and the digital gate register.'
                  : 'Sign in with your administrator credentials to manage AIOU buildings, shuttles, accessibility reports, and visitor gate passes.'}
            </p>
          </div>

          {authLoading ? (
            <div className="space-y-3">
              <div className="h-10 bg-[#EEF2EF] rounded-lg animate-pulse" />
              <div className="h-10 bg-[#EEF2EF] rounded-lg animate-pulse" />
            </div>
          ) : authStatus?.needsSetup ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              {authError && (
                <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
                  {authError}
                </p>
              )}
              <div>
                <label htmlFor="admin-setup-name" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Administrator full name
                </label>
                <input
                  id="admin-setup-name"
                  type="text"
                  required
                  minLength={2}
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="e.g., Dr. Salman Raza"
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg focus:border-[#0B5D3B]"
                />
              </div>
              <div>
                <label htmlFor="admin-setup-email" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Institutional email
                </label>
                <input
                  id="admin-setup-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@aiou.edu.pk"
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg focus:border-[#0B5D3B]"
                />
              </div>
              <div>
                <label htmlFor="admin-setup-pass" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Create password (minimum 8 characters)
                </label>
                <input
                  id="admin-setup-pass"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg focus:border-[#0B5D3B]"
                />
              </div>
              <div>
                <label htmlFor="admin-setup-confirm" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Confirm password
                </label>
                <input
                  id="admin-setup-confirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg focus:border-[#0B5D3B]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {submittingAuth ? 'Creating Account…' : 'Create Administrator & Enter Dashboard'}
              </button>
              <p className="text-xs text-[#607268] leading-relaxed">
                This one-time setup locks automatically once completed. Passwords are stored salted and hashed on the server, and visitor CNIC photos are never accessible without sign-in.
              </p>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              {authError && (
                <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
                  {authError}
                </p>
              )}
              <div>
                <label htmlFor="admin-login-email" className="block text-xs font-medium text-[#2E4037] mb-1">
                  {authStatus?.usesEnvOverride
                    ? 'Staff email (leave blank for deployment passcode)'
                    : 'Staff email'}
                </label>
                <input
                  id="admin-login-email"
                  type="email"
                  required={!authStatus?.usesEnvOverride}
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={authStatus?.usesEnvOverride ? 'operator@aiou.edu.pk (optional)' : 'admin@aiou.edu.pk'}
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg focus:border-[#0B5D3B]"
                />
              </div>
              <div>
                <label htmlFor="admin-login-pass" className="block text-xs font-medium text-[#2E4037] mb-1">
                  {authStatus?.usesEnvOverride && !email.trim() ? 'Administrator passcode' : 'Password'}
                </label>
                <input
                  id="admin-login-pass"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg focus:border-[#0B5D3B]"
                />
              </div>
              <button
                type="submit"
                disabled={submittingAuth}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {submittingAuth ? 'Signing In…' : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const visibleSidebarItems = SIDEBAR_ITEMS.filter((item) => isAdmin || !item.adminOnly);
  const currentNav = visibleSidebarItems.find((i) => i.id === activeTab) ?? visibleSidebarItems[0];
  const maxDaily = Math.max(
    4,
    ...(overview?.dailyTraffic.map((d) => d.pedestrian + d.vehicle) ?? [4]),
  );

  return (
    <div className="max-w-[1400px] mx-auto flex flex-col lg:flex-row min-h-[calc(100vh-4rem)]">
      {/* Persistent 240px Dashboard Sidebar */}
      <aside
        aria-label="Dashboard navigation"
        className="w-full lg:w-60 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#DDE3DF] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-[#E8EDE9]">
          <p className="text-xs font-semibold text-[#0F1F18]">{campus.institution.shortName}</p>
          <p className="font-mono text-[11px] text-[#5B6D64] truncate">{campus.institution.id}</p>
        </div>

        <nav className="flex lg:flex-col overflow-x-auto lg:overflow-visible p-2 gap-1">
          {visibleSidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-2.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#ECF5F0] text-[#0B5D3B]'
                    : 'text-[#3F5148] hover:bg-[#F3F6F4] hover:text-[#0F1F18]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:flex flex-col gap-3 mt-auto p-4 border-t border-[#E8EDE9]">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#0F1F18] truncate">{authUser.name}</p>
            <p
              data-testid="dashboard-user-role"
              className="text-[11px] font-medium text-[#0B5D3B] truncate"
            >
              {authUser.role}
            </p>
            <p className="text-[11px] text-[#5D6E65] truncate">{authUser.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#374A41] hover:bg-[#F2F5F3] hover:text-[#0F1F18] rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Dashboard Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Dashboard Breadcrumb Top Bar */}
        <div className="bg-white border-b border-[#DDE3DF] px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#5B6D64]">
              <span>AIOU Sector H-8</span>
              <span aria-hidden="true"> / </span>
              <span className="text-[#0F1F18] font-medium">{currentNav.label}</span>
            </p>
            <h1 className="font-display text-xl font-bold text-[#0F1F18] mt-0.5">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'overview' && (
              <button
                type="button"
                onClick={loadAdminData}
                disabled={loadingData}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F1F18] bg-white border border-[#CFD8D2] hover:bg-[#F3F6F4] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </button>
            )}
            {activeTab === 'gate-register' && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download CSV
              </button>
            )}
            {activeTab === 'buildings' && (
              <button
                type="button"
                onClick={() => {
                  setEditingBuilding(null);
                  setBuildingEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Building
              </button>
            )}
            {activeTab === 'transport' && (
              <button
                type="button"
                onClick={() => {
                  setEditingRoute(null);
                  setTransportEditorOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Route
              </button>
            )}
            {activeTab === 'institutions' && (
              <button
                type="button"
                onClick={() => setDraftInstModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Reserve Draft Campus
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden px-3 py-2 text-xs font-medium text-[#374A41] border border-[#CFD8D2] rounded-lg whitespace-nowrap cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1">
          {dataError && (
            <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
              {dataError}
            </p>
          )}

          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Flat single-band KPI grid */}
              <div className="bg-white border border-[#D8E0DA] rounded-xl grid grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-[#E8EDE9]">
                <div className="p-5">
                  <p className="text-xs text-[#5A6B62]">Visitors on campus</p>
                  <p
                    data-testid="kpi-visitors-inside"
                    className="mt-1.5 font-mono tabular-nums text-3xl font-medium text-[#0F1F18]"
                  >
                    {overview ? overview.visitorsOnCampus : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#5B6D64] tabular-nums">
                    {overview ? `${overview.vehiclesOnCampus} vehicles currently inside` : 'Loading live tally…'}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#5A6B62]">Entries logged today</p>
                  <p className="mt-1.5 font-mono tabular-nums text-3xl font-medium text-[#0F1F18]">
                    {overview ? overview.entriesToday : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#5B6D64] tabular-nums">
                    {overview
                      ? `${overview.pedestriansToday} on foot · ${overview.vehiclesToday} vehicle`
                      : 'Loading daily total…'}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#5A6B62]">Step-free buildings</p>
                  <p className="mt-1.5 font-mono tabular-nums text-3xl font-medium text-[#0F1F18]">
                    {overview ? `${overview.stepFreeBuildings}/${overview.totalBuildings}` : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#5B6D64] tabular-nums">
                    {overview ? `${overview.elevatorBuildings} equipped with elevators` : 'Loading inventory…'}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#5A6B62]">Open access reports</p>
                  <p className="mt-1.5 font-mono tabular-nums text-3xl font-medium text-[#0F1F18]">
                    {overview ? overview.openReports : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#5B6D64] tabular-nums">
                    {overview
                      ? `${overview.highSeverityReports} high priority · ${overview.activeShuttles} shuttles active`
                      : 'Loading notices…'}
                  </p>
                </div>
              </div>

              {/* Live Security Alerts, Overdue & Escort Dispatch Strip */}
              {overview && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <button
                    type="button"
                    data-testid="overview-watchlist-card"
                    onClick={() => setActiveTab('gate-register')}
                    className={`text-left bg-white border rounded-xl p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      overview.activeWatchlistAlerts > 0
                        ? 'border-[#F2C6C2] bg-[#FEF2F2]/60 hover:bg-[#FEF2F2]'
                        : 'border-[#D8E0DA] hover:bg-[#F8FAF8]'
                    }`}
                  >
                    <div>
                      <p className="text-xs text-[#5A6B62]">Active watchlist alerts</p>
                      <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#8A1C14]">
                        {overview.activeWatchlistAlerts}
                      </p>
                    </div>
                    <ShieldAlert className="w-5 h-5 text-[#8A1C14] shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('gate-register')}
                    className="text-left bg-white border border-[#D8E0DA] hover:bg-[#F8FAF8] rounded-xl p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-xs text-[#5A6B62]">Visitors on campus &gt;6h</p>
                      <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#9A5B00]">
                        {overview.overdueVisitors}
                      </p>
                    </div>
                    <ClipboardList className="w-5 h-5 text-[#9A5B00] shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    data-testid="overview-escorts-card"
                    onClick={() => setActiveTab('escorts')}
                    className="text-left bg-white border border-[#D8E0DA] hover:bg-[#F8FAF8] rounded-xl p-4 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-xs text-[#5A6B62]">Pending wheelchair escorts</p>
                      <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#0B5D3B]">
                        {overview.pendingEscorts}
                      </p>
                    </div>
                    <Accessibility className="w-5 h-5 text-[#0B5D3B] shrink-0" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
                {/* Recent Gate Entries Snapshot */}
                <section className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E5EAE6] flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
                      Latest QR gate entries
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('gate-register')}
                      className="text-xs font-medium text-[#0B5D3B] hover:underline underline-offset-2 cursor-pointer"
                    >
                      Open full register
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[560px]">
                      <thead>
                        <tr className="border-b border-[#E8EDE9] bg-[#F8FAF8] text-[11px] font-semibold text-[#4B5D54]">
                          <th className="py-2.5 px-4">Pass</th>
                          <th className="py-2.5 px-3">Visitor</th>
                          <th className="py-2.5 px-3">Plate</th>
                          <th className="py-2.5 px-3">Destination</th>
                          <th className="py-2.5 px-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF1EE] text-xs">
                        {(overview?.recentEntries ?? []).map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2.5 px-4 font-mono text-[#0B5D3B] font-medium whitespace-nowrap">
                              {entry.passCode}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-medium text-[#0F1F18]">{entry.visitorName}</span>
                              <span className="block font-mono text-[11px] text-[#64756C]">
                                {formatPassTime(entry.entryTime)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#23352C] whitespace-nowrap">
                              {entry.vehiclePlate || 'On foot'}
                            </td>
                            <td className="py-2.5 px-3 text-[#3E5047] truncate max-w-[180px]">
                              {entry.destinationName}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <span
                                className={
                                  entry.status === 'checked_in'
                                    ? 'text-[#156F42] font-semibold'
                                    : 'text-[#607268]'
                                }
                              >
                                {entry.status === 'checked_in' ? 'On campus' : 'Checked out'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <div className="space-y-6">
                  {/* Compact 7-day gate entry bar visualization */}
                  <section className="bg-white border border-[#D8E0DA] rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
                        7-day digital gate volume
                      </h2>
                      <span className="text-[11px] text-[#5B6D64]">
                        Green: Vehicle · Slate: Foot
                      </span>
                    </div>
                    <div className="grid grid-cols-7 gap-2 items-end h-36 pt-2">
                      {(overview?.dailyTraffic ?? []).map((day) => {
                        const total = day.pedestrian + day.vehicle;
                        const vehPct = total > 0 ? (day.vehicle / maxDaily) * 100 : 0;
                        const pedPct = total > 0 ? (day.pedestrian / maxDaily) * 100 : 0;
                        return (
                          <div key={day.dateKey} className="flex flex-col items-center h-full justify-end gap-1.5">
                            <span className="font-mono text-[10px] tabular-nums text-[#5B6D64]">
                              {total}
                            </span>
                            <div className="w-full max-w-[28px] flex-1 flex flex-col justify-end gap-0.5 bg-[#F2F5F3] rounded-t">
                              {day.pedestrian > 0 && (
                                <div
                                  style={{ height: `${Math.max(8, pedPct)}%` }}
                                  className="w-full bg-[#64796E] rounded-t-[2px]"
                                />
                              )}
                              {day.vehicle > 0 && (
                                <div
                                  style={{ height: `${Math.max(8, vehPct)}%` }}
                                  className="w-full bg-[#0B5D3B]"
                                />
                              )}
                            </div>
                            <span className="text-[10px] text-[#4E6057] whitespace-nowrap">
                              {day.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Live Gate Checkpoint Occupancy Breakdown */}
                  {overview && overview.gateBreakdown.length > 0 && (
                    <section className="bg-white border border-[#D8E0DA] rounded-xl p-5 space-y-3">
                      <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
                        Active load by AIOU gate
                      </h2>
                      <div className="divide-y divide-[#EDF1EE] text-xs">
                        {overview.gateBreakdown.map((gate) => (
                          <div key={gate.gateId} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium text-[#0F1F18] truncate">{gate.gateName}</p>
                              <p className="font-mono text-[11px] text-[#5B6D64] tabular-nums">
                                {gate.code} · {gate.totalEntries} total logged
                              </p>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <p className="font-mono font-semibold text-[#0B5D3B]">
                                {gate.insideCount} inside
                              </p>
                              <p className="text-[11px] text-[#5B6D64]">
                                {gate.insideVehicles} vehicle{gate.insideVehicles === 1 ? '' : 's'}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gate-register' && (
            <DashboardGateRegister
              institutionId={campus.institution.id}
              authToken={authToken}
              entries={gateEntries}
              gates={campus.buildings.filter((b) => b.isGate)}
              loading={loadingData}
              onEntryUpdated={(updated) => {
                setGateEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
                loadAdminData();
              }}
              onOpenWalkInCheckIn={onOpenWalkInCheckIn}
            />
          )}

          {activeTab === 'escorts' && (
            <DashboardEscortsTab
              institutionId={campus.institution.id}
              authToken={authToken}
              requests={escortRequests}
              onMutated={loadAdminData}
            />
          )}

          {activeTab === 'watchlist' && (
            <DashboardWatchlistTab
              institutionId={campus.institution.id}
              authToken={authToken}
              rules={watchlistRules}
              isAdmin={isAdmin}
              onMutated={loadAdminData}
            />
          )}

          {activeTab === 'buildings' && isAdmin && (
            <DashboardBuildingsTab
              institutionId={campus.institution.id}
              authToken={authToken}
              buildings={campus.buildings}
              editorOpen={buildingEditorOpen}
              editingBuilding={editingBuilding}
              onStartEdit={(b) => {
                setEditingBuilding(b);
                setBuildingEditorOpen(true);
              }}
              onCloseEditor={() => setBuildingEditorOpen(false)}
              onMutated={handleMutated}
            />
          )}

          {activeTab === 'reports' && isAdmin && (
            <DashboardReportsTab
              institutionId={campus.institution.id}
              authToken={authToken}
              reports={adminReports}
              onMutated={handleMutated}
            />
          )}

          {activeTab === 'transport' && isAdmin && (
            <DashboardTransportTab
              institutionId={campus.institution.id}
              authToken={authToken}
              routes={campus.transport}
              buildings={campus.buildings}
              editorOpen={transportEditorOpen}
              editingRoute={editingRoute}
              onStartEdit={(r) => {
                setEditingRoute(r);
                setTransportEditorOpen(true);
              }}
              onCloseEditor={() => setTransportEditorOpen(false)}
              onMutated={handleMutated}
            />
          )}

          {activeTab === 'staff' && isAdmin && (
            <DashboardStaffTab
              authToken={authToken}
              currentUser={authUser}
              staff={staffAccounts}
              onMutated={loadAdminData}
            />
          )}

          {activeTab === 'institutions' && isAdmin && (
            <DashboardInstitutionsTab
              authToken={authToken}
              institutions={institutions}
              overview={overview}
              draftModalOpen={draftInstModalOpen}
              onCloseDraftModal={() => setDraftInstModalOpen(false)}
              onMutated={handleMutated}
            />
          )}
        </div>
      </div>
    </div>
  );
}
