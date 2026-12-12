import {
  DEFAULT_INSTITUTION_ID,
  SEED_BUILDINGS,
  SEED_ESCORT_REQUESTS,
  SEED_GATE_ENTRIES,
  SEED_INSTITUTIONS,
  SEED_NAV_EDGES,
  SEED_NAV_NODES,
  SEED_REPORTS,
  SEED_TRANSPORT,
  SEED_WATCHLIST_RULES,
} from '../data/aiouSeed';
import type {
  AccessibilityReport,
  AdminUser,
  AssistantResponsePayload,
  AuthStatusPayload,
  Building,
  BuildingCategory,
  DashboardOverviewPayload,
  EscortAssistanceType,
  EscortRequest,
  GateEntryPublic,
  GatePassReceipt,
  Institution,
  NavEdge,
  NavNode,
  PublicCampusPayload,
  ReportCategory,
  ReportSeverity,
  StaffAccountPublic,
  StaffRole,
  TransportRoute,
  WatchlistMatchType,
  WatchlistRulePublic,
  WatchlistSeverity,
} from '../types/campus';
import {
  escapeCsvCell,
  filterByInstitution,
  formatCnic,
  formatPakPhone,
  formatPassport,
  formatVehiclePlate,
  getDocumentLast4,
  isValidInstitutionSlug,
  isVisitorOverdue,
  maskDocumentNumber,
  maskWatchlistPattern,
  normalizeWatchlistKey,
  validateEscortRequestInput,
  validateGateEntryInput,
} from './validation';

const STORAGE_KEY = 'accessmate_static_store_v1';

interface StaticStoredGateEntry {
  id: string;
  institution_id: string;
  passCode: string;
  receiptToken: string;
  gateId: string;
  gateName: string;
  visitorName: string;
  documentType: 'cnic' | 'passport';
  documentNumber: string;
  phone: string;
  purpose: string;
  purposeNotes: string;
  destinationBuildingId: string;
  destinationName: string;
  hostName: string;
  arrivalMode: 'pedestrian' | 'vehicle';
  vehicleType: string;
  vehiclePlate: string;
  vehicleColor: string;
  idPhotoDataUrl: string | null;
  status: 'checked_in' | 'checked_out';
  entryTime: string;
  exitTime: string | null;
  checkedOutBy: string | null;
  lastRevealedAt: string | null;
}

interface StaticStaffRecord extends StaffAccountPublic {
  password: string;
}

interface StaticWatchlistRule {
  id: string;
  institution_id: string;
  matchType: WatchlistMatchType;
  normalizedKey: string;
  patternDisplay: string;
  severity: WatchlistSeverity;
  reason: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

interface StaticStoreSchema {
  nextPassSeq: number;
  nextEscortSeq: number;
  adminStaff: StaticStaffRecord[];
  sessions: Record<string, AdminUser>;
  institutions: Institution[];
  buildings: Building[];
  navNodes: NavNode[];
  navEdges: NavEdge[];
  transport: TransportRoute[];
  reports: AccessibilityReport[];
  gateEntries: StaticStoredGateEntry[];
  escortRequests: EscortRequest[];
  watchlistRules: StaticWatchlistRule[];
}

function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildSeedStore(): StaticStoreSchema {
  const now = Date.now();
  return {
    nextPassSeq: 1046,
    nextEscortSeq: 302,
    adminStaff: [],
    sessions: {},
    institutions: structuredClone(SEED_INSTITUTIONS),
    buildings: structuredClone(SEED_BUILDINGS),
    navNodes: structuredClone(SEED_NAV_NODES),
    navEdges: structuredClone(SEED_NAV_EDGES),
    transport: structuredClone(SEED_TRANSPORT),
    reports: structuredClone(SEED_REPORTS),
    gateEntries: SEED_GATE_ENTRIES.map((seed) => ({
      id: seed.id,
      institution_id: seed.institution_id,
      passCode: seed.passCode,
      receiptToken: randomHex(16),
      gateId: seed.gateId,
      gateName: seed.gateName,
      visitorName: seed.visitorName,
      documentType: seed.documentType,
      documentNumber: seed.documentNumber,
      phone: seed.phone,
      purpose: seed.purpose,
      purposeNotes: seed.purposeNotes,
      destinationBuildingId: seed.destinationBuildingId,
      destinationName: seed.destinationName,
      hostName: seed.hostName,
      arrivalMode: seed.arrivalMode,
      vehicleType: seed.vehicleType,
      vehiclePlate: seed.vehiclePlate,
      vehicleColor: seed.vehicleColor,
      idPhotoDataUrl: null,
      status: seed.status,
      entryTime: new Date(now - seed.minutesAgoIn * 60_000).toISOString(),
      exitTime: seed.minutesAgoOut !== null ? new Date(now - seed.minutesAgoOut * 60_000).toISOString() : null,
      checkedOutBy: seed.checkedOutBy,
      lastRevealedAt: null,
    })),
    escortRequests: SEED_ESCORT_REQUESTS.map((seed) => {
      const created = new Date(now - seed.minutesAgoCreated * 60_000).toISOString();
      return {
        id: seed.id,
        institution_id: seed.institution_id,
        ticketCode: seed.ticketCode,
        requesterName: seed.requesterName,
        phone: seed.phone,
        pickupBuildingId: seed.pickupBuildingId,
        pickupLabel: seed.pickupLabel,
        destinationBuildingId: seed.destinationBuildingId,
        destinationName: seed.destinationName,
        assistanceType: seed.assistanceType,
        notes: seed.notes,
        status: seed.status,
        assignedUnit: seed.assignedUnit,
        staffNote: seed.staffNote,
        createdAt: created,
        updatedAt: created,
      };
    }),
    watchlistRules: SEED_WATCHLIST_RULES.map((seed) => ({
      id: seed.id,
      institution_id: seed.institution_id,
      matchType: seed.matchType,
      normalizedKey: normalizeWatchlistKey(seed.matchType, seed.rawPattern),
      patternDisplay: seed.patternDisplay,
      severity: seed.severity,
      reason: seed.reason,
      active: seed.active,
      createdBy: seed.createdBy,
      createdAt: new Date(now - seed.minutesAgoCreated * 60_000).toISOString(),
    })),
  };
}

let memoryStore: StaticStoreSchema | null = null;

function readStore(): StaticStoreSchema {
  if (memoryStore) return memoryStore;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StaticStoreSchema>;
        if (parsed && Array.isArray(parsed.institutions) && Array.isArray(parsed.buildings)) {
          const base = buildSeedStore();
          memoryStore = { ...base, ...parsed };
          return memoryStore;
        }
      }
    } catch {
      // Ignore storage read failure and initialize fresh seed store
    }
  }
  memoryStore = buildSeedStore();
  writeStore(memoryStore);
  return memoryStore;
}

