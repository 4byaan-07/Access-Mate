import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Bus,
  Compass,
  DoorOpen,
  Minus,
  Navigation,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AccessibilityReport,
  AppLanguage,
  Building,
  ComputedRoute,
  NavEdge,
  NavNode,
  RoutingMode,
} from '../types/campus';
import {
  formatStepInstruction,
  getLocalizedBuildingName,
  JOURNEY_COPY,
} from '../utils/i18n';
import {
  estimateWalkMinutes,
  formatCardinalDirection,
} from '../utils/liveNavigation';
import { CampusImage } from './CampusImage';

const MAP_W = 1120;
const MAP_H = 720;

interface CampusMapSvgProps {
  buildings: Building[];
  nodes: NavNode[];
  edges: NavEdge[];
  route: ComputedRoute | null;
  fromBuildingId: string;
  toBuildingId: string;
  fromBuilding: Building | null;
  toBuilding: Building | null;
  selectedBuilding: Building | null;
  activeStepIndex?: number | null;
  routingMode: RoutingMode;
  language: AppLanguage;
  activeReports: AccessibilityReport[];
  blockedEdgeIds: string[];
  onSelectBuilding: (building: Building | null) => void;
  onSetOrigin: (buildingId: string) => void;
  onSetDestination: (buildingId: string) => void;
  onOpenGateCheckIn: (gateId: string) => void;
  onSelectStepIndex: (idx: number | null) => void;
  onSwitchToGoogle: () => void;
}

const TREE_CLUSTERS: Array<{ x: number; y: number; r: number }> = [
  { x: 96, y: 146, r: 15 },
  { x: 112, y: 170, r: 11 },
  { x: 296, y: 148, r: 14 },
  { x: 495, y: 148, r: 13 },
  { x: 738, y: 148, r: 16 },
  { x: 766, y: 168, r: 12 },
  { x: 1008, y: 148, r: 16 },
  { x: 224, y: 296, r: 11 },
  { x: 422, y: 296, r: 11 },
  { x: 738, y: 278, r: 11 },
  { x: 1036, y: 332, r: 14 },
  { x: 92, y: 494, r: 15 },
  { x: 526, y: 492, r: 12 },
  { x: 584, y: 492, r: 12 },
  { x: 790, y: 492, r: 11 },
  { x: 1028, y: 496, r: 14 },
  { x: 286, y: 604, r: 12 },
  { x: 678, y: 604, r: 12 },
  { x: 948, y: 604, r: 13 },
];

const CATEGORY_LABEL: Record<Building['category'], string> = {
  academic: 'Academic Faculty',
  administration: 'Administration',
  student_services: 'Student Services',
  gate: 'Entry Gate & QR Post',
  amenity: 'Campus Facility',
};

