import { useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  CornerUpRight,
  Eye,
  Flag,
  Footprints,
  Languages,
  MapPin,
  MoveUp,
  Search,
  Send,
  Share2,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppLanguage,
  AppView,
  AssistantResponsePayload,
  Building,
  PublicCampusPayload,
  RoutingMode,
} from '../types/campus';
import { ApiError, queryCampusAssistant } from '../utils/api';
import {
  buildVoiceGuidanceUtterance,
  formatStepInstruction,
  getLocalizedBuildingName,
  getMobilityLabel,
  JOURNEY_COPY,
  NAV_COPY,
} from '../utils/i18n';
import { findCampusRoute } from '../utils/pathfinding';
import { CampusImage } from './CampusImage';
import { CampusMapSvg } from './CampusMapSvg';
import { GoogleCampusMap } from './GoogleCampusMap';

interface NavigateViewProps {
  campus: PublicCampusPayload;
  fromBuildingId: string;
  toBuildingId: string;
  routingMode: RoutingMode;
  highContrast: boolean;
  largeText: boolean;
  language: AppLanguage;
  onFromChange: (id: string) => void;
  onToChange: (id: string) => void;
  onModeChange: (mode: RoutingMode) => void;
  onSwapEndpoints: () => void;
  onToggleContrast: () => void;
  onToggleLargeText: () => void;
  onToggleLanguage: () => void;
  onOpenReportModal: (building?: Building) => void;
  onOpenEscortModal: (pickupId?: string, destId?: string) => void;
  onOpenView: (view: AppView) => void;
  onOpenGateCheckIn: (gateId: string) => void;
}

type RailTab = 'route' | 'search' | 'assistant';
type SearchFilter = 'all' | 'ramp' | 'elevator' | 'restroom' | 'braille';

const ROUTING_MODES: Array<{
  id: RoutingMode;
  label: string;
  hint: string;
  icon: typeof Accessibility;
}> = [
  { id: 'wheelchair', label: 'Wheelchair', hint: 'Step-free ramps only', icon: Accessibility },
  { id: 'standard', label: 'Standard', hint: 'Shortest walking path', icon: Footprints },
  { id: 'visual', label: 'Visual Aid', hint: 'Prefers tactile strips', icon: Eye },
  { id: 'shaded', label: 'Shaded', hint: 'Tree-lined corridors', icon: Sun },
];

const ASSISTANT_PROMPTS = [
  'Which gate is closest to degree verification?',
  'Where can visually impaired students find Braille books?',
  'Which campus shuttle has a wheelchair ramp?',
];