function writeStore(store: StaticStoreSchema): void {
  memoryStore = store;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore quota errors while keeping in-memory state active
    }
  }
}

function makeError(message: string, status: number, fieldErrors?: Record<string, string>): Error & {
  status: number;
  fieldErrors?: Record<string, string>;
} {
  const err = new Error(message) as Error & {
    status: number;
    fieldErrors?: Record<string, string>;
  };
  err.status = status;
  err.fieldErrors = fieldErrors;
  return err;
}

function requireStaff(store: StaticStoreSchema, token: string | null | undefined, adminOnly = false): AdminUser {
  if (!token || !store.sessions[token]) {
    throw makeError('Staff sign-in is required to access this resource.', 401);
  }
  const user = store.sessions[token];
  if (adminOnly && user.role !== 'Campus Administrator') {
    throw makeError('Administrator privileges are required for this action.', 403);
  }
  return user;
}

function toPublicEntry(
  store: StaticStoreSchema,
  entry: StaticStoredGateEntry,
  includeSecurityTelemetry = false,
): GateEntryPublic {
  const base: GateEntryPublic = {
    id: entry.id,
    institution_id: entry.institution_id,
    passCode: entry.passCode,
    gateId: entry.gateId,
    gateName: entry.gateName,
    visitorName: entry.visitorName,
    documentType: entry.documentType,
    documentMasked: maskDocumentNumber(entry.documentType, entry.documentNumber),
    documentLast4: getDocumentLast4(entry.documentNumber),
    phone: entry.phone,
    purpose: entry.purpose,
    purposeNotes: entry.purposeNotes,
    destinationBuildingId: entry.destinationBuildingId,
    destinationName: entry.destinationName,
    hostName: entry.hostName,
    arrivalMode: entry.arrivalMode,
    vehicleType: entry.vehicleType,
    vehiclePlate: entry.vehiclePlate,
    vehicleColor: entry.vehicleColor,
    hasIdPhoto: Boolean(entry.idPhotoDataUrl),
    status: entry.status,
    entryTime: entry.entryTime,
    exitTime: entry.exitTime,
    checkedOutBy: entry.checkedOutBy,
    lastRevealedAt: entry.lastRevealedAt,
  };

  if (!includeSecurityTelemetry) return base;

  const activeRules = store.watchlistRules.filter(
    (r) => r.institution_id === entry.institution_id && r.active,
  );
  const docKey = normalizeWatchlistKey('document', entry.documentNumber);
  const plateKey = entry.vehiclePlate ? normalizeWatchlistKey('plate', entry.vehiclePlate) : '';
  const docMatch = activeRules.find((r) => r.matchType === 'document' && r.normalizedKey === docKey);
  const plateMatch = plateKey
    ? activeRules.find((r) => r.matchType === 'plate' && r.normalizedKey === plateKey)
    : undefined;
  const matched = docMatch ?? plateMatch;

  const repeatVisitCount = store.gateEntries.filter(
    (other) =>
      other.institution_id === entry.institution_id &&
      normalizeWatchlistKey('document', other.documentNumber) === docKey,
  ).length;

  return {
    ...base,
    watchlistMatch: matched
      ? { matchedOn: matched.matchType, severity: matched.severity, reason: matched.reason }
      : null,
    isOverdue: isVisitorOverdue(entry.status, entry.entryTime),
    repeatVisitCount,
  };
}

export async function staticFetchPublicCampus(institutionId: string): Promise<PublicCampusPayload> {
  const store = readStore();
  const institution =
    store.institutions.find((i) => i.id === institutionId && i.status === 'active_pilot') ??
    store.institutions.find((i) => i.id === DEFAULT_INSTITUTION_ID);
  if (!institution) {
    throw makeError('Active campus data is unavailable.', 404);
  }
  const reports = filterByInstitution(store.reports, institution.id).filter(
    (r) => r.status !== 'dismissed',
  );
  const blockedEdgeIds = reports
    .filter((r) => (r.status === 'open' || r.status === 'in_progress') && r.blocksStepFree && r.edgeId)
    .map((r) => r.edgeId as string);

  return {
    institution,
    buildings: filterByInstitution(store.buildings, institution.id),
    nodes: filterByInstitution(store.navNodes, institution.id),
    edges: filterByInstitution(store.navEdges, institution.id),
    transport: filterByInstitution(store.transport, institution.id),
    reports,
    blockedEdgeIds,
  };
}