export function CampusMapSvg({
  buildings,
  nodes,
  edges,
  route,
  fromBuildingId,
  toBuildingId,
  fromBuilding,
  toBuilding,
  selectedBuilding,
  activeStepIndex = null,
  routingMode,
  language,
  activeReports,
  blockedEdgeIds,
  onSelectBuilding,
  onSetOrigin,
  onSetDestination,
  onOpenGateCheckIn,
  onSelectStepIndex,
  onSwitchToGoogle,
}: CampusMapSvgProps) {
  const jt = JOURNEY_COPY[language];
  const isUr = language === 'ur';

  const [zoom, setZoom] = useState(1);
  const [showRamps, setShowRamps] = useState(true);
  const [showShuttles, setShowShuttles] = useState(true);
  const [showGates, setShowGates] = useState(true);
  const [showAlerts, setShowAlerts] = useState(true);

  const [navState, setNavState] = useState<'idle' | 'running' | 'paused' | 'arrived'>('idle');
  const [navWarning, setNavWarning] = useState<string | null>(null);
  const [navProgress, setNavProgress] = useState(0);
  const [navStepIdx, setNavStepIdx] = useState(0);
  const [voiceActive, setVoiceActive] = useState(false);

  const navRafRef = useRef<number | null>(null);
  const navProgressRef = useRef(0);
  const lastSpokenStepRef = useRef(-1);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const blockedSet = useMemo(() => new Set(blockedEdgeIds), [blockedEdgeIds]);
  const activeRouteNodes = useMemo(
    () =>
      route?.reachable && route.nodeIds.length >= 2
        ? route.nodeIds.map((id) => nodeMap.get(id)).filter((n): n is NavNode => Boolean(n))
        : [],
    [route, nodeMap],
  );
  const activeRoutePoints = useMemo(
    () => activeRouteNodes.map((n) => `${n.x},${n.y}`).join(' '),
    [activeRouteNodes],
  );

  const routeSignature = `${fromBuildingId}=>${toBuildingId}:${routingMode}`;
  const prevRouteSigRef = useRef(routeSignature);
  useEffect(() => {
    if (prevRouteSigRef.current !== routeSignature) {
      prevRouteSigRef.current = routeSignature;
      navProgressRef.current = 0;
      lastSpokenStepRef.current = -1;
      setNavState('idle');
      setNavProgress(0);
      setNavStepIdx(0);
      setNavWarning(null);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  }, [routeSignature]);

  useEffect(() => {
    if (navState !== 'running' || activeRouteNodes.length < 2 || !route?.reachable) {
      return;
    }
    let lastTs = performance.now();
    const durationMs = Math.max(12000, Math.min(26000, (route.totalDistanceMeters / 22) * 1000));

    const tick = (now: number) => {
      const dt = Math.min(120, now - lastTs);
      lastTs = now;
      navProgressRef.current = Math.min(1, navProgressRef.current + dt / durationMs);
      setNavProgress(navProgressRef.current);

      const segIdx = Math.min(
        Math.max(0, route.steps.length - 1),
        Math.floor(navProgressRef.current * Math.max(1, route.steps.length - 1)),
      );
      setNavStepIdx(segIdx);
      onSelectStepIndex(segIdx);

      if (navProgressRef.current >= 1) {
        setNavState('arrived');
        onSelectStepIndex(Math.max(0, route.steps.length - 1));
        return;
      }
      navRafRef.current = requestAnimationFrame(tick);
    };

    navRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (navRafRef.current !== null) {
        cancelAnimationFrame(navRafRef.current);
        navRafRef.current = null;
      }
    };
  }, [navState, activeRouteNodes.length, route, onSelectStepIndex]);

  useEffect(() => {
    if (navState !== 'running' || !voiceActive || !route?.reachable) return;
    const step = route.steps[navStepIdx];
    if (!step || lastSpokenStepRef.current === navStepIdx) return;
    lastSpokenStepRef.current = navStepIdx;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(formatStepInstruction(step, language));
      u.lang = language === 'ur' ? 'ur-PK' : 'en-US';
      u.rate = 0.96;
      window.speechSynthesis.speak(u);
    }
  }, [navState, voiceActive, route, navStepIdx, language]);

  const walkerPose = useMemo(() => {
    if (activeRouteNodes.length < 2) return null;
    let total = 0;
    const lens: number[] = [];
    for (let i = 0; i < activeRouteNodes.length - 1; i++) {
      const d = Math.hypot(
        activeRouteNodes[i + 1].x - activeRouteNodes[i].x,
        activeRouteNodes[i + 1].y - activeRouteNodes[i].y,
      );
      lens.push(d);
      total += d;
    }
    if (total <= 0.1) {
      return { x: activeRouteNodes[0].x, y: activeRouteNodes[0].y, bearingDeg: 0 };
    }
    const target = total * Math.max(0, Math.min(1, navProgress));
    let acc = 0;
    for (let i = 0; i < lens.length; i++) {
      const seg = lens[i];
      if (acc + seg >= target || i === lens.length - 1) {
        const r = seg > 0 ? Math.min(1, Math.max(0, (target - acc) / seg)) : 0;
        const a = activeRouteNodes[i];
        const b = activeRouteNodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const angleRad = Math.atan2(dx, -dy);
        const bearingDeg = ((angleRad * 180) / Math.PI + 360) % 360;
        return {
          x: a.x + dx * r,
          y: a.y + dy * r,
          bearingDeg,
        };
      }
      acc += seg;
    }
    return { x: activeRouteNodes[0].x, y: activeRouteNodes[0].y, bearingDeg: 0 };
  }, [activeRouteNodes, navProgress]);

  const handleStartNavigation = useCallback(() => {
    if (!fromBuilding || !toBuilding || fromBuilding.id === toBuilding.id || !route?.reachable) {
      setNavWarning(jt.sameOriginWarning);
      return;
    }
    setNavWarning(null);
    navProgressRef.current = 0;
    lastSpokenStepRef.current = -1;
    setNavProgress(0);
    setNavStepIdx(0);
    setNavState('running');
    onSelectStepIndex(0);
  }, [fromBuilding, toBuilding, route?.reachable, jt.sameOriginWarning, onSelectStepIndex]);

  const handleStopNavigation = () => {
    navProgressRef.current = 0;
    lastSpokenStepRef.current = -1;
    setNavState('idle');
    setNavProgress(0);
    setNavStepIdx(0);
    onSelectStepIndex(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const activeLeg = useMemo(() => {
    if (activeStepIndex === null || !route?.reachable) return null;
    const step = route.steps[activeStepIndex];
    if (!step) return null;
    const from = nodeMap.get(step.fromNodeId);
    const to = nodeMap.get(step.toNodeId);
    if (!from || !to) return null;
    return { from, to, index: step.index };
  }, [activeStepIndex, route, nodeMap]);

  const startNode = route?.reachable ? nodeMap.get(route.fromNodeId) : null;
  const endNode = route?.reachable ? nodeMap.get(route.toNodeId) : null;

  const alertBuildingIds = useMemo(
    () =>
      new Set(
        activeReports
          .filter((r) => (r.status === 'open' || r.status === 'in_progress') && r.buildingId)
          .map((r) => r.buildingId as string),
      ),
    [activeReports],
  );

  const shuttleNodes = useMemo(() => nodes.filter((n) => n.kind === 'shuttle'), [nodes]);
  const rampNodes = useMemo(() => nodes.filter((n) => n.kind === 'ramp'), [nodes]);
  const stairEdges = useMemo(() => edges.filter((e) => e.hasStairs), [edges]);

  const stepZoom = (delta: number) => {
    setZoom((prev) => Math.max(1, Math.min(1.65, Number((prev + delta).toFixed(2)))));
  };

  const totalMeters = route?.totalDistanceMeters ?? 0;
  const remainingMeters =
    navState === 'arrived' ? 0 : Math.max(0, Math.round(totalMeters * (1 - navProgress)));
  const etaMinutes = estimateWalkMinutes(remainingMeters, routingMode);
  const bearingDeg = Math.round(walkerPose?.bearingDeg ?? 0);
  const cardinal = formatCardinalDirection(bearingDeg);
  const activeStep = route?.steps[navStepIdx] ?? route?.steps[0] ?? null;

  return (
    <div
      data-testid="schematic-campus-map-shell"
      className="surface-panel relative flex flex-col bg-[#E6ECE7] border border-[#D8E0DA] rounded-xl overflow-hidden"
    >
      {/* Top Map Toolbar + View Switcher + Start Navigation */}
      <div
        dir={isUr ? 'rtl' : 'ltr'}
        className="px-3.5 py-2.5 border-b border-[#E4EAE6] bg-[#F8FAF8] flex flex-wrap items-center justify-between gap-2"
      >
        <div className="inline-flex items-center p-0.5 rounded-lg bg-[#E9EEEB]" role="group" aria-label="Map view mode">
          <span className="px-2.5 py-1.5 text-xs font-semibold rounded-md bg-white text-[#0F1F18] shadow-xs whitespace-nowrap">
            {jt.viewSchematic}
          </span>
          <button
            type="button"
            data-testid="switch-to-google-map"
            onClick={onSwitchToGoogle}
            className="px-2.5 py-1.5 text-xs font-medium rounded-md text-[#44564D] hover:text-[#0F1F18] whitespace-nowrap cursor-pointer"
          >
            {jt.viewGoogleMap}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {navState === 'idle' ? (
            <button
              type="button"
              data-testid="schematic-start-journey-btn"
              onClick={handleStartNavigation}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {jt.startJourney}
            </button>
          ) : (
            <>
              {(navState === 'running' || navState === 'paused') && (
                <button
                  type="button"
                  onClick={() => setNavState((s) => (s === 'running' ? 'paused' : 'running'))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CFD8D2] rounded-lg text-[#0F1F18] hover:bg-[#EEF3F0] whitespace-nowrap cursor-pointer"
                >
                  {navState === 'running' ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-[#0B5D3B]" />
                      <span>{jt.pauseNavigation}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-[#0B5D3B]" />
                      <span>{jt.resumeNavigation}</span>
                    </>
                  )}
                </button>
              )}
              {navState === 'arrived' && (
                <button
                  type="button"
                  onClick={handleStartNavigation}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#0B5D3B] text-white rounded-lg hover:bg-[#08472D] whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{jt.replayNavigation}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setVoiceActive((v) => !v)}
                aria-label={voiceActive ? 'Mute voice guidance' : 'Enable voice guidance'}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border cursor-pointer ${
                  voiceActive
                    ? 'bg-[#0B5D3B] text-white border-[#0B5D3B]'
                    : 'bg-white text-[#23352C] border-[#CFD8D2]'
                }`}
              >
                {voiceActive ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                data-testid="schematic-stop-journey-btn"
                onClick={handleStopNavigation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#8A1C14] hover:bg-[#6E140E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3 h-3" aria-hidden="true" />
                {jt.stopJourney}
              </button>
            </>
          )}
        </div>
      </div>

      {navWarning && (
        <div
          dir={isUr ? 'rtl' : 'ltr'}
          className="px-4 py-2 bg-[#FDF6E9] border-b border-[#E7CE9C] text-xs font-medium text-[#6E4404] flex items-center justify-between gap-2"
        >
          <span>{navWarning}</span>
          <button
            type="button"
            onClick={() => setNavWarning(null)}
            className="font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Turn-by-Turn Navigation Telemetry Bar */}
      {navState !== 'idle' && (
        <div
          data-testid="schematic-journey-hud"
          dir={isUr ? 'rtl' : 'ltr'}
          className={`px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            navState === 'arrived'
              ? 'bg-[#ECF5F0] border-[#0B5D3B]/30 text-[#08472D]'
              : 'bg-[#0F1F18] border-[#1E3329] text-white'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-mono text-[10px] uppercase tracking-wider opacity-80">
              {navState === 'arrived'
                ? jt.arrivedTitle
                : `${jt.usingSimulatedGps} · Step ${navStepIdx + 1}/${Math.max(1, route?.steps.length ?? 1)}`}
            </p>
            <p className="text-sm font-semibold leading-snug">
              {navState === 'arrived'
                ? getLocalizedBuildingName(toBuilding, language)
                : activeStep
                  ? formatStepInstruction(activeStep, language)
                  : `${getLocalizedBuildingName(fromBuilding, language)} → ${getLocalizedBuildingName(toBuilding, language)}`}
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums" dir="ltr">
            <div>
              <p className="text-[10px] uppercase opacity-75">{jt.remaining}</p>
              <p data-testid="schematic-remaining-meters" className="text-sm font-semibold">
                {remainingMeters} m
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase opacity-75">{jt.eta}</p>
              <p className="text-sm font-semibold">
                {etaMinutes === 0 ? '< 1 min' : `${etaMinutes} min`}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase opacity-75">{jt.bearing}</p>
              <p className="text-sm font-semibold inline-flex items-center gap-1">
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                {cardinal} {bearingDeg}°
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable zoom stage */}
      <div className="relative flex-1 overflow-auto flex items-center bg-[#E6ECE7]">
        <div
          className="relative w-full min-w-[760px] origin-top-left transition-transform duration-200 ease-out"
          style={{
            aspectRatio: `${MAP_W} / ${MAP_H}`,
            width: `${zoom * 100}%`,
          }}
        >
          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            className="absolute inset-0 w-full h-full select-none"
            role="img"
            aria-label="Interactive architectural map of Allama Iqbal Open University, Sector H-8, Islamabad"
          >
            {/* Outer Islamabad Sector H-8 land field */}
            <rect x="0" y="0" width={MAP_W} height={MAP_H} fill="#E6ECE7" />

            {/* Subtle top Margalla horizon contour bands */}
            <path
              d="M0 44 L180 28 L340 38 L520 22 L720 34 L910 20 L1120 36 L1120 56 L0 56 Z"
              fill="#D6E1D9"
              opacity="0.7"
            />

            {/* Surrounding arterial roads */}
            <rect x="0" y="42" width={MAP_W} height="28" fill="#D5DBD7" />
            <line x1="0" y1="56" x2={MAP_W} y2="56" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="10 10" opacity="0.85" />
            <text x="560" y="34" textAnchor="middle" fill="#4E6057" fontSize="11" fontWeight="600" letterSpacing="0.06em">
              SRINAGAR HIGHWAY (NORTH — TOWARD MARGALLA HILLS)
            </text>

            {/* West & East Sector Link Roads */}
            <rect x="0" y="42" width="44" height="678" fill="#DCE2DE" />
            <rect x="1076" y="42" width="44" height="678" fill="#DCE2DE" />
            <text
              x="22"
              y="380"
              textAnchor="middle"
              fill="#55665E"
              fontSize="10"
              fontWeight="600"
              transform="rotate(-90 22 380)"
              letterSpacing="0.06em"
            >
              H-8/2 PARK ROAD
            </text>
            <text
              x="1098"
              y="380"
              textAnchor="middle"
              fill="#55665E"
              fontSize="10"
              fontWeight="600"
              transform="rotate(90 1098 380)"
              letterSpacing="0.06em"
            >
              SHABBIR SHARIF ROAD
            </text>

            {/* South Service Road facing Gates 1, 2, 3 */}
            <rect x="0" y="654" width={MAP_W} height="34" fill="#CFD7D2" />
            <line x1="0" y1="671" x2={MAP_W} y2="671" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="10 10" opacity="0.85" />
            <text x="560" y="704" textAnchor="middle" fill="#46574E" fontSize="11" fontWeight="600" letterSpacing="0.06em">
              ASHFAQ AHMED / SERVICE ROAD SOUTH · SECTOR H-8, ISLAMABAD
            </text>

            {/* AIOU Campus Boundary Enclosure */}
            <rect
              x="58"
              y="84"
              width="1004"
              height="558"
              rx="14"
              fill="#F1F5F1"
              stroke="#B4C2B9"
              strokeWidth="2"
            />

            {/* Manicured campus quadrangle lawns */}
            <rect x="78" y="102" width="964" height="122" rx="10" fill="#E3ECE4" />
            <rect x="78" y="264" width="964" height="136" rx="10" fill="#E6EFE7" />
            <rect x="78" y="440" width="964" height="106" rx="10" fill="#E3ECE4" />

            {/* Subtle central courtyard plaza pad between VC Admin & Library */}
            <rect x="492" y="232" width="188" height="192" rx="8" fill="#EAECE9" opacity="0.55" />
            <circle cx="555" cy="418" r="18" fill="#DCE9E3" stroke="#9BB6A8" strokeWidth="1.5" />
            <circle cx="555" cy="418" r="7" fill="#B5D3C6" />

            {/* Tree canopy clusters */}
            {TREE_CLUSTERS.map((tree, idx) => (
              <g key={idx} opacity="0.82">
                <circle cx={tree.x + 2} cy={tree.y + 3} r={tree.r} fill="#C6D6C9" />
                <circle cx={tree.x} cy={tree.y} r={tree.r} fill="#CFE0D1" stroke="#B6CCB9" strokeWidth="1" />
              </g>
            ))}

            {/* Zone orientation captions positioned clear of vertical walkways */}
            <text x="90" y="114" fill="#52665B" fontSize="9.5" fontWeight="600" paintOrder="stroke" stroke="#E3ECE4" strokeWidth="4">
              North Academic Row
            </text>
            <text x="90" y="280" fill="#52665B" fontSize="9.5" fontWeight="600" paintOrder="stroke" stroke="#E6EFE7" strokeWidth="4">
              Central Boulevard
            </text>
            <text x="150" y="454" fill="#52665B" fontSize="9.5" fontWeight="600" paintOrder="stroke" stroke="#E3ECE4" strokeWidth="4">
              Student Services & South Terrace
            </text>

            {/* Primary internal vehicular drive lines aligned to gates */}
            <line x1="186" y1="654" x2="186" y2="612" stroke="#C5CEC8" strokeWidth="14" />
            <line x1="555" y1="654" x2="555" y2="612" stroke="#C5CEC8" strokeWidth="18" />
            <line x1="816" y1="654" x2="816" y2="612" stroke="#C5CEC8" strokeWidth="16" />

            {/* Base paved campus walkway network */}
            {edges.map((edge) => {
              const a = nodeMap.get(edge.from);
              const b = nodeMap.get(edge.to);
              if (!a || !b) return null;
              const isBlocked = blockedSet.has(edge.id);
              return (
                <g key={edge.id}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="#C6D0C9"
                    strokeWidth={edge.hasStairs ? 10 : 12}
                    strokeLinecap="round"
                  />
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={
                      isBlocked && showAlerts
                        ? '#FBEAE8'
                        : edge.hasStairs
                          ? '#F4ECDF'
                          : '#FFFFFF'
                    }
                    strokeWidth={edge.hasStairs ? 7 : 9}
                    strokeLinecap="round"
                  />
                  {showRamps && edge.hasTactilePaving && !edge.hasStairs && !isBlocked && (
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#D3A739"
                      strokeWidth="1.75"
                      strokeDasharray="4 5"
                      opacity="0.72"
                    />
                  )}
                  {isBlocked && showAlerts && (
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#B42318"
                      strokeWidth="2.5"
                      strokeDasharray="5 4"
                    />
                  )}
                </g>
              );
            })}

            {/* Stair shortcut indicators so users can visually see terrace steps */}
            {stairEdges.map((edge) => {
              const a = nodeMap.get(edge.from);
              const b = nodeMap.get(edge.to);
              if (!a || !b) return null;
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              return (
                <g key={`stairs-${edge.id}`}>
                  <rect
                    x={mx - 22}
                    y={my - 9}
                    width="44"
                    height="18"
                    rx="4"
                    fill="#FDF6E9"
                    stroke="#B57614"
                    strokeWidth="1"
                  />
                  <text
                    x={mx}
                    y={my + 3}
                    textAnchor="middle"
                    fill="#7C4D07"
                    fontSize="9"
                    fontWeight="600"
                  >
                    Steps
                  </text>
                </g>
              );
            })}

            {/* Architectural building footprints with subtle drop elevation */}
            {buildings.map((b) => {
              const x = b.mapX - b.footprintW / 2;
              const y = b.mapY - b.footprintH / 2;
              const isSelected = selectedBuilding?.id === b.id;
              const isEndpoint = b.id === fromBuildingId || b.id === toBuildingId;

              let fill = '#FFFFFF';
              let stroke = '#AEBBB3';
              if (b.isGate) {
                fill = '#E3EFE8';
                stroke = '#5C8D74';
              } else if (b.category === 'student_services') {
                fill = '#F4F8F5';
                stroke = '#8FA899';
              } else if (b.category === 'administration') {
                fill = '#F8F6F2';
                stroke = '#A49B8E';
              }

              if (isSelected || isEndpoint) {
                fill = '#EDF6F1';
                stroke = '#0B5D3B';
              }

              return (
                <g key={b.id} opacity={b.isGate && !showGates ? 0.35 : 1}>
                  {/* Subtle flat architectural shadow */}
                  <rect
                    x={x + 4}
                    y={y + 5}
                    width={b.footprintW}
                    height={b.footprintH}
                    rx="7"
                    fill="#B9C7BD"
                    opacity="0.55"
                  />
                  {/* Main roof slab */}
                  <rect
                    x={x}
                    y={y}
                    width={b.footprintW}
                    height={b.footprintH}
                    rx="7"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected || isEndpoint ? 2.4 : 1.25}
                  />
                  {/* Inner architectural parapet outline */}
                  {!b.isGate && (
                    <rect
                      x={x + 5}
                      y={y + 5}
                      width={b.footprintW - 10}
                      height={b.footprintH - 10}
                      rx="4"
                      fill="none"
                      stroke={stroke}
                      strokeWidth="0.7"
                      opacity="0.45"
                    />
                  )}
                </g>
              );
            })}

            {/* Computed A* Navigation Route Overlay */}
            {activeRoutePoints && (
              <g>
                <polyline
                  points={activeRoutePoints}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.92"
                />
                <polyline
                  points={activeRoutePoints}
                  fill="none"
                  stroke={route?.isStepFree ? '#0B5D3B' : '#A86200'}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={activeRoutePoints}
                  fill="none"
                  stroke="#D9F5E7"
                  strokeWidth="2.2"
                  strokeDasharray="6 8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="animate-route-dash"
                />
                {activeLeg && (
                  <g>
                    <line
                      x1={activeLeg.from.x}
                      y1={activeLeg.from.y}
                      x2={activeLeg.to.x}
                      y2={activeLeg.to.y}
                      stroke="#D97706"
                      strokeWidth="7.5"
                      strokeLinecap="round"
                    />
                    <circle
                      cx={activeLeg.to.x}
                      cy={activeLeg.to.y}
                      r="9.5"
                      fill="#FEF3C7"
                      stroke="#B45309"
                      strokeWidth="2"
                    />
                    <text
                      x={activeLeg.to.x}
                      y={activeLeg.to.y + 3.2}
                      textAnchor="middle"
                      fill="#78350F"
                      fontSize="9"
                      fontWeight="700"
                    >
                      {activeLeg.index}
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* Ramp junction markers */}
            {showRamps &&
              rampNodes.map((node) => (
                <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                  <circle r="7.5" fill="#FFFFFF" stroke="#0B5D3B" strokeWidth="1.5" />
                  <text y="3" textAnchor="middle" fill="#0B5D3B" fontSize="8.5" fontWeight="700">
                    R
                  </text>
                </g>
              ))}

            {/* Shuttle stop markers */}
            {showShuttles &&
              shuttleNodes.map((node) => (
                <g key={node.id} transform={`translate(${node.x + 16}, ${node.y})`}>
                  <rect x="-8" y="-7" width="16" height="14" rx="3" fill="#0E5A8A" />
                  <text y="3" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="700">
                    S
                  </text>
                </g>
              ))}

            {/* Route start (A) and finish (B) pins */}
            {startNode && (
              <g transform={`translate(${startNode.x}, ${startNode.y})`}>
                <circle r="11" fill="#102019" stroke="#FFFFFF" strokeWidth="2.5" />
                <text y="3.5" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700">
                  A
                </text>
              </g>
            )}
            {endNode && (
              <g transform={`translate(${endNode.x}, ${endNode.y})`}>
                <circle r="12" fill="#0B5D3B" stroke="#FFFFFF" strokeWidth="2.5" />
                <text y="3.8" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="700">
                  B
                </text>
              </g>
            )}

            {/* Animated Live Navigator Beacon when running/paused/arrived */}
            {navState !== 'idle' && walkerPose && (
              <g transform={`translate(${walkerPose.x}, ${walkerPose.y})`}>
                <circle r="16" fill="#0B5D3B" opacity="0.22" />
                <circle r="10.5" fill="#0B5D3B" stroke="#FFFFFF" strokeWidth="2.5" />
                <g transform={`rotate(${Math.round(walkerPose.bearingDeg)})`}>
                  <polygon points="0,-7 4.8,5.5 0,2.5 -4.8,5.5" fill="#F59E0B" />
                </g>
              </g>
            )}

            {/* North arrow & graphic metric scale bar */}
            <g transform="translate(1018, 108)">
              <circle r="15" fill="#FFFFFF" stroke="#B9C6BD" strokeWidth="1" />
              <path d="M0 -9 L4.5 4 L0 1.2 L-4.5 4 Z" fill="#0F1F18" />
              <text y="12" textAnchor="middle" fill="#46574E" fontSize="7" fontWeight="700">
                N
              </text>
            </g>

            <g transform="translate(342, 620)">
              <line x1="0" y1="8" x2="80" y2="8" stroke="#3E5047" strokeWidth="2" />
              <line x1="0" y1="4" x2="0" y2="12" stroke="#3E5047" strokeWidth="2" />
              <line x1="40" y1="5" x2="40" y2="11" stroke="#3E5047" strokeWidth="1.5" />
              <line x1="80" y1="4" x2="80" y2="12" stroke="#3E5047" strokeWidth="2" />
              <text x="0" y="0" fill="#46574E" fontSize="9" fontFamily="IBM Plex Mono, monospace">
                0
              </text>
              <text x="40" y="0" textAnchor="middle" fill="#46574E" fontSize="9" fontFamily="IBM Plex Mono, monospace">
                50m
              </text>
              <text x="80" y="0" textAnchor="middle" fill="#46574E" fontSize="9" fontFamily="IBM Plex Mono, monospace">
                100m
              </text>
            </g>
          </svg>

          {/* Accessible HTML button layer mapped precisely over each SVG footprint */}
          {buildings.map((b) => {
            if (b.isGate && !showGates) return null;
            const isSelected = selectedBuilding?.id === b.id;
            const isStart = b.id === fromBuildingId;
            const isEnd = b.id === toBuildingId;
            const hasAlert = showAlerts && alertBuildingIds.has(b.id);

            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBuilding(b)}
                aria-label={`${b.name} (${b.code})${b.accessibility.wheelchairRamp ? ', step-free ramp available' : ''}${hasAlert ? ', active accessibility notice' : ''}`}
                aria-pressed={isSelected}
                style={{
                  left: `${((b.mapX - b.footprintW / 2) / MAP_W) * 100}%`,
                  top: `${((b.mapY - b.footprintH / 2) / MAP_H) * 100}%`,
                  width: `${(b.footprintW / MAP_W) * 100}%`,
                  height: `${(b.footprintH / MAP_H) * 100}%`,
                }}
                className={`absolute flex flex-col items-center justify-center px-1.5 text-center rounded-[7px] transition-colors cursor-pointer ${
                  isSelected
                    ? 'text-[#08472D]'
                    : 'text-[#102019] hover:bg-[#0B5D3B]/[0.06]'
                }`}
              >
                <span className="font-mono text-[10px] font-medium leading-none tracking-tight text-[#4D6056]">
                  {b.code}
                  {isStart ? ' · A' : isEnd ? ' · B' : ''}
                </span>
                <span className="mt-0.5 text-[11px] font-semibold leading-tight line-clamp-2">
                  {b.shortLabel}
                </span>
                {hasAlert && (
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-[#A86200] absolute top-1 right-1"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Building Floating Inspection Sheet */}
      {selectedBuilding && (
        <aside
          aria-label={`Details for ${selectedBuilding.name}`}
          className="sm:absolute sm:top-4 sm:right-4 sm:w-[330px] bg-white border-t sm:border border-[#D4DDD7] sm:rounded-xl overflow-hidden shadow-sm z-20"
        >
          {selectedBuilding.imageKey && (
            <div className="h-28 w-full overflow-hidden border-b border-[#E5EAE6]">
              <CampusImage
                imageKey={selectedBuilding.imageKey}
                fallbackTitle={selectedBuilding.name}
              />
            </div>
          )}
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-muted-ink text-[#5A6B62]">
                  <span className="font-mono font-medium text-[#0B5D3B]">{selectedBuilding.code}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{CATEGORY_LABEL[selectedBuilding.category]}</span>
                </p>
                <h3 className="mt-0.5 font-display text-base font-semibold text-[#0F1F18] leading-snug">
                  {selectedBuilding.name}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close building details"
                onClick={() => onSelectBuilding(null)}
                className="p-1.5 rounded-md text-[#52645B] hover:bg-[#EEF3F0] hover:text-[#0F1F18] shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-[#3E4F46]">
              {selectedBuilding.description}
            </p>

            <dl className="mt-3 pt-3 border-t border-[#E8EDE9] grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <dt className="text-[#62726A]">Hours</dt>
                <dd className="text-[#102019] font-medium mt-0.5">{selectedBuilding.hours}</dd>
              </div>
              <div>
                <dt className="text-[#62726A]">Floors & Contact</dt>
                <dd className="text-[#102019] font-medium mt-0.5 tabular-nums">
                  {selectedBuilding.floors} {selectedBuilding.floors === 1 ? 'level' : 'levels'}
                  {selectedBuilding.contactExt ? ` · ${selectedBuilding.contactExt}` : ''}
                </dd>
              </div>
            </dl>

            <div className="mt-3 pt-3 border-t border-[#E8EDE9]">
              <p className="text-xs font-medium text-[#102019]">Accessibility features</p>
              <p className="mt-1 text-xs text-[#42544B] leading-relaxed">
                {[
                  selectedBuilding.accessibility.wheelchairRamp
                    ? `Ramp (${selectedBuilding.accessibility.rampGrade})`
                    : 'No ramp',
                  selectedBuilding.accessibility.elevator ? 'Elevator' : null,
                  selectedBuilding.accessibility.accessibleRestroom ? 'Accessible restroom' : null,
                  selectedBuilding.accessibility.tactilePaving ? 'Tactile path' : null,
                  selectedBuilding.accessibility.brailleSignage ? 'Braille signage' : null,
                  selectedBuilding.accessibility.audioGuidance ? 'Audio cues' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {selectedBuilding.accessibility.notes && (
                <p className="mt-1.5 text-xs text-[#5A6B62]">
                  {selectedBuilding.accessibility.notes}
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSetDestination(selectedBuilding.id)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0B5D3B] rounded-lg hover:bg-[#08472D] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                Route Here
              </button>
              <button
                type="button"
                onClick={() => onSetOrigin(selectedBuilding.id)}
                className="px-3 py-2 text-xs font-medium text-[#102019] bg-[#EEF3F0] rounded-lg hover:bg-[#E1EAE4] transition-colors whitespace-nowrap cursor-pointer"
              >
                Start Here
              </button>
              {selectedBuilding.isGate && (
                <button
                  type="button"
                  onClick={() => onOpenGateCheckIn(selectedBuilding.id)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5D3B] border border-[#0B5D3B]/35 bg-[#F4F9F6] rounded-lg hover:bg-[#E7F2EC] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  Open QR Check-In for {selectedBuilding.code}
                </button>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Compact single-row map layers & zoom footer */}
      <div className="bg-white border-t border-[#D8E0DA] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Map layer toggles">
          <button
            type="button"
            aria-pressed={showRamps}
            onClick={() => setShowRamps((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showRamps
                ? 'bg-[#E9F3ED] text-[#0B5D3B]'
                : 'text-[#55665E] hover:bg-[#F1F4F2]'
            }`}
          >
            <Accessibility className="w-3.5 h-3.5" aria-hidden="true" />
            Ramps & Tactile
          </button>
          <button
            type="button"
            aria-pressed={showShuttles}
            onClick={() => setShowShuttles((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showShuttles
                ? 'bg-[#E8F2F8] text-[#0E5A8A]'
                : 'text-[#55665E] hover:bg-[#F1F4F2]'
            }`}
          >
            <Bus className="w-3.5 h-3.5" aria-hidden="true" />
            Shuttles (S)
          </button>
          <button
            type="button"
            aria-pressed={showGates}
            onClick={() => setShowGates((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showGates
                ? 'bg-[#EEF3F0] text-[#102019]'
                : 'text-[#55665E] hover:bg-[#F1F4F2]'
            }`}
          >
            <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Gates
          </button>
          <button
            type="button"
            aria-pressed={showAlerts}
            onClick={() => setShowAlerts((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAlerts
                ? 'bg-[#FDF4E4] text-[#8F5200]'
                : 'text-[#55665E] hover:bg-[#F1F4F2]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            Notices
          </button>
        </div>

        <div className="flex items-center gap-1 ml-auto" role="group" aria-label="Map zoom controls">
          <button
            type="button"
            aria-label="Zoom out map"
            onClick={() => stepZoom(-0.2)}
            disabled={zoom <= 1}
            className="p-1.5 rounded-md text-[#2C3E35] hover:bg-[#EEF3F0] disabled:opacity-40 cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono tabular-nums text-[11px] text-[#495B52] w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in map"
            onClick={() => stepZoom(0.2)}
            disabled={zoom >= 1.6}
            className="p-1.5 rounded-md text-[#2C3E35] hover:bg-[#EEF3F0] disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              aria-label="Reset map zoom"
              onClick={() => setZoom(1)}
              className="p-1.5 rounded-md text-[#2C3E35] hover:bg-[#EEF3F0] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
