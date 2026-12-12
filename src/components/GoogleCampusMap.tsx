import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  Footprints,
  LocateFixed,
  Navigation,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AppLanguage, Building, RoutingMode } from '../types/campus';
import { getLocalizedBuildingName, JOURNEY_COPY } from '../utils/i18n';
import {
  AIOU_SVG_CENTER,
  computeBearingDegrees,
  deriveBuildingGeoFromAnchor,
  estimateWalkMinutes,
  formatCardinalDirection,
  getAiouCampusBounds,
  haversineMeters,
  interpolateRoutePath,
  isQuotaErrorPayload,
  pickActiveStepIndex,
  type GeoPoint,
  type LiveRouteStep,
} from '../utils/liveNavigation';

interface GoogleCampusMapProps {
  buildings: Building[];
  fromBuilding: Building | null;
  toBuilding: Building | null;
  selectedBuilding: Building | null;
  routingMode: RoutingMode;
  language: AppLanguage;
  onSelectBuilding: (building: Building | null) => void;
  onSetOrigin: (buildingId: string) => void;
  onSetDestination: (buildingId: string) => void;
  onOpenGateCheckIn: (gateId: string) => void;
  onSwitchToSchematic: () => void;
}

const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function notifyQuotaExceededIfNeeded(err: unknown): void {
  if (isQuotaErrorPayload(err) && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

interface CampusGroundingBridgeProps {
  buildings: Building[];
  fromBuilding: Building | null;
  toBuilding: Building | null;
  campusAnchor: GeoPoint | null;
  onAnchorResolved: (anchor: GeoPoint, address: string) => void;
  onBuildingGeoResolved: (buildingId: string, point: GeoPoint) => void;
  onGroundingError: (msg: string | null) => void;
}

/**
 * Resolves AIOU Sector H-8 campus center and building locations at runtime via
 * Google Maps Places API (New) Place.searchByText without hardcoded coordinates.
 */
function CampusGroundingBridge({
  buildings,
  fromBuilding,
  toBuilding,
  campusAnchor,
  onAnchorResolved,
  onBuildingGeoResolved,
  onGroundingError,
}: CampusGroundingBridgeProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const onAnchorRef = useRef(onAnchorResolved);
  const onBuildingGeoRef = useRef(onBuildingGeoResolved);
  const onErrorRef = useRef(onGroundingError);
  onAnchorRef.current = onAnchorResolved;
  onBuildingGeoRef.current = onBuildingGeoResolved;
  onErrorRef.current = onGroundingError;

  const anchorFetchedRef = useRef(false);
  const resolvedBuildingsRef = useRef<Record<string, true>>({});
  const inFlightQueriesRef = useRef<Record<string, Promise<void> | undefined>>({});

  // 1. Resolve primary AIOU Sector H-8 campus center via Place.searchByText
  useEffect(() => {
    if (!placesLib || !map || anchorFetchedRef.current) return;
    let cancelled = false;
    const key = 'campus-root';

    const existingPromise = inFlightQueriesRef.current[key];
    const activePromise =
      existingPromise ??
      placesLib.Place.searchByText({
        textQuery: 'Allama Iqbal Open University Sector H-8 Islamabad Pakistan',
        fields: ['displayName', 'location', 'viewport', 'formattedAddress'],
        maxResultCount: 1,
      })
        .then(({ places }) => {
          const place = places?.[0];
          const loc = place?.location;
          if (!loc) return;
          const anchor = { lat: loc.lat(), lng: loc.lng() };
          anchorFetchedRef.current = true;
          map.setCenter(anchor);
          map.setZoom(17);
          map.setOptions({
            restriction: {
              latLngBounds: getAiouCampusBounds(anchor),
              strictBounds: true,
            },
            minZoom: 17,
            maxZoom: 20,
            tilt: 45,
            heading: -15,
          });
          onAnchorRef.current(anchor, place.formattedAddress ?? 'Sector H-8, Islamabad');
          onErrorRef.current(null);
        })
        .catch((err: unknown) => {
          anchorFetchedRef.current = true;
          notifyQuotaExceededIfNeeded(err);
          onErrorRef.current(
            'Unable to resolve AIOU Sector H-8 location from Google Places right now.',
          );
        })
        .finally(() => {
          delete inFlightQueriesRef.current[key];
        });

    if (!existingPromise) {
      inFlightQueriesRef.current[key] = activePromise;
    }

    return () => {
      cancelled = true;
      void cancelled;
    };
  }, [placesLib, map]);

  // 2. Resolve destination & origin building coordinates biased strictly inside AIOU H-8 campus
  const anchorLat = campusAnchor?.lat ?? null;
  const anchorLng = campusAnchor?.lng ?? null;
  const fromId = fromBuilding?.id ?? '';
  const fromName = fromBuilding?.name ?? '';
  const toId = toBuilding?.id ?? '';
  const toName = toBuilding?.name ?? '';

  useEffect(() => {
    if (!placesLib || anchorLat === null || anchorLng === null) return;
    const anchor: GeoPoint = { lat: anchorLat, lng: anchorLng };
    const targets: Array<{ id: string; name: string }> = [];
    if (fromId && fromName) targets.push({ id: fromId, name: fromName });
    if (toId && toName && toId !== fromId) targets.push({ id: toId, name: toName });

    for (const target of targets) {
      if (resolvedBuildingsRef.current[target.id]) continue;
      const buildingObj = buildings.find((b) => b.id === target.id);
      if (!buildingObj) continue;

      const reqKey = `place:${target.id}`;
      if (inFlightQueriesRef.current[reqKey]) continue;

      const fallbackPoint = deriveBuildingGeoFromAnchor(anchor, AIOU_SVG_CENTER, buildingObj, 0.42);
      const promise = placesLib.Place.searchByText({
        textQuery: `${target.name}, Allama Iqbal Open University Sector H-8, Islamabad`,
        fields: ['displayName', 'location'],
        locationBias: { lat: anchorLat, lng: anchorLng },
        maxResultCount: 1,
      })
        .then(({ places }) => {
          resolvedBuildingsRef.current[target.id] = true;
          const loc = places?.[0]?.location;
          if (loc) {
            const candidate = { lat: loc.lat(), lng: loc.lng() };
            // Accept Places match only when strictly inside AIOU H-8 perimeter (~320m radius)
            const distFromCampus = haversineMeters(anchor, candidate);
            onBuildingGeoRef.current(
              target.id,
              distFromCampus <= 320 ? candidate : fallbackPoint,
            );
          } else {
            onBuildingGeoRef.current(target.id, fallbackPoint);
          }
        })
        .catch((err: unknown) => {
          resolvedBuildingsRef.current[target.id] = true;
          notifyQuotaExceededIfNeeded(err);
          onBuildingGeoRef.current(target.id, fallbackPoint);
        })
        .finally(() => {
          delete inFlightQueriesRef.current[reqKey];
        });

      inFlightQueriesRef.current[reqKey] = promise;
    }
  }, [placesLib, anchorLat, anchorLng, fromId, fromName, toId, toName, buildings]);

  return null;
}

interface RouteOverlayControllerProps {
  origin: GeoPoint | null;
  destination: GeoPoint | null;
  travelMode: google.maps.TravelModeString;
  fitBoundsOnUpdate: boolean;
  onRouteComputed: (payload: {
    path: GeoPoint[];
    distanceMeters: number;
    durationMillis: number;
    steps: LiveRouteStep[];
  }) => void;
  onRouteError: (message: string | null) => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

/**
 * Computes and renders modern Routes API polylines via Route.computeRoutes()
 * with primitive effect dependencies, useRef polyline lifecycle, and strict loop prevention.
 */
function RouteOverlayController({
  origin,
  destination,
  travelMode,
  fitBoundsOnUpdate,
  onRouteComputed,
  onRouteError,
}: RouteOverlayControllerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const onComputedRef = useRef(onRouteComputed);
  const onErrorRef = useRef(onRouteError);
  const fitBoundsRef = useRef(fitBoundsOnUpdate);
  onComputedRef.current = onRouteComputed;
  onErrorRef.current = onRouteError;
  fitBoundsRef.current = fitBoundsOnUpdate;

  // Quantize to ~5m precision so micro-GPS jitter never hammers computeRoutes
  const originLat = origin ? Number(origin.lat.toFixed(4)) : null;
  const originLng = origin ? Number(origin.lng.toFixed(4)) : null;
  const destLat = destination ? Number(destination.lat.toFixed(4)) : null;
  const destLng = destination ? Number(destination.lng.toFixed(4)) : null;

  useEffect(() => {
    if (
      !routesLib ||
      !map ||
      originLat === null ||
      originLng === null ||
      destLat === null ||
      destLng === null
    ) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reuse = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reuse && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs'],
      };
      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((res) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const route = res?.routes?.[0];
        if (!route) {
          onErrorRef.current('No walkable Google Maps path returned between these points.');
          return;
        }

        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#0B5D3B',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (fitBoundsRef.current && route.viewport) {
          map.fitBounds(route.viewport);
        }

        const rawPath: GeoPoint[] = (route.path ?? []).map((pt) => ({
          lat: pt.lat,
          lng: pt.lng,
        }));
        const legSteps = route.legs?.[0]?.steps ?? [];
        const steps: LiveRouteStep[] = legSteps.map((s) => ({
          instruction: s.instructions || 'Continue along path',
          maneuver: s.maneuver || 'STRAIGHT',
          distanceMeters: s.distanceMeters ?? 0,
          endLocation: s.endLocation
            ? {
                lat: s.endLocation.lat,
                lng: s.endLocation.lng,
              }
            : undefined,
        }));

        onErrorRef.current(null);
        onComputedRef.current({
          path:
            rawPath.length >= 2
              ? rawPath
              : [
                  { lat: originLat, lng: originLng },
                  { lat: destLat, lng: destLng },
                ],
          distanceMeters:
            route.distanceMeters ??
            Math.round(
              haversineMeters(
                { lat: originLat, lng: originLng },
                { lat: destLat, lng: destLng },
              ),
            ),
          durationMillis: route.durationMillis ?? 0,
          steps,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        notifyQuotaExceededIfNeeded(err);
        onErrorRef.current('Unable to compute live Google route. Showing straight-line bearing.');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, travelMode]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function BuildingAdvancedMarker({
  building,
  position,
  isOrigin,
  isDestination,
  isSelected,
  onSelect,
}: {
  building: Building;
  position: GeoPoint;
  isOrigin: boolean;
  isDestination: boolean;
  isSelected: boolean;
  onSelect: (b: Building, marker: google.maps.marker.AdvancedMarkerElement | null) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinStyle = isDestination
    ? { background: '#B45309', borderColor: '#78350F', glyphColor: '#FFFFFF' }
    : isOrigin
      ? { background: '#0B5D3B', borderColor: '#063B25', glyphColor: '#FFFFFF' }
      : isSelected
        ? { background: '#0F1F18', borderColor: '#0B5D3B', glyphColor: '#FFFFFF' }
        : building.isGate
          ? { background: '#ECF5F0', borderColor: '#0B5D3B', glyphColor: '#0B5D3B' }
          : { background: '#FFFFFF', borderColor: '#4A5C53', glyphColor: '#0F1F18' };

  return (
    <AdvancedMarker
      ref={markerRef}
      position={position}
      title={`${building.name} (${building.code})`}
      zIndex={isDestination ? 50 : isOrigin ? 40 : isSelected ? 30 : 10}
      onClick={() => onSelect(building, marker)}
    >
      <Pin
        background={pinStyle.background}
        borderColor={pinStyle.borderColor}
        glyphColor={pinStyle.glyphColor}
        scale={isDestination || isOrigin ? 1.15 : 0.92}
      >
        <span className="font-mono text-[10px] font-bold">
          {isOrigin ? 'A' : isDestination ? 'B' : building.code}
        </span>
      </Pin>
    </AdvancedMarker>
  );
}

function InnerGoogleCampusMap({
  buildings,
  fromBuilding,
  toBuilding,
  selectedBuilding,
  routingMode,
  language,
  onSelectBuilding,
  onSetOrigin,
  onSetDestination,
  onOpenGateCheckIn,
  onSwitchToSchematic,
}: GoogleCampusMapProps) {
  const jt = JOURNEY_COPY[language];
  const isUr = language === 'ur';
  const map = useMap();
  const isApiLoaded = useApiIsLoaded();
  const loadingStatus = useApiLoadingStatus();

  const [campusAnchor, setCampusAnchor] = useState<GeoPoint | null>(null);
  const [campusAddress, setCampusAddress] = useState<string>('Sector H-8, Islamabad');
  const [resolvedGeoById, setResolvedGeoById] = useState<Record<string, GeoPoint>>({});
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Active InfoWindow marker reference
  const [infoMarker, setInfoMarker] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  // Live Journey State
  const [journeyActive, setJourneyActive] = useState(false);
  const [simPaused, setSimPaused] = useState(false);
  const [gpsMode, setGpsMode] = useState<'device' | 'simulated'>('device');
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'acquiring' | 'tracking' | 'error' | 'arrived'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [navNotice, setNavNotice] = useState<string | null>(null);
  const [liveUserPos, setLiveUserPos] = useState<GeoPoint | null>(null);
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null);
  const [computedRoute, setComputedRoute] = useState<{
    path: GeoPoint[];
    distanceMeters: number;
    durationMillis: number;
    steps: LiveRouteStep[];
  } | null>(null);
  const [voiceActive, setVoiceActive] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const simProgressRef = useRef<number>(0);
  const simPausedRef = useRef<boolean>(false);
  const lastSpokenStepRef = useRef<number>(-1);
  simPausedRef.current = simPaused;

  const handleAnchorResolved = useCallback((anchor: GeoPoint, address: string) => {
    setCampusAnchor(anchor);
    setCampusAddress(address);
  }, []);

  const handleBuildingGeoResolved = useCallback((buildingId: string, point: GeoPoint) => {
    setResolvedGeoById((prev) => ({ ...prev, [buildingId]: point }));
  }, []);

  const aiouBounds = useMemo(
    () => (campusAnchor ? getAiouCampusBounds(campusAnchor) : undefined),
    [campusAnchor],
  );

  // Derive consistent campus positions anchored tightly around AIOU center inside Sector H-8
  const buildingPositions = useMemo(() => {
    const out: Record<string, GeoPoint> = {};
    if (!campusAnchor) return out;

    for (const b of buildings) {
      out[b.id] =
        resolvedGeoById[b.id] ?? deriveBuildingGeoFromAnchor(campusAnchor, AIOU_SVG_CENTER, b, 0.42);
    }
    return out;
  }, [campusAnchor, buildings, resolvedGeoById]);

  const originPos = fromBuilding ? (buildingPositions[fromBuilding.id] ?? campusAnchor) : campusAnchor;
  const destPos = toBuilding ? (buildingPositions[toBuilding.id] ?? campusAnchor) : campusAnchor;

  const activeRouteOrigin = journeyActive && liveUserPos ? liveUserPos : originPos;

  const remainingMeters = useMemo(() => {
    if (!destPos) return 0;
    if (journeyActive && liveUserPos) {
      return Math.round(haversineMeters(liveUserPos, destPos));
    }
    return computedRoute?.distanceMeters ?? (originPos ? Math.round(haversineMeters(originPos, destPos)) : 0);
  }, [journeyActive, liveUserPos, destPos, computedRoute?.distanceMeters, originPos]);

  const liveBearing = useMemo(() => {
    const start = journeyActive && liveUserPos ? liveUserPos : originPos;
    if (!start || !destPos) return 0;
    return computeBearingDegrees(start, destPos);
  }, [journeyActive, liveUserPos, originPos, destPos]);

  const activeStepIdx = useMemo(() => {
    if (!computedRoute?.steps.length) return 0;
    const refPos = journeyActive && liveUserPos ? liveUserPos : originPos;
    if (!refPos) return 0;
    return pickActiveStepIndex(refPos, computedRoute.steps);
  }, [computedRoute?.steps, journeyActive, liveUserPos, originPos]);

  const currentStep = computedRoute?.steps[activeStepIdx] ?? null;

  const stopAllTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAllTracking();
    };
  }, [stopAllTracking]);

  // Clear same-origin notice if user updates endpoints
  useEffect(() => {
    setNavNotice(null);
  }, [fromBuilding?.id, toBuilding?.id]);

  // Voice announcement when step index advances during active journey
  useEffect(() => {
    if (!journeyActive || !voiceActive || !currentStep) return;
    if (lastSpokenStepRef.current === activeStepIdx) return;
    lastSpokenStepRef.current = activeStepIdx;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(currentStep.instruction);
      u.lang = language === 'ur' ? 'ur-PK' : 'en-US';
      u.rate = 0.96;
      window.speechSynthesis.speak(u);
    }
  }, [journeyActive, voiceActive, currentStep, activeStepIdx, language]);

  // Check arrival on live GPS tracking (guided walk handles its own end-of-path completion)
  useEffect(() => {
    if (!journeyActive || gpsMode !== 'device' || !liveUserPos || !destPos) return;
    const dist = haversineMeters(liveUserPos, destPos);
    if (dist <= 12 && gpsStatus === 'tracking') {
      setGpsStatus('arrived');
      if (voiceActive && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(
          `${jt.arrivedTitle}: ${getLocalizedBuildingName(toBuilding, language)}`,
        );
        u.lang = language === 'ur' ? 'ur-PK' : 'en-US';
        window.speechSynthesis.speak(u);
      }
    }
  }, [journeyActive, gpsMode, liveUserPos, destPos, gpsStatus, voiceActive, jt.arrivedTitle, toBuilding, language]);

  const startSimulatedWalk = useCallback(
    (reasonNotice?: string) => {
      if (!fromBuilding || !toBuilding || fromBuilding.id === toBuilding.id) {
        setNavNotice(jt.sameOriginWarning);
        return;
      }
      stopAllTracking();
      const fallbackPath: GeoPoint[] =
        computedRoute?.path && computedRoute.path.length >= 2
          ? computedRoute.path
          : originPos && destPos
            ? [originPos, destPos]
            : campusAnchor
              ? [campusAnchor]
              : [];

      if (fallbackPath.length === 0) return;

      setJourneyActive(true);
      setSimPaused(false);
      simPausedRef.current = false;
      setGpsMode('simulated');
      setGpsStatus('tracking');
      setGpsError(null);
      setNavNotice(reasonNotice ?? null);
      simProgressRef.current = 0;
      lastSpokenStepRef.current = -1;

      const first = fallbackPath[0];
      setLiveUserPos(first);
      setLiveAccuracy(4);
      if (map) {
        map.panTo(first);
        map.setZoom(18);
      }

      simTimerRef.current = window.setInterval(() => {
        if (simPausedRef.current) return;
        simProgressRef.current = Math.min(1, simProgressRef.current + 0.06);
        const nextPt = interpolateRoutePath(fallbackPath, simProgressRef.current);
        if (nextPt) {
          setLiveUserPos(nextPt);
          if (map) {
            map.panTo(nextPt);
          }
        }
        if (simProgressRef.current >= 1 && simTimerRef.current !== null) {
          window.clearInterval(simTimerRef.current);
          simTimerRef.current = null;
          setGpsStatus('arrived');
        }
      }, 1000);
    },
    [
      fromBuilding,
      toBuilding,
      jt.sameOriginWarning,
      stopAllTracking,
      computedRoute?.path,
      originPos,
      destPos,
      campusAnchor,
      map,
    ],
  );

  const handleStartJourney = () => {
    if (!fromBuilding || !toBuilding || fromBuilding.id === toBuilding.id) {
      setNavNotice(jt.sameOriginWarning);
      return;
    }

    stopAllTracking();
    setNavNotice(null);
    setSimPaused(false);
    setJourneyActive(true);
    setGpsMode('device');
    setGpsStatus('acquiring');
    setGpsError(null);
    lastSpokenStepRef.current = -1;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      startSimulatedWalk('Device GPS is unavailable here — running AIOU Guided Walk along your route.');
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };

        if (campusAnchor && haversineMeters(pt, campusAnchor) > 1200) {
          // Outside AIOU H-8 -> seamlessly switch to campus walk guidance instead of failing
          startSimulatedWalk('Live GPS is outside AIOU Sector H-8 — running AIOU Guided Walk inside campus.');
          return;
        }

        setLiveUserPos(pt);
        setLiveAccuracy(Math.round(pos.coords.accuracy));
        setGpsStatus('tracking');
        setGpsError(null);
        setNavNotice(null);
        if (map) {
          map.panTo(pt);
          if ((map.getZoom() ?? 17) < 18) map.setZoom(18);
        }
      },
      () => {
        startSimulatedWalk('Location permission unavailable — running AIOU Guided Walk along your route.');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 3500,
      },
    );
  };

  const handleStopJourney = () => {
    stopAllTracking();
    setJourneyActive(false);
    setSimPaused(false);
    setGpsStatus('idle');
    setGpsError(null);
    setNavNotice(null);
    setLiveUserPos(null);
    setLiveAccuracy(null);
  };

  const etaMinutes = estimateWalkMinutes(remainingMeters, routingMode);
  const cardinal = formatCardinalDirection(liveBearing);

  return (
    <div
      data-testid="google-campus-map-shell"
      className="surface-panel bg-white border border-[#D8E0DA] rounded-xl overflow-hidden flex flex-col"
    >
      {/* Top Map Toolbar + Prominent Start Navigation Action */}
      <div
        dir={isUr ? 'rtl' : 'ltr'}
        className="px-3.5 py-2.5 border-b border-[#E4EAE6] bg-[#F8FAF8] flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#E9EEEB]" role="group" aria-label="Map view mode">
            <button
              type="button"
              data-testid="switch-to-schematic"
              onClick={onSwitchToSchematic}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-[#44564D] hover:text-[#0F1F18] whitespace-nowrap cursor-pointer"
            >
              {jt.viewSchematic}
            </button>
            <span className="px-2.5 py-1.5 text-xs font-semibold rounded-md bg-white text-[#0F1F18] shadow-xs whitespace-nowrap">
              {jt.viewGoogleMap}
            </span>
          </div>

          <span className="hidden sm:inline text-[11px] text-[#56685F] truncate max-w-[230px]">
            {campusAddress}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!journeyActive ? (
            <button
              type="button"
              data-testid="start-journey-btn"
              disabled={!campusAnchor || !destPos}
              onClick={handleStartJourney}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {jt.startJourney}
            </button>
          ) : (
            <>
              {gpsMode === 'simulated' && gpsStatus === 'tracking' && (
                <button
                  type="button"
                  onClick={() => setSimPaused((p) => !p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CFD8D2] rounded-lg text-[#0F1F18] hover:bg-[#EEF3F0] whitespace-nowrap cursor-pointer"
                >
                  {simPaused ? <Play className="w-3.5 h-3.5 text-[#0B5D3B]" /> : <Pause className="w-3.5 h-3.5 text-[#0B5D3B]" />}
                  <span>{simPaused ? jt.resumeNavigation : jt.pauseNavigation}</span>
                </button>
              )}
              {gpsStatus === 'arrived' && (
                <button
                  type="button"
                  onClick={() => startSimulatedWalk()}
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
              {liveUserPos && (
                <button
                  type="button"
                  onClick={() => {
                    if (map && liveUserPos) {
                      map.panTo(liveUserPos);
                      map.setZoom(18);
                    }
                  }}
                  aria-label={jt.recenter}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#CFD8D2] rounded-lg text-[#0F1F18] hover:bg-[#EEF3F0] whitespace-nowrap cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-[#0B5D3B]" aria-hidden="true" />
                  <span className="hidden sm:inline">{jt.recenter}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="stop-journey-btn"
                onClick={handleStopJourney}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#8A1C14] hover:bg-[#6E140E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3 h-3" aria-hidden="true" />
                {jt.stopJourney}
              </button>
            </>
          )}
        </div>
      </div>

      {navNotice && (
        <div
          dir={isUr ? 'rtl' : 'ltr'}
          className="px-4 py-2 bg-[#FDF6E9] border-b border-[#E7CE9C] text-xs text-[#6E4404] flex items-center justify-between gap-2"
        >
          <span>{navNotice}</span>
          <button
            type="button"
            onClick={() => setNavNotice(null)}
            className="font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Journey Telemetry & Turn-by-Turn Banner */}
      {journeyActive && (
        <div
          data-testid="live-journey-hud"
          dir={isUr ? 'rtl' : 'ltr'}
          className={`px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            gpsStatus === 'arrived'
              ? 'bg-[#ECF5F0] border-[#0B5D3B]/30 text-[#08472D]'
              : gpsStatus === 'error'
                ? 'bg-[#FDF6E9] border-[#E7CE9C] text-[#6E4404]'
                : 'bg-[#0F1F18] border-[#1E3329] text-white'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wide opacity-90">
              <span className="inline-flex items-center gap-1">
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                {gpsMode === 'simulated' ? jt.usingSimulatedGps : jt.usingLiveGps}
              </span>
              {liveAccuracy !== null && (
                <span>· ±{liveAccuracy} m</span>
              )}
              {toBuilding && (
                <span>· → {getLocalizedBuildingName(toBuilding, language)}</span>
              )}
            </div>

            {gpsStatus === 'acquiring' && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium">{jt.acquiringGps}</p>
                <button
                  type="button"
                  data-testid="simulate-gate1-btn"
                  onClick={() => startSimulatedWalk()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-[#0B5D3B] text-white rounded-md hover:bg-[#08472D] whitespace-nowrap cursor-pointer"
                >
                  <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
                  {jt.simulateGate1}
                </button>
              </div>
            )}

            {gpsStatus === 'error' && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs sm:text-sm font-medium">{gpsError}</p>
                <button
                  type="button"
                  data-testid="simulate-gate1-btn"
                  onClick={() => startSimulatedWalk()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B5D3B] text-white rounded-md hover:bg-[#08472D] whitespace-nowrap cursor-pointer"
                >
                  <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
                  {jt.simulateGate1}
                </button>
              </div>
            )}

            {gpsStatus === 'arrived' && (
              <p className="font-display text-sm sm:text-base font-bold">
                {jt.arrivedTitle}: {getLocalizedBuildingName(toBuilding, language)}
              </p>
            )}

            {gpsStatus === 'tracking' && (
              <p className="text-sm font-semibold leading-snug">
                {currentStep
                  ? currentStep.instruction
                  : `Head ${cardinal} (${Math.round(liveBearing)}°) toward ${getLocalizedBuildingName(toBuilding, language)}`}
              </p>
            )}
          </div>

          {gpsStatus !== 'error' && (
            <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums" dir="ltr">
              <div>
                <p className="text-[10px] uppercase opacity-75">{jt.remaining}</p>
                <p data-testid="live-remaining-meters" className="text-sm font-semibold">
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
                  {cardinal} {Math.round(liveBearing)}°
                </p>
              </div>
              {gpsMode !== 'simulated' && (
                <button
                  type="button"
                  data-testid="simulate-gate1-btn"
                  onClick={() => startSimulatedWalk()}
                  className="px-2.5 py-1 text-[11px] font-sans font-medium bg-white/15 hover:bg-white/25 rounded border border-white/25 whitespace-nowrap cursor-pointer"
                >
                  {jt.simulateGate1}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {(groundingError || routeError) && (
        <div className="px-4 py-2 bg-[#FDF6E9] border-b border-[#E7CE9C] text-xs text-[#6E4404] flex items-center justify-between gap-2">
          <span>{groundingError ?? routeError}</span>
          <button
            type="button"
            onClick={onSwitchToSchematic}
            className="font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            {jt.viewSchematic}
          </button>
        </div>
      )}

      {/* Explicit-height Google Maps Container (strictly locked to AIOU Sector H-8 bounds) */}
      <div className="relative h-[480px] sm:h-[540px] lg:h-[600px] w-full bg-[#EAEFEA]">
        {(!isApiLoaded || !campusAnchor) &&
          loadingStatus !== APILoadingStatus.FAILED &&
          loadingStatus !== APILoadingStatus.AUTH_FAILURE && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#F6F8F6]/90 text-sm text-[#4D6056] gap-2 pointer-events-none">
              <Navigation className="w-5 h-5 text-[#0B5D3B]" aria-hidden="true" />
              <span>Resolving AIOU Sector H-8 campus boundary…</span>
            </div>
          )}

        {(loadingStatus === APILoadingStatus.FAILED ||
          loadingStatus === APILoadingStatus.AUTH_FAILURE) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#F6F8F6] p-6 text-center space-y-3">
            <p className="font-display text-base font-semibold text-[#0F1F18]">
              Live Google Maps failed to initialize
            </p>
            <p className="text-xs text-[#4D6056] max-w-md">
              Switch to the 2D AIOU Campus Plan for uninterrupted step-free turn-by-turn navigation.
            </p>
            <button
              type="button"
              onClick={onSwitchToSchematic}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B5D3B] rounded-lg hover:bg-[#08472D] cursor-pointer"
            >
              Open 2D Campus Plan
            </button>
          </div>
        )}

        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 0, lng: 0 }}
          defaultZoom={2}
          defaultTilt={45}
          defaultHeading={-15}
          minZoom={campusAnchor ? 17 : 2}
          maxZoom={20}
          restriction={aiouBounds ? { latLngBounds: aiouBounds, strictBounds: true } : undefined}
          clickableIcons={false}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={true}
          fullscreenControl={true}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          className="w-full h-full"
        >
          <CampusGroundingBridge
            buildings={buildings}
            fromBuilding={fromBuilding}
            toBuilding={toBuilding}
            campusAnchor={campusAnchor}
            onAnchorResolved={handleAnchorResolved}
            onBuildingGeoResolved={handleBuildingGeoResolved}
            onGroundingError={setGroundingError}
          />

          <RouteOverlayController
            origin={activeRouteOrigin}
            destination={destPos}
            travelMode="WALKING"
            fitBoundsOnUpdate={!journeyActive}
            onRouteComputed={setComputedRoute}
            onRouteError={setRouteError}
          />

          {/* Campus Building & Gate Markers */}
          {buildings.map((building) => {
            const pos = buildingPositions[building.id];
            if (!pos) return null;
            return (
              <BuildingAdvancedMarker
                key={building.id}
                building={building}
                position={pos}
                isOrigin={fromBuilding?.id === building.id}
                isDestination={toBuilding?.id === building.id}
                isSelected={selectedBuilding?.id === building.id}
                onSelect={(b, marker) => {
                  onSelectBuilding(b);
                  setInfoMarker(marker);
                }}
              />
            );
          })}

          {/* Live User GPS Marker */}
          {journeyActive && liveUserPos && (
            <AdvancedMarker
              position={liveUserPos}
              title="Your live location"
              zIndex={100}
            >
              <div
                aria-label="Your live GPS position"
                className="w-8 h-8 rounded-full bg-[#0B5D3B] border-[3px] border-white shadow-md flex items-center justify-center text-white"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" aria-hidden="true">
                  <g transform={`rotate(${Math.round(liveBearing)} 12 12)`}>
                    <polygon points="12,3 18.5,19 12,15.5 5.5,19" fill="currentColor" />
                  </g>
                </svg>
              </div>
            </AdvancedMarker>
          )}

          {/* Anchored InfoWindow for Selected Campus Block */}
          {selectedBuilding && infoMarker && (
            <InfoWindow
              anchor={infoMarker}
              maxWidth={270}
              onCloseClick={() => {
                setInfoMarker(null);
                onSelectBuilding(null);
              }}
            >
              <div className="p-1 space-y-2 text-[#102019]">
                <div>
                  <p className="font-mono text-[10px] font-semibold text-[#0B5D3B]">
                    {selectedBuilding.code}
                  </p>
                  <p className="font-display text-sm font-bold leading-snug">
                    {selectedBuilding.name}
                  </p>
                  <p className="text-[11px] text-[#4D6056] mt-0.5">
                    {selectedBuilding.accessibility.wheelchairRamp ? 'Step-free ramp' : 'Standard entry'}
                    {selectedBuilding.accessibility.elevator ? ' · Elevator' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onSetOrigin(selectedBuilding.id)}
                    className="px-2 py-1 text-[11px] font-medium bg-[#EEF3F0] hover:bg-[#DCE7E0] text-[#0F1F18] rounded cursor-pointer"
                  >
                    Set Origin (A)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDestination(selectedBuilding.id)}
                    className="px-2 py-1 text-[11px] font-medium bg-[#0B5D3B] hover:bg-[#08472D] text-white rounded cursor-pointer"
                  >
                    Route Here (B)
                  </button>
                  {selectedBuilding.isGate && (
                    <button
                      type="button"
                      onClick={() => onOpenGateCheckIn(selectedBuilding.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-[#0B5D3B] text-[#0B5D3B] rounded cursor-pointer"
                    >
                      <QrCode className="w-3 h-3" />
                      Gate QR
                    </button>
                  )}
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
}

export function GoogleCampusMap(props: GoogleCampusMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (!apiKey) {
    return (
      <div className="surface-panel bg-white border border-[#D8E0DA] rounded-xl h-[480px] flex flex-col items-center justify-center p-6 text-center space-y-3">
        <p className="font-display text-lg font-bold text-[#0F1F18]">
          Google Maps key not configured
        </p>
        <p className="text-sm text-[#4D6056] max-w-md">
          Switch to the 2D AIOU Campus Plan for offline step-free turn-by-turn navigation inside AIOU Sector H-8.
        </p>
        <button
          type="button"
          onClick={props.onSwitchToSchematic}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#0B5D3B] rounded-lg hover:bg-[#08472D] cursor-pointer"
        >
          Open 2D Campus Plan
        </button>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      libraries={['places', 'routes', 'marker']}
      language={props.language}
      region="PK"
    >
      <InnerGoogleCampusMap {...props} />
    </APIProvider>
  );
}