export async function staticSubmitAccessibilityReport(payload: {
  institution_id: string;
  buildingId: string | null;
  edgeId: string | null;
  locationLabel: string;
  category: string;
  severity: ReportSeverity;
  blocksStepFree: boolean;
  description: string;
  reporterRole: 'Student' | 'Visitor' | 'Faculty' | 'Staff';
}): Promise<{ report: AccessibilityReport }> {
  const store = readStore();
  const now = new Date().toISOString();
  const report: AccessibilityReport = {
    id: `rep-${randomHex(4)}`,
    institution_id: payload.institution_id || DEFAULT_INSTITUTION_ID,
    buildingId: payload.buildingId,
    edgeId: payload.edgeId,
    locationLabel: payload.locationLabel.trim(),
    category: payload.category as ReportCategory,
    severity: payload.severity,
    blocksStepFree: payload.blocksStepFree,
    description: payload.description.trim(),
    reporterRole: payload.reporterRole,
    status: 'open',
    adminNote: '',
    createdAt: now,
    updatedAt: now,
  };
  store.reports.unshift(report);
  writeStore(store);
  return { report };
}

export async function staticSubmitGateEntry(payload: {
  institution_id: string;
  gateId: string;
  visitorName: string;
  documentType: 'cnic' | 'passport';
  documentNumber: string;
  phone: string;
  purpose: string;
  purposeNotes: string;
  destinationBuildingId: string;
  hostName: string;
  arrivalMode: 'pedestrian' | 'vehicle';
  vehicleType: string;
  vehiclePlate: string;
  vehicleColor: string;
  idPhotoDataUrl: string;
}): Promise<GatePassReceipt> {
  const store = readStore();
  const validPhoto = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=\s]+$/.test(
    payload.idPhotoDataUrl.trim(),
  );
  const errors = validateGateEntryInput({
    ...payload,
    hasIdPhoto: validPhoto,
  });
  if (!validPhoto) {
    errors.hasIdPhoto = 'Upload a valid JPG, PNG, or WebP ID card photo.';
  }
  if (Object.keys(errors).length > 0) {
    throw makeError('Please fix the highlighted visitor details.', 400, errors);
  }

  const institution =
    store.institutions.find((i) => i.id === payload.institution_id) ?? store.institutions[0];
  const gate = store.buildings.find((b) => b.id === payload.gateId && b.isGate);
  const dest = store.buildings.find((b) => b.id === payload.destinationBuildingId);
  if (!gate || !dest) {
    throw makeError('Invalid gate or destination selected.', 400);
  }

  const seq = store.nextPassSeq++;
  const entry: StaticStoredGateEntry = {
    id: `gate-entry-${randomHex(4)}`,
    institution_id: institution.id,
    passCode: `CAMPUS-G${gate.gateNumber ?? 1}-${seq}`,
    receiptToken: randomHex(18),
    gateId: gate.id,
    gateName: gate.name,
    visitorName: payload.visitorName.trim(),
    documentType: payload.documentType,
    documentNumber:
      payload.documentType === 'cnic'
        ? formatCnic(payload.documentNumber)
        : formatPassport(payload.documentNumber),
    phone: formatPakPhone(payload.phone),
    purpose: payload.purpose.trim(),
    purposeNotes: payload.purposeNotes.trim(),
    destinationBuildingId: dest.id,
    destinationName: dest.name,
    hostName: payload.hostName.trim(),
    arrivalMode: payload.arrivalMode,
    vehicleType: payload.arrivalMode === 'vehicle' ? payload.vehicleType.trim() : '',
    vehiclePlate:
      payload.arrivalMode === 'vehicle'
        ? formatVehiclePlate(payload.vehiclePlate).replace(/^-|-$/g, '')
        : '',
    vehicleColor: payload.arrivalMode === 'vehicle' ? payload.vehicleColor.trim() : '',
    idPhotoDataUrl: payload.idPhotoDataUrl,
    status: 'checked_in',
    entryTime: new Date().toISOString(),
    exitTime: null,
    checkedOutBy: null,
    lastRevealedAt: null,
  };

  store.gateEntries.unshift(entry);
  writeStore(store);

  return {
    entry: toPublicEntry(store, entry, false),
    receiptToken: entry.receiptToken,
    institutionName: institution.name,
    institutionLocation: `${institution.location}, ${institution.city}`,
  };
}

export async function staticFetchGatePassByReceipt(
  passCode: string,
  receiptToken: string,
): Promise<Omit<GatePassReceipt, 'receiptToken'>> {
  const store = readStore();
  const normalized = passCode.trim().toUpperCase();
  const entry = store.gateEntries.find(
    (e) => e.passCode.toUpperCase() === normalized && e.receiptToken === receiptToken.trim(),
  );
  if (!entry) {
    throw makeError('Gate pass not found or receipt token is invalid.', 404);
  }
  const inst = store.institutions.find((i) => i.id === entry.institution_id) ?? store.institutions[0];
  return {
    entry: toPublicEntry(store, entry, false),
    institutionName: inst.name,
    institutionLocation: `${inst.location}, ${inst.city}`,
  };
}