export function NavigateView({
  campus,
  fromBuildingId,
  toBuildingId,
  routingMode,
  highContrast,
  largeText,
  language,
  onFromChange,
  onToChange,
  onModeChange,
  onSwapEndpoints,
  onToggleContrast,
  onToggleLargeText,
  onToggleLanguage,
  onOpenReportModal,
  onOpenEscortModal,
  onOpenView,
  onOpenGateCheckIn,
}: NavigateViewProps) {
  const t = NAV_COPY[language];
  const jt = JOURNEY_COPY[language];
  const isUr = language === 'ur';
  const [railTab, setRailTab] = useState<RailTab>('route');
  const [mapViewMode, setMapViewMode] = useState<'google' | 'schematic'>('schematic');
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<SearchFilter>('all');
  const [speaking, setSpeaking] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState<number | null>(null);
  const [routeCopied, setRouteCopied] = useState(false);

  const [assistantInput, setAssistantInput] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantHistory, setAssistantHistory] = useState<
    Array<{ question: string; reply: AssistantResponsePayload }>
  >([]);

  const buildingMap = useMemo(
    () => new Map(campus.buildings.map((b) => [b.id, b])),
    [campus.buildings],
  );

  const fromBuilding = buildingMap.get(fromBuildingId) ?? campus.buildings[0] ?? null;
  const toBuilding = buildingMap.get(toBuildingId) ?? campus.buildings[1] ?? null;

  const route = useMemo(() => {
    if (!fromBuilding || !toBuilding) return null;
    return findCampusRoute({
      institutionId: campus.institution.id,
      nodes: campus.nodes,
      edges: campus.edges,
      fromNodeId: fromBuilding.nodeId,
      toNodeId: toBuilding.nodeId,
      mode: routingMode,
      blockedEdgeIds: campus.blockedEdgeIds,
    });
  }, [campus.institution.id, campus.nodes, campus.edges, campus.blockedEdgeIds, fromBuilding, toBuilding, routingMode]);

  const sortedBuildings = useMemo(() => {
    const gates = campus.buildings.filter((b) => b.isGate).sort((a, b) => (a.gateNumber ?? 0) - (b.gateNumber ?? 0));
    const rest = campus.buildings.filter((b) => !b.isGate).sort((a, b) => a.name.localeCompare(b.name));
    return [...gates, ...rest];
  }, [campus.buildings]);

  const filteredBuildings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedBuildings.filter((b) => {
      if (searchFilter === 'ramp' && !b.accessibility.wheelchairRamp) return false;
      if (searchFilter === 'elevator' && !b.accessibility.elevator) return false;
      if (searchFilter === 'restroom' && !b.accessibility.accessibleRestroom) return false;
      if (searchFilter === 'braille' && !b.accessibility.brailleSignage) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.departments.some((d) => d.toLowerCase().includes(q)) ||
        b.services.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [sortedBuildings, searchQuery, searchFilter]);

  useEffect(() => {
    setActiveStepIndex(null);
  }, [fromBuildingId, toBuildingId, routingMode]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakSingleStep = (stepIndex: number) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !route?.reachable) return;
    window.speechSynthesis.cancel();
    const { text, lang } = buildVoiceGuidanceUtterance(route, fromBuilding, toBuilding, language, stepIndex);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const toggleVoiceGuidance = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !route?.reachable) {
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    if (activeStepIndex !== null) {
      speakSingleStep(activeStepIndex);
      return;
    }
    window.speechSynthesis.cancel();
    const { text, lang } = buildVoiceGuidanceUtterance(route, fromBuilding, toBuilding, language, null);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopyRouteLink = async () => {
    if (typeof window === 'undefined' || !fromBuilding || !toBuilding) return;
    const params = new URLSearchParams({
      from: fromBuilding.id,
      to: toBuilding.id,
      mode: routingMode,
    });
    const shareUrl = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setRouteCopied(true);
      setTimeout(() => setRouteCopied(false), 2000);
    } catch {
      setRouteCopied(false);
    }
  };

  const handleSelectStep = (idx: number | null) => {
    setActiveStepIndex(idx);
    if (idx !== null && speaking) {
      speakSingleStep(idx);
    }
  };

  const handleAskAssistant = async (promptText?: string) => {
    const q = (promptText ?? assistantInput).trim();
    if (q.length < 2 || assistantLoading) return;
    setAssistantLoading(true);
    setAssistantError(null);
    try {
      const reply = await queryCampusAssistant(campus.institution.id, q);
      setAssistantHistory((prev) => [{ question: q, reply }, ...prev]);
      setAssistantInput('');
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Unable to contact the campus assistant right now.';
      setAssistantError(message);
    } finally {
      setAssistantLoading(false);
    }
  };

  const activeNoticesCount = useMemo(
    () => campus.reports.filter((r) => r.status === 'open' || r.status === 'in_progress').length,
    [campus.reports],
  );

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-10">
      {/* Compact campus heading & inline accessibility toolbar */}
      <section aria-labelledby="navigate-heading" className="space-y-4">
        <div
          dir={isUr ? 'rtl' : 'ltr'}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="text-xs sm:text-sm text-muted-ink text-[#4D6056]">
              <span>{campus.institution.name}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {campus.institution.location}, {campus.institution.city}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{t.pilotSubtitle}</span>
            </p>
            <h1
              id="navigate-heading"
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1F18]"
            >
              {t.heading}
            </h1>
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Reading accessibility and reporting controls"
          >
            <button
              type="button"
              data-testid="language-toggle"
              aria-pressed={isUr}
              onClick={onToggleLanguage}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isUr
                  ? 'bg-[#0B5D3B] text-white border-[#0B5D3B]'
                  : 'bg-white text-[#23352C] border-[#D4DDD7] hover:border-[#0B5D3B] hover:text-[#0B5D3B]'
              }`}
            >
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
              {isUr ? 'English' : 'اردو'}
            </button>
            <button
              type="button"
              aria-pressed={largeText}
              onClick={onToggleLargeText}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                largeText
                  ? 'bg-[#0F1F18] text-white border-[#0F1F18]'
                  : 'bg-white text-[#23352C] border-[#D4DDD7] hover:border-[#9DB0A5]'
              }`}
            >
              {t.largerText}
            </button>
            <button
              type="button"
              aria-pressed={highContrast}
              onClick={onToggleContrast}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                highContrast
                  ? 'bg-[#0F1F18] text-white border-[#0F1F18]'
                  : 'bg-white text-[#23352C] border-[#D4DDD7] hover:border-[#9DB0A5]'
              }`}
            >
              {t.highContrast}
            </button>
            <button
              type="button"
              data-testid="open-escort-modal"
              onClick={() => onOpenEscortModal(fromBuilding?.id, toBuilding?.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#0B5D3B] bg-[#ECF5F0] text-[#08472D] hover:bg-[#DCECE3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Accessibility className="w-3.5 h-3.5" aria-hidden="true" />
              {t.requestEscort}
            </button>
            <button
              type="button"
              onClick={() => onOpenReportModal(selectedBuilding ?? undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#D4DDD7] bg-white text-[#23352C] hover:border-[#0B5D3B] hover:text-[#0B5D3B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              {t.reportBarrier}
            </button>
          </div>
        </div>

        {/* Primary Focal Anchor: Split Wayfinding Rail + Interactive AIOU H-8 Map */}
        <div className="grid grid-cols-1 lg:grid-cols-[376px_minmax(0,1fr)] gap-5 items-stretch">
          {/* Wayfinding Control Rail */}
          <div
            dir={isUr ? 'rtl' : 'ltr'}
            className="surface-panel bg-white border border-[#D8E0DA] rounded-xl flex flex-col overflow-hidden lg:max-h-[656px]"
          >
            <div className="p-2 border-b border-[#E4EAE6] bg-[#F8FAF8]">
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#EBF0EC] rounded-lg" role="tablist" aria-label="Wayfinding tools">
                {(
                  [
                    { id: 'route', label: t.tabs.route },
                    { id: 'search', label: t.tabs.search },
                    { id: 'assistant', label: t.tabs.assistant },
                  ] as const
                ).map((tab) => {
                  const active = railTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setRailTab(tab.id)}
                      className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-[#0F1F18] shadow-xs'
                          : 'text-[#4C5E55] hover:text-[#0F1F18]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {railTab === 'route' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-4 space-y-3 border-b border-[#E6ECE8]">
                  <div className="relative space-y-2.5">
                    <div>
                      <label htmlFor="route-origin" className="block text-xs font-medium text-[#4A5C53] mb-1">
                        {t.originLabel}
                      </label>
                      <select
                        id="route-origin"
                        value={fromBuilding?.id ?? ''}
                        onChange={(e) => onFromChange(e.target.value)}
                        className="w-full h-10 pl-3 pr-8 text-sm bg-[#F8FAF8] border border-[#D3DCD6] rounded-lg text-[#0F1F18] focus:bg-white focus:border-[#0B5D3B]"
                      >
                        {sortedBuildings.map((b) => (
                          <option key={b.id} value={b.id}>
                            {getLocalizedBuildingName(b, language)} ({b.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end gap-2">
                      <div className="flex-1 min-w-0">
                        <label htmlFor="route-destination" className="block text-xs font-medium text-[#4A5C53] mb-1">
                          {t.destLabel}
                        </label>
                        <select
                          id="route-destination"
                          value={toBuilding?.id ?? ''}
                          onChange={(e) => onToChange(e.target.value)}
                          className="w-full h-10 pl-3 pr-8 text-sm bg-[#F8FAF8] border border-[#D3DCD6] rounded-lg text-[#0F1F18] focus:bg-white focus:border-[#0B5D3B]"
                        >
                          {sortedBuildings.map((b) => (
                            <option key={b.id} value={b.id}>
                              {getLocalizedBuildingName(b, language)} ({b.code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={onSwapEndpoints}
                        aria-label={t.swapAria}
                        className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[#D3DCD6] bg-white text-[#23352C] hover:bg-[#EEF3F0] shrink-0 cursor-pointer"
                      >
                        <ArrowDownUp className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#4A5C53] mb-1.5">
                      {t.mobilityLabel}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Mobility profile">
                      {ROUTING_MODES.map((item) => {
                        const Icon = item.icon;
                        const active = routingMode === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onModeChange(item.id)}
                            className={`flex items-center gap-2 px-2.5 py-2 text-left rounded-lg border text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#ECF5F0] border-[#0B5D3B] text-[#08472D]'
                                : 'bg-white border-[#DAE2DD] text-[#35473E] hover:bg-[#F6F8F6]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="font-medium whitespace-nowrap truncate">
                              {getMobilityLabel(item.id, language)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Route summary KPI band */}
                {route?.reachable ? (
                  <>
                    <div className="px-4 py-3 border-b border-[#E6ECE8] bg-[#FAFBF9] flex items-center justify-between gap-2 sm:gap-3">
                      <div className="flex items-center gap-3 sm:gap-5 min-w-0">
                        <div>
                          <p className="text-[11px] text-[#5D6E65] whitespace-nowrap">{t.distance}</p>
                          <p
                            data-testid="route-distance"
                            dir="ltr"
                            className="font-mono tabular-nums text-base font-medium text-[#0F1F18] whitespace-nowrap"
                          >
                            {route.totalDistanceMeters} m
                          </p>
                        </div>
                        <div className="h-7 w-px bg-[#DFE6E1] shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-[11px] text-[#5D6E65] whitespace-nowrap">{t.walkTime}</p>
                          <p
                            data-testid="route-minutes"
                            dir="ltr"
                            className="font-mono tabular-nums text-base font-medium text-[#0F1F18] whitespace-nowrap"
                          >
                            {route.estimatedMinutes === 0 ? '0 min' : `${route.estimatedMinutes} min`}
                          </p>
                        </div>
                        <div className="h-7 w-px bg-[#DFE6E1] shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-[11px] text-[#5D6E65] whitespace-nowrap">{t.path}</p>
                          <p
                            data-testid="route-access-state"
                            className={`text-xs font-semibold mt-0.5 whitespace-nowrap ${
                              route.isStepFree ? 'text-[#156F42]' : 'text-[#9A5B00]'
                            }`}
                          >
                            {route.isStepFree ? t.stepFree : t.hasSteps}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleCopyRouteLink}
                          aria-label={routeCopied ? 'Route link copied' : 'Copy shareable route link'}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#D4DDD7] bg-white text-[#1C2F26] hover:border-[#0B5D3B] hover:text-[#0B5D3B] cursor-pointer"
                        >
                          {routeCopied ? <Check className="w-4 h-4 text-[#156F42]" /> : <Share2 className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={toggleVoiceGuidance}
                          aria-label={speaking ? 'Stop reading directions aloud' : 'Read directions aloud'}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#D4DDD7] bg-white text-[#1C2F26] hover:border-[#0B5D3B] hover:text-[#0B5D3B] cursor-pointer"
                        >
                          {speaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="px-4 py-2 border-b border-[#EDF1EE] flex items-center justify-between gap-2 text-[11px] text-muted-ink text-[#56685F] tabular-nums">
                      <span className="truncate">
                        Tactile {route.tactileCoveragePercent}% · Shaded {route.shadedCoveragePercent}% ·{' '}
                        {route.steps.length} {route.steps.length === 1 ? 'step' : 'steps'}
                      </span>
                      {route.steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleSelectStep(activeStepIndex === null ? 0 : null)}
                          className="font-semibold text-[#0B5D3B] hover:underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {activeStepIndex === null ? t.guideStart : t.guideExit}
                        </button>
                      )}
                    </div>

                    {activeStepIndex !== null && route.steps[activeStepIndex] && (
                      <div className="mx-4 mt-2.5 px-3 py-2 rounded-lg bg-[#FFFBEB] border border-[#F3D792] flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-medium text-[#78350F] tabular-nums">
                          {t.stepLabel} {activeStepIndex + 1}/{route.steps.length}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={activeStepIndex === 0}
                            onClick={() => handleSelectStep(Math.max(0, activeStepIndex - 1))}
                            aria-label="Previous step"
                            className="p-1 rounded bg-white border border-[#E5C97B] text-[#78350F] disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={activeStepIndex >= route.steps.length - 1}
                            onClick={() => handleSelectStep(Math.min(route.steps.length - 1, activeStepIndex + 1))}
                            aria-label="Next step"
                            className="p-1 rounded bg-white border border-[#E5C97B] text-[#78350F] disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {route.warnings.length > 0 && (
                      <div className="mx-4 mt-3 p-3 rounded-lg bg-[#FDF6E9] border border-[#E7CE9C] text-xs text-[#6E4404] space-y-1.5">
                        {route.warnings.map((warning, idx) => (
                          <p key={idx} className="leading-relaxed">
                            {warning}
                          </p>
                        ))}
                        {!route.isStepFree && (
                          <button
                            type="button"
                            onClick={() => onModeChange('wheelchair')}
                            className="font-semibold text-[#0B5D3B] underline underline-offset-2 cursor-pointer"
                          >
                            {t.switchWheelchair}
                          </button>
                        )}
                      </div>
                    )}

                    <ol className="flex-1 overflow-y-auto px-4 py-3 divide-y divide-[#EDF1EE]">
                      {route.steps.map((step, idx) => {
                        const StepIcon =
                          step.direction === 'left'
                            ? CornerUpLeft
                            : step.direction === 'right'
                              ? CornerUpRight
                              : step.direction === 'arrive'
                                ? Flag
                                : step.direction === 'start'
                                  ? MapPin
                                  : MoveUp;
                        const isFocused = activeStepIndex === idx;
                        return (
                          <li key={`${step.edgeId}-${step.index}`} className="py-1.5">
                            <button
                              type="button"
                              onClick={() => handleSelectStep(isFocused ? null : idx)}
                              aria-current={isFocused ? 'step' : undefined}
                              className={`w-full p-2 rounded-lg flex items-start gap-3 transition-colors cursor-pointer ${
                                isUr ? 'text-right' : 'text-left'
                              } ${
                                isFocused ? 'bg-[#FFFBEB] ring-1 ring-[#E5B84B]' : 'hover:bg-[#F6F8F6]'
                              }`}
                            >
                              <span
                                className={`mt-0.5 w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${
                                  isFocused ? 'bg-[#B45309] text-white' : 'bg-[#EEF3F0] text-[#0F1F18]'
                                }`}
                              >
                                <StepIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-[13px] text-[#102019] leading-snug">
                                  {formatStepInstruction(step, language)}
                                </p>
                                <p className="mt-1 text-[11px] text-[#5B6D64] tabular-nums">
                                  {step.distanceMeters > 0 ? `${step.distanceMeters} m · ` : ''}
                                  {step.surface}
                                  {step.accessibilityCue ? ` · ${step.accessibilityCue}` : ''}
                                </p>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </>
                ) : (
                  <div className="p-5 text-sm text-[#4B5D54] space-y-2">
                    <p className="font-medium text-[#0F1F18]">{t.noRoute}</p>
                    <p className="text-xs leading-relaxed">
                      {route?.reason ?? 'Select a start and destination building to calculate directions.'}
                    </p>
                  </div>
                )}
              </div>
            )}

            {railTab === 'search' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-4 border-b border-[#E6ECE8] space-y-2.5">
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-[#5D6E65] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <label htmlFor="campus-quick-search" className="sr-only">
                      Search AIOU buildings, departments, or facilities
                    </label>
                    <input
                      id="campus-quick-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.searchPlaceholder}
                      className="w-full h-10 pl-9 pr-3 text-sm bg-[#F8FAF8] border border-[#D3DCD6] rounded-lg text-[#0F1F18] placeholder:text-[#6D7E75] focus:bg-white focus:border-[#0B5D3B]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Accessibility feature filters">
                    {(
                      [
                        { id: 'all', label: t.filters.all },
                        { id: 'ramp', label: t.filters.ramp },
                        { id: 'elevator', label: t.filters.elevator },
                        { id: 'restroom', label: t.filters.restroom },
                        { id: 'braille', label: t.filters.braille },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={searchFilter === f.id}
                        onClick={() => setSearchFilter(f.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          searchFilter === f.id
                            ? 'bg-[#0B5D3B] text-white'
                            : 'bg-[#EEF2EF] text-[#374A41] hover:bg-[#E1E9E4]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <ul className="flex-1 overflow-y-auto divide-y divide-[#EDF1EE] px-4">
                  {filteredBuildings.length === 0 ? (
                    <li className="py-10 text-center text-xs text-[#5B6D64] space-y-2">
                      <p>{t.noSearchMatches}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSearchFilter('all');
                        }}
                        className="text-[#0B5D3B] font-medium underline underline-offset-2 cursor-pointer"
                      >
                        {t.resetSearch}
                      </button>
                    </li>
                  ) : (
                    filteredBuildings.map((b) => (
                      <li key={b.id} className="py-3 flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedBuilding(b)}
                          className={`${isUr ? 'text-right' : 'text-left'} min-w-0 flex-1 group cursor-pointer`}
                        >
                          <p className="text-sm font-medium text-[#0F1F18] group-hover:text-[#0B5D3B] truncate">
                            {getLocalizedBuildingName(b, language)}
                          </p>
                          <p className="mt-0.5 text-xs text-[#5A6B62] truncate">
                            <span className="font-mono">{b.code}</span>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {[
                                b.accessibility.wheelchairRamp ? 'Step-free ramp' : null,
                                b.accessibility.elevator ? 'Elevator' : null,
                                b.accessibility.brailleSignage ? 'Braille' : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Campus building'}
                            </span>
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onToChange(b.id);
                            setSelectedBuilding(b);
                            setRailTab('route');
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#0B5D3B] hover:bg-[#ECF5F0] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {t.routeBtn}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}

            {railTab === 'assistant' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div className="space-y-1">
                    <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
                      {t.assistantTitle}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#4E6057]">
                      {t.assistantDesc}
                    </p>
                  </div>

                  {assistantHistory.length === 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[#5A6B62]">{t.suggestedQuestions}</p>
                      {ASSISTANT_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={assistantLoading}
                          onClick={() => handleAskAssistant(prompt)}
                          className="w-full text-left px-3 py-2 text-xs text-[#1D3027] bg-[#F5F8F6] hover:bg-[#E9F1EC] border border-[#E0E7E2] rounded-lg transition-colors cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}

                  {assistantError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14] space-y-2"
                    >
                      <p className="leading-relaxed">{assistantError}</p>
                      <button
                        type="button"
                        onClick={() => setRailTab('search')}
                        className="font-semibold underline underline-offset-2 text-[#0F1F18] cursor-pointer"
                      >
                        Browse Campus Search instead
                      </button>
                    </div>
                  )}

                  {assistantLoading && (
                    <p className="text-xs text-[#4D6056]">{t.assistantLookingUp}</p>
                  )}

                  {assistantHistory.map((item, idx) => (
                    <article key={idx} className="space-y-2 pt-3 border-t border-[#EAEFEA] first:border-t-0 first:pt-0">
                      <p className="text-xs font-semibold text-[#0F1F18]">{item.question}</p>
                      <p className="text-xs leading-relaxed text-[#2F4138]">{item.reply.answer}</p>
                      {item.reply.recommendedBuildingIds.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {item.reply.recommendedBuildingIds.map((id) => {
                            const b = buildingMap.get(id);
                            if (!b) return null;
                            return (
                              <button
                                key={id}
                                type="button"
                                onClick={() => {
                                  if (item.reply.suggestedOriginId) {
                                    onFromChange(item.reply.suggestedOriginId);
                                  }
                                  if (item.reply.suggestedMode) {
                                    onModeChange(item.reply.suggestedMode);
                                  }
                                  onToChange(b.id);
                                  setSelectedBuilding(b);
                                  setRailTab('route');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B5D3B] bg-[#ECF5F0] hover:bg-[#DCECE3] rounded-md cursor-pointer"
                              >
                                Route to {b.shortLabel}
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskAssistant();
                  }}
                  className="p-3 border-t border-[#E4EAE6] flex items-center gap-2 bg-[#FAFBF9]"
                >
                  <label htmlFor="assistant-question" className="sr-only">
                    Ask a question about AIOU Sector H-8
                  </label>
                  <input
                    id="assistant-question"
                    type="text"
                    value={assistantInput}
                    onChange={(e) => setAssistantInput(e.target.value)}
                    placeholder={t.assistantPlaceholder}
                    maxLength={400}
                    className="flex-1 min-w-0 h-10 px-3 text-sm bg-white border border-[#D3DCD6] rounded-lg text-[#0F1F18] placeholder:text-[#6D7E75] focus:border-[#0B5D3B]"
                  />
                  <button
                    type="submit"
                    disabled={assistantLoading || assistantInput.trim().length < 2}
                    aria-label="Send question"
                    className="h-10 w-10 inline-flex items-center justify-center rounded-lg bg-[#0B5D3B] text-white hover:bg-[#08472D] disabled:opacity-45 shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Hybrid Live Google Maps + AIOU Schematic Area — always kept LTR so campus geometry never mirrors */}
          <div dir="ltr" className="min-w-0">
            {mapViewMode === 'google' ? (
              <GoogleCampusMap
                buildings={campus.buildings}
                fromBuilding={fromBuilding}
                toBuilding={toBuilding}
                selectedBuilding={selectedBuilding}
                routingMode={routingMode}
                language={language}
                onSelectBuilding={setSelectedBuilding}
                onSetOrigin={(id) => {
                  onFromChange(id);
                  setRailTab('route');
                }}
                onSetDestination={(id) => {
                  onToChange(id);
                  setRailTab('route');
                }}
                onOpenGateCheckIn={onOpenGateCheckIn}
                onSwitchToSchematic={() => setMapViewMode('schematic')}
              />
            ) : (
              <CampusMapSvg
                buildings={campus.buildings}
                nodes={campus.nodes}
                edges={campus.edges}
                route={route}
                fromBuildingId={fromBuilding?.id ?? ''}
                toBuildingId={toBuilding?.id ?? ''}
                fromBuilding={fromBuilding}
                toBuilding={toBuilding}
                selectedBuilding={selectedBuilding}
                activeStepIndex={activeStepIndex}
                routingMode={routingMode}
                language={language}
                activeReports={campus.reports}
                blockedEdgeIds={campus.blockedEdgeIds}
                onSelectBuilding={setSelectedBuilding}
                onSetOrigin={(id) => {
                  onFromChange(id);
                  setRailTab('route');
                }}
                onSetDestination={(id) => {
                  onToChange(id);
                  setRailTab('route');
                }}
                onOpenGateCheckIn={onOpenGateCheckIn}
                onSelectStepIndex={handleSelectStep}
                onSwitchToGoogle={() => setMapViewMode('google')}
              />
            )}
          </div>
        </div>
      </section>

      {/* Essential campus overview row with exact verified counts */}
      <section aria-label="Pilot campus summary" className="border-y border-[#DDE3DF] py-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-[#5A6B62]">Mapped campus spaces</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-medium text-[#0F1F18]">
              {campus.buildings.filter((b) => !b.isGate).length}
            </p>
            <p className="mt-0.5 text-xs text-[#5A6B62]">
              {campus.buildings.filter((b) => !b.isGate && b.accessibility.wheelchairRamp).length} with step-free ramps
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5A6B62]">Digital QR gates</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-medium text-[#0F1F18]">
              {campus.buildings.filter((b) => b.isGate).length}
            </p>
            <p className="mt-0.5 text-xs text-[#5A6B62]">Pedestrian & vehicle self-entry</p>
          </div>
          <div>
            <p className="text-xs text-[#5A6B62]">Shuttle & feeder routes</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-medium text-[#0F1F18]">
              {campus.transport.length}
            </p>
            <p className="mt-0.5 text-xs text-[#5A6B62]">
              {campus.transport.filter((t) => t.wheelchairLift).length} wheelchair-ramp equipped
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5A6B62]">Active access notices</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-medium text-[#0F1F18]">
              {activeNoticesCount}
            </p>
            <p className="mt-0.5 text-xs text-[#5A6B62]">Updated by campus reports</p>
          </div>
        </div>
      </section>

      {/* Architectural Pilot Highlights (3 curated photographic cards) */}
      <section aria-labelledby="highlights-heading" className="space-y-4 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 id="highlights-heading" className="font-display text-xl font-semibold text-[#0F1F18]">
              Core services at Sector H-8
            </h2>
            <p className="text-sm text-[#4F6158]">
              Built specifically around Allama Iqbal Open University’s main Islamabad campus layout and gate workflow.
            </p>
          </div>
          <p className="text-xs text-[#5B6D64] tabular-nums">
            Facilitation helpline: {campus.institution.facilitationPhone}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          <article className="surface-panel bg-white border border-[#DCE3DE] rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#E7ECE8]">
              <CampusImage imageKey="courtyard" fallbackTitle="AIOU Accessible Courtyard" />
            </div>
            <div className="p-5 flex-1 flex flex-col">
              <p className="text-xs text-[#5B6D64]">Directory · Accessibility audit</p>
              <h3 className="mt-1 font-display text-base font-semibold text-[#0F1F18]">
                Step-free ramps & facilities
              </h3>
              <p className="mt-1.5 text-sm text-[#46584F] leading-relaxed flex-1">
                Compare ramp grades, elevators, accessible restrooms, tactile strips, and Braille signage across every faculty block.
              </p>
              <button
                type="button"
                onClick={() => onOpenView('directory')}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B5D3B] hover:text-[#08472D] w-fit cursor-pointer"
              >
                Open building directory
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </article>

          <article className="surface-panel bg-white border border-[#DCE3DE] rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#E7ECE8]">
              <CampusImage imageKey="library" fallbackTitle="AIOU Central Library" />
            </div>
            <div className="p-5 flex-1 flex flex-col">
              <p className="text-xs text-[#5B6D64]">Student support · Assistive tech</p>
              <h3 className="mt-1 font-display text-base font-semibold text-[#0F1F18]">
                Central Library & Braille corner
              </h3>
              <p className="mt-1.5 text-sm text-[#46584F] leading-relaxed flex-1">
                Reach the barrier-free limestone entry plaza, NVDA/JAWS study stations, and audio collections via the shaded eastern ramp.
              </p>
              <button
                type="button"
                onClick={() => {
                  onFromChange('aiou-gate-1');
                  onToChange('aiou-central-library');
                  onModeChange('wheelchair');
                  setRailTab('route');
                  const lib = buildingMap.get('aiou-central-library');
                  if (lib) setSelectedBuilding(lib);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B5D3B] hover:text-[#08472D] w-fit cursor-pointer"
              >
                Route step-free to library
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </article>

          <article className="surface-panel bg-white border border-[#DCE3DE] rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#E7ECE8]">
              <CampusImage imageKey="gate" fallbackTitle="AIOU Gate 1 Digital QR Check-In" />
            </div>
            <div className="p-5 flex-1 flex flex-col">
              <p className="text-xs text-[#5B6D64]">Security · Paperless gate register</p>
              <h3 className="mt-1 font-display text-base font-semibold text-[#0F1F18]">
                QR visitor & vehicle gate entry
              </h3>
              <p className="mt-1.5 text-sm text-[#46584F] leading-relaxed flex-1">
                Outside visitors scan a gate QR standee to record name, visit purpose, CNIC number, ID card photo, and vehicle plate automatically.
              </p>
              <button
                type="button"
                onClick={() => onOpenView('gate-pass')}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#0B5D3B] hover:text-[#08472D] w-fit cursor-pointer"
              >
                Open Gate QR standees
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