export async function staticCheckoutGatePassByReceipt(
  passCode: string,
  receiptToken: string,
  checkedOutBy = 'Visitor QR Checkout',
): Promise<Omit<GatePassReceipt, 'receiptToken'> & { alreadyCheckedOut?: boolean }> {
  const store = readStore();
  const normalized = passCode.trim().toUpperCase();
  const entry = store.gateEntries.find(
    (e) => e.passCode.toUpperCase() === normalized && e.receiptToken === receiptToken.trim(),
  );
  if (!entry) {
    throw makeError('Gate pass not found or receipt token is invalid.', 404);
  }
  const inst = store.institutions.find((i) => i.id === entry.institution_id) ?? store.institutions[0];
  if (entry.status === 'checked_out') {
    return {
      entry: toPublicEntry(store, entry, false),
      institutionName: inst.name,
      institutionLocation: `${inst.location}, ${inst.city}`,
      alreadyCheckedOut: true,
    };
  }
  entry.status = 'checked_out';
  entry.exitTime = new Date().toISOString();
  entry.checkedOutBy = checkedOutBy.trim() || 'Visitor QR Checkout';
  writeStore(store);
  return {
    entry: toPublicEntry(store, entry, false),
    institutionName: inst.name,
    institutionLocation: `${inst.location}, ${inst.city}`,
    alreadyCheckedOut: false,
  };
}

export async function staticQueryCampusAssistant(
  institutionId: string,
  question: string,
): Promise<AssistantResponsePayload> {
  const campus = await staticFetchPublicCampus(institutionId);
  const q = question.toLowerCase();

  let suggestedMode: AssistantResponsePayload['suggestedMode'] = null;
  if (q.includes('wheelchair') || q.includes('ramp') || q.includes('step-free') || q.includes('step free')) {
    suggestedMode = 'wheelchair';
  } else if (q.includes('braille') || q.includes('blind') || q.includes('visual') || q.includes('tactile')) {
    suggestedMode = 'visual';
  } else if (q.includes('shade') || q.includes('sun') || q.includes('heat')) {
    suggestedMode = 'shaded';
  }

  let suggestedOriginId: string | null = null;
  for (const gate of campus.buildings.filter((b) => b.isGate)) {
    if (q.includes(`gate ${gate.gateNumber}`)) {
      suggestedOriginId = gate.id;
    }
  }

  const scored = campus.buildings
    .map((b) => {
      const haystack = `${b.name} ${b.code} ${b.description} ${b.departments.join(' ')} ${b.services.join(' ')} ${b.accessibility.notes}`.toLowerCase();
      let score = 0;
      for (const word of q.split(/\s+/).filter((w) => w.length > 2)) {
        if (haystack.includes(word)) score += 2;
      }
      if (q.includes('braille') && b.accessibility.brailleSignage) score += 5;
      if ((q.includes('degree') || q.includes('verification') || q.includes('admission')) && b.id === 'aiou-facilitation') score += 6;
      if (q.includes('exam') && b.id === 'aiou-ict-exam') score += 5;
      if (q.includes('library') && b.id === 'aiou-central-library') score += 5;
      if (q.includes('medical') && b.id === 'aiou-medical') score += 5;
      return { building: b, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => item.building);

  if (q.includes('shuttle') || q.includes('bus') || q.includes('transport') || q.includes('metro')) {
    const rampShuttles = campus.transport.filter((t) => t.wheelchairLift);
    const shuttleText = rampShuttles
      .map((t) => `${t.code} (${t.name}, boards at ${t.boardingLabel}, ${t.frequency})`)
      .join('; ');
    return {
      answer: `Wheelchair-accessible campus transport options: ${shuttleText}. Check the Transport tab for live route statuses and all city stops.`,
      recommendedBuildingIds: rampShuttles.map((t) => t.boardingBuildingId).slice(0, 2),
      suggestedMode: suggestedMode ?? 'wheelchair',
      suggestedOriginId,
    };
  }

  if (scored.length > 0) {
    const top = scored[0];
    const features = [
      top.accessibility.wheelchairRamp ? `Step-free ramp (${top.accessibility.rampGrade})` : null,
      top.accessibility.elevator ? 'Elevator available' : null,
      top.accessibility.brailleSignage ? 'Braille signage' : null,
      top.accessibility.tactilePaving ? 'Tactile paving' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      answer: `${top.name} (${top.code}) is open ${top.hours}. ${top.accessibility.notes} Accessibility features: ${features || 'Standard ground access'}.`,
      recommendedBuildingIds: scored.map((b) => b.id),
      suggestedMode,
      suggestedOriginId,
    };
  }

  return {
    answer: `Across ${campus.institution.name}, ${campus.buildings.filter((b) => !b.isGate && b.accessibility.wheelchairRamp).length} buildings provide step-free ramp access, and Gate 2 is closest to Student Facilitation & Degree Verification. Try asking about a specific block, Braille library resources, or accessible shuttles.`,
    recommendedBuildingIds: ['aiou-facilitation', 'aiou-central-library'],
    suggestedMode,
    suggestedOriginId,
  };
}

export async function staticFetchAuthStatus(): Promise<AuthStatusPayload> {
  const store = readStore();
  const primary = store.adminStaff.find((s) => s.role === 'Campus Administrator' && s.active);
  return {
    needsSetup: store.adminStaff.length === 0,
    usesEnvOverride: false,
    adminEmailHint: primary ? primary.email : null,
  };
}

export async function staticBootstrapAdminAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  const store = readStore();
  if (store.adminStaff.length > 0) {
    throw makeError('Administrator account is already configured.', 409);
  }
  const staff: StaticStaffRecord = {
    id: `staff-${randomHex(4)}`,
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    role: 'Campus Administrator',
    active: true,
    password: payload.password,
    createdAt: new Date().toISOString(),
  };
  store.adminStaff.push(staff);
  const user: AdminUser = { id: staff.id, name: staff.name, email: staff.email, role: staff.role };
  const token = randomHex(20);
  store.sessions[token] = user;
  writeStore(store);
  return { token, user };
}

export async function staticLoginAdminAccount(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  const store = readStore();
  const normalized = payload.email.trim().toLowerCase();
  const found = store.adminStaff.find((s) => s.email.toLowerCase() === normalized);
  if (!found || found.password !== payload.password) {
    throw makeError('Incorrect email or password.', 401);
  }
  if (!found.active) {
    throw makeError('This staff account has been deactivated.', 403);
  }
  const user: AdminUser = { id: found.id, name: found.name, email: found.email, role: found.role };
  const token = randomHex(20);
  store.sessions[token] = user;
  writeStore(store);
  return { token, user };
}

export async function staticLogoutAdminAccount(token: string): Promise<{ ok: boolean }> {
  const store = readStore();
  delete store.sessions[token];
  writeStore(store);
  return { ok: true };
}

export async function staticFetchAdminOverview(
  institutionId: string,
  token: string,
): Promise<DashboardOverviewPayload> {
  const store = readStore();
  requireStaff(store, token);
  const instId = institutionId || DEFAULT_INSTITUTION_ID;
  const buildings = filterByInstitution(store.buildings, instId);
  const gates = buildings.filter((b) => b.isGate);
  const nonGates = buildings.filter((b) => !b.isGate);
  const entries = filterByInstitution(store.gateEntries, instId).map((e) => toPublicEntry(store, e, true));
  const reports = filterByInstitution(store.reports, instId);
  const escorts = filterByInstitution(store.escortRequests, instId);
  const transport = filterByInstitution(store.transport, instId);

  const todayKey = new Date().toISOString().slice(0, 10);
  const todayEntries = entries.filter((e) => e.entryTime.slice(0, 10) === todayKey);

  return {
    institutionId: instId,
    visitorsOnCampus: entries.filter((e) => e.status === 'checked_in').length,
    vehiclesOnCampus: entries.filter((e) => e.status === 'checked_in' && e.arrivalMode === 'vehicle').length,
    entriesToday: todayEntries.length,
    pedestriansToday: todayEntries.filter((e) => e.arrivalMode === 'pedestrian').length,
    vehiclesToday: todayEntries.filter((e) => e.arrivalMode === 'vehicle').length,
    totalBuildings: nonGates.length,
    stepFreeBuildings: nonGates.filter((b) => b.accessibility.wheelchairRamp).length,
    elevatorBuildings: nonGates.filter((b) => b.accessibility.elevator).length,
    openReports: reports.filter((r) => r.status === 'open' || r.status === 'in_progress').length,
    highSeverityReports: reports.filter(
      (r) => (r.status === 'open' || r.status === 'in_progress') && r.severity === 'high',
    ).length,
    activeShuttles: transport.filter((t) => t.status === 'operating').length,
    pendingEscorts: escorts.filter((e) => e.status === 'pending' || e.status === 'dispatched').length,
    activeWatchlistAlerts: entries.filter((e) => e.status === 'checked_in' && Boolean(e.watchlistMatch)).length,
    overdueVisitors: entries.filter((e) => Boolean(e.isOverdue)).length,
    dailyTraffic: [
      {
        label: 'Today',
        dateKey: todayKey,
        pedestrian: todayEntries.filter((e) => e.arrivalMode === 'pedestrian').length,
        vehicle: todayEntries.filter((e) => e.arrivalMode === 'vehicle').length,
      },
    ],
    gateBreakdown: gates.map((g) => {
      const gateEntries = entries.filter((e) => e.gateId === g.id);
      return {
        gateId: g.id,
        code: g.code,
        gateName: g.name,
        insideCount: gateEntries.filter((e) => e.status === 'checked_in').length,
        insideVehicles: gateEntries.filter((e) => e.status === 'checked_in' && e.arrivalMode === 'vehicle').length,
        totalEntries: gateEntries.length,
      };
    }),
    collectionCounts: {
      buildings: nonGates.length,
      navNodes: filterByInstitution(store.navNodes, instId).length,
      navEdges: filterByInstitution(store.navEdges, instId).length,
      gates: gates.length,
      transportRoutes: transport.length,
      reports: reports.length,
      gateEntries: entries.length,
    },
    recentEntries: entries.slice(0, 8),
    openReportsList: reports.filter((r) => r.status === 'open' || r.status === 'in_progress').slice(0, 6),
    openEscortList: escorts.filter((e) => e.status === 'pending' || e.status === 'dispatched').slice(0, 6),
  };
}

export async function staticFetchAdminGateEntries(
  institutionId: string,
  token: string,
): Promise<{ entries: GateEntryPublic[] }> {
  const store = readStore();
  requireStaff(store, token);
  const entries = filterByInstitution(store.gateEntries, institutionId || DEFAULT_INSTITUTION_ID).map(
    (e) => toPublicEntry(store, e, true),
  );
  return { entries };
}

export async function staticFetchAdminGateEntryPhotoBlob(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<string> {
  const store = readStore();
  requireStaff(store, token);
  const entry = store.gateEntries.find(
    (e) => e.id === entryId && e.institution_id === (institutionId || DEFAULT_INSTITUTION_ID),
  );
  if (!entry?.idPhotoDataUrl) {
    throw makeError('Unable to load visitor ID image.', 404);
  }
  return entry.idPhotoDataUrl;
}

export async function staticRevealAdminGateEntryDocument(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<{ documentNumber: string; documentType: 'cnic' | 'passport'; lastRevealedAt: string }> {
  const store = readStore();
  requireStaff(store, token);
  const entry = store.gateEntries.find(
    (e) => e.id === entryId && e.institution_id === (institutionId || DEFAULT_INSTITUTION_ID),
  );
  if (!entry) throw makeError('Gate entry not found.', 404);
  entry.lastRevealedAt = new Date().toISOString();
  writeStore(store);
  return {
    documentNumber: entry.documentNumber,
    documentType: entry.documentType,
    lastRevealedAt: entry.lastRevealedAt,
  };
}

export async function staticCheckoutAdminGateEntry(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<{ entry: GateEntryPublic }> {
  const store = readStore();
  const staff = requireStaff(store, token);
  const entry = store.gateEntries.find(
    (e) => e.id === entryId && e.institution_id === (institutionId || DEFAULT_INSTITUTION_ID),
  );
  if (!entry) throw makeError('Gate entry not found.', 404);
  if (entry.status !== 'checked_out') {
    entry.status = 'checked_out';
    entry.exitTime = new Date().toISOString();
    entry.checkedOutBy = staff.name;
    writeStore(store);
  }
  return { entry: toPublicEntry(store, entry, true) };
}

export async function staticDownloadGateRegisterCsv(institutionId: string, token: string): Promise<void> {
  const store = readStore();
  requireStaff(store, token);
  const entries = filterByInstitution(store.gateEntries, institutionId || DEFAULT_INSTITUTION_ID);
  const headers = [
    'Pass Code',
    'Gate',
    'Visitor Name',
    'ID Type',
    'ID Masked',
    'Mobile',
    'Purpose',
    'Destination',
    'Arrival Mode',
    'Vehicle Plate',
    'Status',
    'Entry Time',
    'Exit Time',
  ];
  const rows = entries.map((e) =>
    [
      e.passCode,
      e.gateName,
      e.visitorName,
      e.documentType.toUpperCase(),
      maskDocumentNumber(e.documentType, e.documentNumber),
      e.phone,
      e.purpose,
      e.destinationName,
      e.arrivalMode,
      e.vehiclePlate,
      e.status,
      e.entryTime,
      e.exitTime ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = `${institutionId}-gate-register.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function staticSaveAdminBuilding(
  institutionId: string,
  building: Partial<Building> & { name: string; code: string },
  token: string,
  existingId?: string,
): Promise<{ building: Building }> {
  const store = readStore();
  requireStaff(store, token, true);
  const instId = institutionId || DEFAULT_INSTITUTION_ID;
  const existing = existingId ? store.buildings.find((b) => b.id === existingId && b.institution_id === instId) : undefined;
  const saved: Building = {
    id: existing?.id ?? `bldg-${randomHex(4)}`,
    institution_id: instId,
    code: building.code.trim().toUpperCase(),
    name: building.name.trim(),
    shortLabel: building.shortLabel?.trim() || building.name.trim().slice(0, 20),
    category: (building.category ?? 'academic') as BuildingCategory,
    description: building.description?.trim() ?? '',
    floors: building.floors ?? 1,
    hours: building.hours?.trim() || '08:30 – 16:30',
    contactExt: building.contactExt?.trim() || '',
    departments: building.departments ?? [],
    services: building.services ?? [],
    nodeId: existing?.nodeId ?? building.nodeId ?? 'j-c-plaza',
    mapX: existing?.mapX ?? building.mapX ?? 555,
    mapY: existing?.mapY ?? building.mapY ?? 360,
    footprintW: existing?.footprintW ?? building.footprintW ?? 110,
    footprintH: existing?.footprintH ?? building.footprintH ?? 60,
    isGate: existing?.isGate ?? building.isGate ?? false,
    gateNumber: existing?.gateNumber ?? building.gateNumber,
    vehicleEntryAllowed: existing?.vehicleEntryAllowed ?? building.vehicleEntryAllowed,
    imageKey: existing?.imageKey ?? building.imageKey ?? null,
    accessibility: building.accessibility ?? {
      wheelchairRamp: true,
      rampGrade: '1:12 concrete ramp',
      elevator: false,
      accessibleRestroom: false,
      tactilePaving: false,
      brailleSignage: false,
      accessibleParking: false,
      audioGuidance: false,
      notes: '',
    },
  };
  if (existing) {
    Object.assign(existing, saved);
  } else {
    store.buildings.push(saved);
  }
  writeStore(store);
  return { building: saved };
}

export async function staticRemoveAdminBuilding(
  institutionId: string,
  buildingId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const store = readStore();
  requireStaff(store, token, true);
  store.buildings = store.buildings.filter(
    (b) => !(b.id === buildingId && b.institution_id === (institutionId || DEFAULT_INSTITUTION_ID)),
  );
  writeStore(store);
  return { ok: true };
}

export async function staticFetchAdminReports(
  institutionId: string,
  token: string,
): Promise<{ reports: AccessibilityReport[] }> {
  const store = readStore();
  requireStaff(store, token, true);
  return { reports: filterByInstitution(store.reports, institutionId || DEFAULT_INSTITUTION_ID) };
}

export async function staticPatchAdminReport(
  institutionId: string,
  reportId: string,
  patch: Partial<Pick<AccessibilityReport, 'status' | 'adminNote' | 'blocksStepFree' | 'severity'>>,
  token: string,
): Promise<{ report: AccessibilityReport }> {
  const store = readStore();
  requireStaff(store, token, true);
  const report = store.reports.find(
    (r) => r.id === reportId && r.institution_id === (institutionId || DEFAULT_INSTITUTION_ID),
  );
  if (!report) throw makeError('Accessibility report not found.', 404);
  Object.assign(report, patch, { updatedAt: new Date().toISOString() });
  writeStore(store);
  return { report };
}

export async function staticSaveAdminTransport(
  institutionId: string,
  route: Partial<TransportRoute> & { code: string; name: string },
  token: string,
  existingId?: string,
): Promise<{ route: TransportRoute }> {
  const store = readStore();
  requireStaff(store, token, true);
  const instId = institutionId || DEFAULT_INSTITUTION_ID;
  const existing = existingId ? store.transport.find((t) => t.id === existingId && t.institution_id === instId) : undefined;
  const saved: TransportRoute = {
    id: existing?.id ?? `tr-${randomHex(4)}`,
    institution_id: instId,
    code: route.code.trim().toUpperCase(),
    name: route.name.trim(),
    kind: route.kind ?? 'internal_shuttle',
    stops: route.stops ?? [],
    boardingBuildingId: route.boardingBuildingId ?? 'aiou-gate-1',
    boardingLabel: route.boardingLabel ?? 'Gate 1 — Main Entrance',
    frequency: route.frequency ?? 'Every 15 min',
    hours: route.hours ?? '08:00 – 17:00',
    wheelchairLift: Boolean(route.wheelchairLift),
    accessibilityNote: route.accessibilityNote ?? '',
    status: route.status ?? 'operating',
  };
  if (existing) {
    Object.assign(existing, saved);
  } else {
    store.transport.push(saved);
  }
  writeStore(store);
  return { route: saved };
}

export async function staticRemoveAdminTransport(
  institutionId: string,
  routeId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const store = readStore();
  requireStaff(store, token, true);
  store.transport = store.transport.filter(
    (t) => !(t.id === routeId && t.institution_id === (institutionId || DEFAULT_INSTITUTION_ID)),
  );
  writeStore(store);
  return { ok: true };
}

export async function staticFetchAdminInstitutions(token: string): Promise<{ institutions: Institution[] }> {
  const store = readStore();
  requireStaff(store, token, true);
  return { institutions: store.institutions };
}

export async function staticCreateAdminInstitutionDraft(
  payload: { id: string; name: string; shortName: string; location: string; city: string; country: string },
  token: string,
): Promise<{ institution: Institution }> {
  const store = readStore();
  requireStaff(store, token, true);
  const slug = payload.id.trim().toLowerCase();
  if (!isValidInstitutionSlug(slug)) {
    throw makeError('Provide a lowercase slug ID like north-campus-lahore.', 400);
  }
  if (store.institutions.some((i) => i.id === slug)) {
    throw makeError('An institution with that slug ID already exists.', 409);
  }
  const draft: Institution = {
    id: slug,
    name: payload.name.trim(),
    shortName: payload.shortName.trim(),
    location: payload.location.trim(),
    city: payload.city.trim(),
    country: payload.country.trim(),
    status: 'draft_unconfigured',
    isDefault: false,
    mapViewBox: { width: 1120, height: 720 },
    timezone: 'Asia/Karachi',
    emergencyPhone: '',
    facilitationPhone: '',
    website: '',
    notes: 'Reserved tenant placeholder for future onboarding.',
    createdAt: new Date().toISOString(),
  };
  store.institutions.push(draft);
  writeStore(store);
  return { institution: draft };
}

export async function staticRemoveAdminInstitutionDraft(id: string, token: string): Promise<{ ok: boolean }> {
  const store = readStore();
  requireStaff(store, token, true);
  store.institutions = store.institutions.filter((i) => !(i.id === id && i.status === 'draft_unconfigured'));
  writeStore(store);
  return { ok: true };
}

export async function staticSubmitEscortRequest(payload: {
  institution_id: string;
  requesterName: string;
  phone: string;
  pickupBuildingId: string;
  destinationBuildingId: string;
  assistanceType: EscortAssistanceType;
  notes: string;
}): Promise<{ request: EscortRequest }> {
  const store = readStore();
  const errs = validateEscortRequestInput(payload);
  if (Object.keys(errs).length > 0) {
    throw makeError('Fix the highlighted escort request details.', 400, errs);
  }
  const instId = payload.institution_id || DEFAULT_INSTITUTION_ID;
  const pickup = store.buildings.find((b) => b.id === payload.pickupBuildingId);
  const dest = store.buildings.find((b) => b.id === payload.destinationBuildingId);
  if (!pickup || !dest) {
    throw makeError('Select valid pickup and destination locations.', 400);
  }
  const now = new Date().toISOString();
  const req: EscortRequest = {
    id: `esc-${randomHex(4)}`,
    institution_id: instId,
    ticketCode: `ESC-${store.nextEscortSeq++}`,
    requesterName: payload.requesterName.trim(),
    phone: formatPakPhone(payload.phone),
    pickupBuildingId: pickup.id,
    pickupLabel: pickup.name,
    destinationBuildingId: dest.id,
    destinationName: dest.name,
    assistanceType: payload.assistanceType,
    notes: payload.notes.trim(),
    status: 'pending',
    assignedUnit: '',
    staffNote: '',
    createdAt: now,
    updatedAt: now,
  };
  store.escortRequests.unshift(req);
  writeStore(store);
  return { request: req };
}

export async function staticFetchAdminEscortRequests(
  institutionId: string,
  token: string,
): Promise<{ requests: EscortRequest[] }> {
  const store = readStore();
  requireStaff(store, token);
  return { requests: filterByInstitution(store.escortRequests, institutionId || DEFAULT_INSTITUTION_ID) };
}

export async function staticPatchAdminEscortRequest(
  institutionId: string,
  escortId: string,
  patch: Partial<Pick<EscortRequest, 'status' | 'assignedUnit' | 'staffNote'>>,
  token: string,
): Promise<{ request: EscortRequest }> {
  const store = readStore();
  requireStaff(store, token);
  const req = store.escortRequests.find(
    (e) => e.id === escortId && e.institution_id === (institutionId || DEFAULT_INSTITUTION_ID),
  );
  if (!req) throw makeError('Escort request not found.', 404);
  Object.assign(req, patch, { updatedAt: new Date().toISOString() });
  writeStore(store);
  return { request: req };
}

export async function staticFetchAdminWatchlist(
  institutionId: string,
  token: string,
): Promise<{ rules: WatchlistRulePublic[] }> {
  const store = readStore();
  requireStaff(store, token);
  const rules = filterByInstitution(store.watchlistRules, institutionId || DEFAULT_INSTITUTION_ID).map(
    ({ normalizedKey: _k, ...pub }) => pub,
  );
  return { rules };
}

export async function staticCreateAdminWatchlistRule(
  institutionId: string,
  payload: { matchType: WatchlistMatchType; pattern: string; severity: WatchlistSeverity; reason: string },
  token: string,
): Promise<{ rule: WatchlistRulePublic }> {
  const store = readStore();
  const admin = requireStaff(store, token, true);
  const normalizedKey = normalizeWatchlistKey(payload.matchType, payload.pattern);
  if (!normalizedKey) {
    throw makeError('Enter a valid plate or document pattern.', 400);
  }
  const stored: StaticWatchlistRule = {
    id: `wl-${randomHex(4)}`,
    institution_id: institutionId || DEFAULT_INSTITUTION_ID,
    matchType: payload.matchType,
    normalizedKey,
    patternDisplay: maskWatchlistPattern(payload.matchType, normalizedKey),
    severity: payload.severity,
    reason: payload.reason.trim(),
    active: true,
    createdBy: admin.name,
    createdAt: new Date().toISOString(),
  };
  store.watchlistRules.unshift(stored);
  writeStore(store);
  const { normalizedKey: _k, ...pub } = stored;
  return { rule: pub };
}

export async function staticPatchAdminWatchlistRule(
  institutionId: string,
  ruleId: string,
  active: boolean,
  token: string,
): Promise<{ rule: WatchlistRulePublic }> {
  const store = readStore();
  requireStaff(store, token, true);
  const found = store.watchlistRules.find(
    (r) => r.id === ruleId && r.institution_id === (institutionId || DEFAULT_INSTITUTION_ID),
  );
  if (!found) throw makeError('Watchlist rule not found.', 404);
  found.active = active;
  writeStore(store);
  const { normalizedKey: _k, ...pub } = found;
  return { rule: pub };
}

export async function staticDeleteAdminWatchlistRule(
  institutionId: string,
  ruleId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const store = readStore();
  requireStaff(store, token, true);
  store.watchlistRules = store.watchlistRules.filter(
    (r) => !(r.id === ruleId && r.institution_id === (institutionId || DEFAULT_INSTITUTION_ID)),
  );
  writeStore(store);
  return { ok: true };
}

export async function staticFetchAdminStaff(token: string): Promise<{ staff: StaffAccountPublic[] }> {
  const store = readStore();
  requireStaff(store, token, true);
  return {
    staff: store.adminStaff.map(({ password: _p, ...pub }) => pub),
  };
}

export async function staticCreateAdminStaff(
  payload: { name: string; email: string; role: StaffRole; password: string },
  token: string,
): Promise<{ staff: StaffAccountPublic }> {
  const store = readStore();
  requireStaff(store, token, true);
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (store.adminStaff.some((s) => s.email.toLowerCase() === normalizedEmail)) {
    throw makeError('A staff account with this email already exists.', 409);
  }
  const created: StaticStaffRecord = {
    id: `staff-${randomHex(4)}`,
    name: payload.name.trim(),
    email: normalizedEmail,
    role: payload.role,
    active: true,
    password: payload.password,
    createdAt: new Date().toISOString(),
  };
  store.adminStaff.push(created);
  writeStore(store);
  const { password: _p, ...pub } = created;
  return { staff: pub };
}

export async function staticPatchAdminStaffStatus(
  staffId: string,
  active: boolean,
  token: string,
): Promise<{ staff: StaffAccountPublic }> {
  const store = readStore();
  requireStaff(store, token, true);
  const target = store.adminStaff.find((s) => s.id === staffId);
  if (!target) throw makeError('Staff account not found.', 404);
  target.active = active;
  if (!active) {
    for (const [tok, user] of Object.entries(store.sessions)) {
      if (user.id === target.id) delete store.sessions[tok];
    }
  }
  writeStore(store);
  const { password: _p, ...pub } = target;
  return { staff: pub };
}
