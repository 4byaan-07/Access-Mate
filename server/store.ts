import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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
} from '../src/data/aiouSeed.ts';
import type {
  AccessibilityReport,
  AdminUser,
  Building,
  DashboardOverviewPayload,
  EscortAssistanceType,
  EscortRequest,
  EscortStatus,
  GateEntryPublic,
  Institution,
  NavEdge,
  NavNode,
  PublicCampusPayload,
  StaffAccountPublic,
  StaffRole,
  TransportRoute,
  WatchlistMatchType,
  WatchlistRulePublic,
  WatchlistSeverity,
} from '../src/types/campus.ts';
import {
  filterByInstitution,
  formatCnic,
  formatPakPhone,
  formatPassport,
  formatVehiclePlate,
  getDocumentLast4,
  isVisitorOverdue,
  maskDocumentNumber,
  maskWatchlistPattern,
  normalizeWatchlistKey,
} from '../src/utils/validation.ts';

export interface StoredGateEntry {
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
  idPhotoFilename: string | null;
  idPhotoMime: 'image/jpeg' | 'image/png' | 'image/webp' | null;
  status: 'checked_in' | 'checked_out';
  entryTime: string;
  exitTime: string | null;
  checkedOutBy: string | null;
  lastRevealedAt: string | null;
}

interface AdminCredential {
  id?: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface StaffAccountStored {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  salt: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

interface WatchlistRuleStored {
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

interface DatabaseSchema {
  version: number;
  adminCredential: AdminCredential | null;
  staffAccounts: StaffAccountStored[];
  nextPassSeq: number;
  nextEscortSeq: number;
  institutions: Institution[];
  buildings: Building[];
  navNodes: NavNode[];
  navEdges: NavEdge[];
  transport: TransportRoute[];
  reports: AccessibilityReport[];
  gateEntries: StoredGateEntry[];
  escortRequests: EscortRequest[];
  watchlistRules: WatchlistRuleStored[];
}

interface SessionRecord {
  user: AdminUser;
  expiresAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'accessmate-db.json');
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;

const sessions = new Map<string, SessionRecord>();
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function buildInitialDb(): DatabaseSchema {
  const now = Date.now();
  const gateEntries: StoredGateEntry[] = SEED_GATE_ENTRIES.map((seed) => ({
    id: seed.id,
    institution_id: seed.institution_id,
    passCode: seed.passCode,
    receiptToken: crypto.randomBytes(18).toString('hex'),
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
    idPhotoFilename: null,
    idPhotoMime: null,
    status: seed.status,
    entryTime: new Date(now - seed.minutesAgoIn * 60_000).toISOString(),
    exitTime: seed.minutesAgoOut !== null ? new Date(now - seed.minutesAgoOut * 60_000).toISOString() : null,
    checkedOutBy: seed.checkedOutBy,
    lastRevealedAt: null,
  }));

  const escortRequests: EscortRequest[] = SEED_ESCORT_REQUESTS.map((seed) => {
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
  });

  const watchlistRules: WatchlistRuleStored[] = SEED_WATCHLIST_RULES.map((seed) => ({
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
  }));

  return {
    version: 2,
    adminCredential: null,
    staffAccounts: [],
    nextPassSeq: 1046,
    nextEscortSeq: 302,
    institutions: structuredClone(SEED_INSTITUTIONS),
    buildings: structuredClone(SEED_BUILDINGS),
    navNodes: structuredClone(SEED_NAV_NODES),
    navEdges: structuredClone(SEED_NAV_EDGES),
    transport: structuredClone(SEED_TRANSPORT),
    reports: structuredClone(SEED_REPORTS),
    gateEntries,
    escortRequests,
    watchlistRules,
  };
}

let db: DatabaseSchema = loadDb();

function loadDb(): DatabaseSchema {
  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray(parsed.institutions) &&
        Array.isArray(parsed.buildings) &&
        parsed.institutions.some((i) => i.id === DEFAULT_INSTITUTION_ID)
      ) {
        const defaults = buildInitialDb();
        const staffAccounts = Array.isArray(parsed.staffAccounts) ? parsed.staffAccounts : [];
        if (staffAccounts.length === 0 && parsed.adminCredential) {
          staffAccounts.push({
            id: parsed.adminCredential.id ?? 'staff-admin-1',
            name: parsed.adminCredential.name,
            email: parsed.adminCredential.email,
            role: 'Campus Administrator',
            salt: parsed.adminCredential.salt,
            passwordHash: parsed.adminCredential.passwordHash,
            active: true,
            createdAt: parsed.adminCredential.createdAt,
          });
        }
        const institutions = parsed.institutions.map((inst) =>
          inst.id === DEFAULT_INSTITUTION_ID && inst.shortName === 'AIOU H-8'
            ? { ...inst, ...defaults.institutions[0] }
            : inst,
        );
        const buildings = parsed.buildings.map((b) => {
          if (b.id === 'aiou-masjid' && b.name === 'Jamia Masjid AIOU') {
            return { ...b, name: 'Campus Jamia Masjid' };
          }
          if (b.id === 'aiou-auditorium' && b.name === 'Allama Iqbal Auditorium') {
            return { ...b, name: 'Main Campus Auditorium', shortLabel: 'Auditorium' };
          }
          if (b.id === 'aiou-gate-3' && b.description.includes('AIOU Medical Center')) {
            return { ...b, description: b.description.replace('AIOU Medical Center', 'Campus Medical Center') };
          }
          return b;
        });
        const navNodes = Array.isArray(parsed.navNodes)
          ? parsed.navNodes.map((n) => {
              if (n.id === 'n-masjid' && n.label === 'Jamia Masjid AIOU') return { ...n, label: 'Campus Jamia Masjid' };
              if (n.id === 'n-auditorium' && n.label === 'Allama Iqbal Auditorium') {
                return { ...n, label: 'Main Campus Auditorium' };
              }
              return n;
            })
          : defaults.navNodes;
        const transport = Array.isArray(parsed.transport)
          ? parsed.transport.map((tr) => ({
              ...tr,
              name: tr.name.replace('AIOU H-8 Internal', 'Campus Internal'),
              stops: tr.stops.map((s) => s.replace('(AIOU)', '(Campus)').replace('AIOU Gate', 'Campus Gate')),
            }))
          : defaults.transport;

        return {
          ...defaults,
          ...parsed,
          institutions,
          buildings,
          navNodes,
          transport,
          staffAccounts,
          nextEscortSeq: typeof parsed.nextEscortSeq === 'number' ? parsed.nextEscortSeq : defaults.nextEscortSeq,
          escortRequests: Array.isArray(parsed.escortRequests) ? parsed.escortRequests : defaults.escortRequests,
          watchlistRules: Array.isArray(parsed.watchlistRules) ? parsed.watchlistRules : defaults.watchlistRules,
        };
      }
    } catch {
      // Fall back cleanly to deterministic seed data if file was corrupted.
    }
  }
  const fresh = buildInitialDb();
  persistDb(fresh);
  return fresh;
}

function persistDb(state: DatabaseSchema = db): void {
  ensureDirs();
  const tmpFile = path.resolve(DATA_DIR, `accessmate-db.${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, DB_FILE);
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

export function getAuthStatus() {
  const usesEnvOverride = getEnvAdminPasscode().length > 0;
  const primaryAdmin = db.staffAccounts.find((s) => s.role === 'Campus Administrator' && s.active) ?? db.adminCredential;
  return {
    needsSetup: !usesEnvOverride && db.staffAccounts.length === 0 && db.adminCredential === null,
    usesEnvOverride,
    adminEmailHint: usesEnvOverride ? null : primaryAdmin?.email ?? null,
  };
}

export function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || 'unknown';
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + 10 * 60_000 });
    return true;
  }
  if (entry.count >= 25) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function bootstrapAdmin(name: string, email: string, password: string): { token: string; user: AdminUser } | { error: string; status: number } {
  if (getEnvAdminPasscode().length > 0) {
    return { error: 'Administrator passcode is already configured via environment secrets.', status: 409 };
  }
  if (db.staffAccounts.length > 0 || db.adminCredential !== null) {
    return { error: 'An administrator account has already been claimed. Sign in instead.', status: 409 };
  }
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (cleanName.length < 2 || cleanName.length > 80) {
    return { error: 'Enter a valid administrator name (2–80 characters).', status: 400 };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
    return { error: 'Enter a valid institutional email address.', status: 400 };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Choose a password with at least 8 characters.', status: 400 };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const createdAt = new Date().toISOString();
  const staffId = 'staff-admin-1';
  db.adminCredential = {
    id: staffId,
    name: cleanName,
    email: cleanEmail,
    salt,
    passwordHash,
    createdAt,
  };
  db.staffAccounts.push({
    id: staffId,
    name: cleanName,
    email: cleanEmail,
    role: 'Campus Administrator',
    salt,
    passwordHash,
    active: true,
    createdAt,
  });
  persistDb();

  const user: AdminUser = {
    id: staffId,
    name: cleanName,
    email: cleanEmail,
    role: 'Campus Administrator',
  };
  return { token: issueSession(user), user };
}

export function authenticateAdmin(email: string, password: string): { token: string; user: AdminUser } | { error: string; status: number } {
  const envPass = getEnvAdminPasscode();
  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail) {
    const matchedAccount = db.staffAccounts.find((acc) => constantTimeStringMatch(normalizedEmail, acc.email));
    if (matchedAccount) {
      const derived = hashPassword(password, matchedAccount.salt);
      const passwordMatches = crypto.timingSafeEqual(
        Buffer.from(derived, 'hex'),
        Buffer.from(matchedAccount.passwordHash, 'hex'),
      );
      if (!passwordMatches) {
        return { error: 'Incorrect email or password.', status: 401 };
      }
      if (!matchedAccount.active) {
        return { error: 'This staff account has been deactivated by an administrator.', status: 403 };
      }
      const user: AdminUser = {
        id: matchedAccount.id,
        name: matchedAccount.name,
        email: matchedAccount.email,
        role: matchedAccount.role,
      };
      return { token: issueSession(user), user };
    }

    if (envPass.length > 0) {
      const envAdminEmail = (db.adminCredential?.email ?? 'admin@aiou.edu.pk').toLowerCase();
      if (constantTimeStringMatch(normalizedEmail, envAdminEmail) && constantTimeStringMatch(password, envPass)) {
        const user: AdminUser = {
          id: 'env-admin',
          name: db.adminCredential?.name ?? 'Campus Admin',
          email: envAdminEmail,
          role: 'Campus Administrator',
        };
        return { token: issueSession(user), user };
      }
      return { error: 'Incorrect email or password.', status: 401 };
    }
  }

  if (envPass.length > 0) {
    if (!constantTimeStringMatch(password, envPass)) {
      return { error: 'Invalid administrator passcode.', status: 401 };
    }
    const user: AdminUser = {
      id: 'env-admin',
      name: db.adminCredential?.name ?? 'Campus Admin',
      email: db.adminCredential?.email ?? 'admin@campus.edu.pk',
      role: 'Campus Administrator',
    };
    return { token: issueSession(user), user };
  }

  if (db.staffAccounts.length === 0 && !db.adminCredential) {
    return { error: 'No administrator account is configured yet. Complete initial setup first.', status: 400 };
  }

  return { error: 'Incorrect email or password.', status: 401 };
}

export function listStaffAccountsAdmin(): StaffAccountPublic[] {
  return db.staffAccounts.map((acc) => ({
    id: acc.id,
    name: acc.name,
    email: acc.email,
    role: acc.role,
    active: acc.active,
    createdAt: acc.createdAt,
  }));
}

export function createStaffAccountAdmin(input: {
  name: string;
  email: string;
  role: StaffRole;
  password: string;
}): StaffAccountPublic | { error: string; status: number } {
  const cleanName = input.name.trim();
  const cleanEmail = input.email.trim().toLowerCase();
  if (cleanName.length < 2 || cleanName.length > 80) {
    return { error: 'Enter a staff name (2–80 characters).', status: 400 };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
    return { error: 'Enter a valid email address.', status: 400 };
  }
  if (input.password.length < 8 || input.password.length > 128) {
    return { error: 'Password must be at least 8 characters.', status: 400 };
  }
  if (db.staffAccounts.some((acc) => acc.email === cleanEmail)) {
    return { error: 'A staff account with this email already exists.', status: 409 };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const created: StaffAccountStored = {
    id: `staff-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    email: cleanEmail,
    role: input.role === 'Gate Operator' ? 'Gate Operator' : 'Campus Administrator',
    salt,
    passwordHash: hashPassword(input.password, salt),
    active: true,
    createdAt: new Date().toISOString(),
  };
  db.staffAccounts.push(created);
  persistDb();
  return {
    id: created.id,
    name: created.name,
    email: created.email,
    role: created.role,
    active: created.active,
    createdAt: created.createdAt,
  };
}

export function setStaffAccountActiveAdmin(
  staffId: string,
  active: boolean,
  actingUserId?: string,
): StaffAccountPublic | { error: string; status: number } {
  const target = db.staffAccounts.find((acc) => acc.id === staffId);
  if (!target) {
    return { error: 'Staff account not found.', status: 404 };
  }
  if (!active && actingUserId && target.id === actingUserId) {
    return { error: 'You cannot deactivate the account you are currently signed in with.', status: 400 };
  }
  if (!active && target.role === 'Campus Administrator') {
    const remainingAdmins = db.staffAccounts.filter(
      (acc) => acc.role === 'Campus Administrator' && acc.active && acc.id !== target.id,
    );
    if (remainingAdmins.length === 0) {
      return { error: 'At least one active Campus Administrator must remain enabled.', status: 400 };
    }
  }
  target.active = active;
  if (!active) {
    for (const [token, session] of sessions.entries()) {
      if (session.user.id === target.id || session.user.email === target.email) {
        sessions.delete(token);
      }
    }
  }
  persistDb();
  return {
    id: target.id,
    name: target.name,
    email: target.email,
    role: target.role,
    active: target.active,
    createdAt: target.createdAt,
  };
}

function issueSession(user: AdminUser): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

export function verifySessionToken(token: string | undefined): AdminUser | null {
  if (!token) return null;
  const record = sessions.get(token);
  if (!record) return null;
  if (Date.now() > record.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return record.user;
}

export function revokeSessionToken(token: string | undefined): void {
  if (token) {
    sessions.delete(token);
  }
}

export function toPublicGateEntry(entry: StoredGateEntry): GateEntryPublic {
  return {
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
    hasIdPhoto: entry.idPhotoFilename !== null,
    status: entry.status,
    entryTime: entry.entryTime,
    exitTime: entry.exitTime,
    checkedOutBy: entry.checkedOutBy,
    lastRevealedAt: entry.lastRevealedAt,
  };
}

export function listInstitutions(includeDrafts: boolean): Institution[] {
  return includeDrafts
    ? [...db.institutions]
    : db.institutions.filter((inst) => inst.status === 'active_pilot');
}

export function getActiveInstitution(institutionId?: string): Institution | null {
  const targetId = (institutionId || DEFAULT_INSTITUTION_ID).trim();
  const found = db.institutions.find((i) => i.id === targetId && i.status === 'active_pilot');
  return found ?? null;
}

export function getPublicCampusPayload(institutionId: string): PublicCampusPayload | null {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return null;

  const buildings = filterByInstitution(db.buildings, institution.id);
  const nodes = filterByInstitution(db.navNodes, institution.id);
  const edges = filterByInstitution(db.navEdges, institution.id);
  const transport = filterByInstitution(db.transport, institution.id);
  const reports = filterByInstitution(db.reports, institution.id)
    .filter((r) => r.status !== 'dismissed')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const blockedEdgeIds = Array.from(
    new Set(
      reports
        .filter((r) => (r.status === 'open' || r.status === 'in_progress') && r.blocksStepFree && r.edgeId)
        .map((r) => r.edgeId as string),
    ),
  );

  return {
    institution,
    buildings,
    nodes,
    edges,
    transport,
    reports,
    blockedEdgeIds,
  };
}

export function saveUploadedIdPhoto(buffer: Buffer, ext: 'jpg' | 'png' | 'webp'): string {
  ensureDirs();
  const safeName = `${crypto.randomUUID()}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(resolved, buffer, { mode: 0o600 });
  return safeName;
}

export function readIdPhotoPath(
  institutionId: string,
  entryId: string,
): { filePath: string; mime: string } | null {
  const entry = db.gateEntries.find(
    (g) => g.id === entryId && g.institution_id === institutionId,
  );
  if (!entry || !entry.idPhotoFilename || !entry.idPhotoMime) return null;
  const basename = path.basename(entry.idPhotoFilename);
  const resolved = path.resolve(UPLOADS_DIR, basename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return { filePath: resolved, mime: entry.idPhotoMime };
}

export interface CreateGateEntryPayload {
  institutionId: string;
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
  photo: { buffer: Buffer; ext: 'jpg' | 'png' | 'webp'; mime: 'image/jpeg' | 'image/png' | 'image/webp' };
}

export function createGateEntry(payload: CreateGateEntryPayload): {
  entry: GateEntryPublic;
  receiptToken: string;
  institution: Institution;
} | { error: string; status: number } {
  const institution = getActiveInstitution(payload.institutionId);
  if (!institution) {
    return { error: 'Campus institution is not active.', status: 404 };
  }

  const scopedBuildings = filterByInstitution(db.buildings, institution.id);
  const gate = scopedBuildings.find((b) => b.id === payload.gateId && b.isGate);
  if (!gate) {
    return { error: 'Selected entry gate was not found for this campus.', status: 400 };
  }

  const destination = scopedBuildings.find((b) => b.id === payload.destinationBuildingId);
  if (!destination) {
    return { error: 'Selected destination building was not found for this campus.', status: 400 };
  }

  const filename = saveUploadedIdPhoto(payload.photo.buffer, payload.photo.ext);
  const seq = db.nextPassSeq++;
  const gateCode = gate.code.replace(/[^A-Z0-9]/g, '') || 'G1';
  const passCode = `${institution.shortName.split(' ')[0].toUpperCase()}-${gateCode}-${seq}`;
  const receiptToken = crypto.randomBytes(20).toString('hex');

  const formattedDoc =
    payload.documentType === 'cnic'
      ? formatCnic(payload.documentNumber)
      : formatPassport(payload.documentNumber);

  const stored: StoredGateEntry = {
    id: `ge-${crypto.randomUUID()}`,
    institution_id: institution.id,
    passCode,
    receiptToken,
    gateId: gate.id,
    gateName: gate.name,
    visitorName: payload.visitorName.trim().slice(0, 100),
    documentType: payload.documentType,
    documentNumber: formattedDoc,
    phone: formatPakPhone(payload.phone),
    purpose: payload.purpose.trim().slice(0, 80),
    purposeNotes: payload.purposeNotes.trim().slice(0, 280),
    destinationBuildingId: destination.id,
    destinationName: destination.name,
    hostName: payload.hostName.trim().slice(0, 80),
    arrivalMode: payload.arrivalMode,
    vehicleType: payload.arrivalMode === 'vehicle' ? payload.vehicleType.trim().slice(0, 40) : '',
    vehiclePlate:
      payload.arrivalMode === 'vehicle'
        ? formatVehiclePlate(payload.vehiclePlate).replace(/^-|-$/g, '')
        : '',
    vehicleColor: payload.arrivalMode === 'vehicle' ? payload.vehicleColor.trim().slice(0, 30) : '',
    idPhotoFilename: filename,
    idPhotoMime: payload.photo.mime,
    status: 'checked_in',
    entryTime: new Date().toISOString(),
    exitTime: null,
    checkedOutBy: null,
    lastRevealedAt: null,
  };

  db.gateEntries.unshift(stored);
  persistDb();

  return {
    entry: toPublicGateEntry(stored),
    receiptToken,
    institution,
  };
}

export function getGatePassByReceipt(
  passCode: string,
  receiptToken: string,
): { entry: GateEntryPublic; institution: Institution } | null {
  if (!passCode || !receiptToken) return null;
  const entry = db.gateEntries.find((g) => g.passCode === passCode);
  if (!entry) return null;
  if (!constantTimeStringMatch(entry.receiptToken, receiptToken)) return null;
  const institution = getActiveInstitution(entry.institution_id);
  if (!institution) return null;
  return { entry: toPublicGateEntry(entry), institution };
}

export function checkOutGatePassByReceipt(
  passCode: string,
  receiptToken: string,
  checkedOutBy = 'Visitor QR Checkout',
): { entry: GateEntryPublic; institution: Institution; alreadyCheckedOut: boolean } | null {
  if (!passCode || !receiptToken) return null;
  const entry = db.gateEntries.find((g) => g.passCode === passCode);
  if (!entry) return null;
  if (!constantTimeStringMatch(entry.receiptToken, receiptToken)) return null;
  const institution = getActiveInstitution(entry.institution_id);
  if (!institution) return null;

  const alreadyCheckedOut = entry.status === 'checked_out';
  if (!alreadyCheckedOut) {
    entry.status = 'checked_out';
    entry.exitTime = new Date().toISOString();
    entry.checkedOutBy = checkedOutBy.trim().slice(0, 80) || 'Visitor QR Checkout';
    persistDb();
  }

  return {
    entry: toPublicGateEntry(entry),
    institution,
    alreadyCheckedOut,
  };
}

function toAdminGateEntry(
  entry: StoredGateEntry,
  institutionEntries: StoredGateEntry[],
  activeRules: WatchlistRuleStored[],
): GateEntryPublic {
  const base = toPublicGateEntry(entry);
  const plateKey = entry.vehiclePlate ? normalizeWatchlistKey('plate', entry.vehiclePlate) : '';
  const docKey = normalizeWatchlistKey('document', entry.documentNumber);

  const matchedRule =
    activeRules.find((r) => r.matchType === 'document' && r.normalizedKey === docKey) ??
    (plateKey ? activeRules.find((r) => r.matchType === 'plate' && r.normalizedKey === plateKey) : undefined);

  const repeatVisitCount = institutionEntries.filter(
    (other) =>
      normalizeWatchlistKey('document', other.documentNumber) === docKey ||
      (plateKey.length > 0 && other.vehiclePlate && normalizeWatchlistKey('plate', other.vehiclePlate) === plateKey),
  ).length;

  return {
    ...base,
    watchlistMatch: matchedRule
      ? {
          matchedOn: matchedRule.matchType,
          severity: matchedRule.severity,
          reason: matchedRule.reason,
        }
      : null,
    isOverdue: isVisitorOverdue(entry.status, entry.entryTime),
    repeatVisitCount,
  };
}

export function listGateEntriesAdmin(institutionId: string): GateEntryPublic[] {
  const institutionEntries = filterByInstitution(db.gateEntries, institutionId).sort(
    (a, b) => new Date(b.entryTime).getTime() - new Date(a.entryTime).getTime(),
  );
  const activeRules = filterByInstitution(db.watchlistRules, institutionId).filter((r) => r.active);
  return institutionEntries.map((entry) => toAdminGateEntry(entry, institutionEntries, activeRules));
}

export function listGateEntriesAdminForCsv(institutionId: string): GateEntryPublic[] {
  // Exports intentionally keep masked CNIC values to prevent accidental bulk PII leakage.
  return listGateEntriesAdmin(institutionId);
}

export function revealGateEntryDocument(
  institutionId: string,
  entryId: string,
): { documentNumber: string; documentType: 'cnic' | 'passport'; lastRevealedAt: string } | null {
  const entry = db.gateEntries.find(
    (g) => g.id === entryId && g.institution_id === institutionId,
  );
  if (!entry) return null;
  entry.lastRevealedAt = new Date().toISOString();
  persistDb();
  return {
    documentNumber: entry.documentNumber,
    documentType: entry.documentType,
    lastRevealedAt: entry.lastRevealedAt,
  };
}

export function checkOutGateEntry(
  institutionId: string,
  entryId: string,
  staffName: string,
): GateEntryPublic | null {
  const entry = db.gateEntries.find(
    (g) => g.id === entryId && g.institution_id === institutionId,
  );
  if (!entry) return null;
  if (entry.status !== 'checked_out') {
    entry.status = 'checked_out';
    entry.exitTime = new Date().toISOString();
    entry.checkedOutBy = staffName;
    persistDb();
  }
  const institutionEntries = filterByInstitution(db.gateEntries, institutionId);
  const activeRules = filterByInstitution(db.watchlistRules, institutionId).filter((r) => r.active);
  return toAdminGateEntry(entry, institutionEntries, activeRules);
}

export function createEscortRequest(
  institutionId: string,
  input: {
    requesterName: string;
    phone: string;
    pickupBuildingId: string;
    destinationBuildingId: string;
    assistanceType: EscortAssistanceType;
    notes: string;
  },
): EscortRequest | { error: string; status: number } {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return { error: 'Active institution not found.', status: 404 };

  const pickup = db.buildings.find(
    (b) => b.id === input.pickupBuildingId && b.institution_id === institution.id,
  );
  const destination = db.buildings.find(
    (b) => b.id === input.destinationBuildingId && b.institution_id === institution.id,
  );
  if (!pickup || !destination) {
    return { error: 'Select valid Campus pickup and destination locations.', status: 400 };
  }

  const seq = db.nextEscortSeq++;
  const now = new Date().toISOString();
  const created: EscortRequest = {
    id: `esc-${crypto.randomUUID().slice(0, 8)}`,
    institution_id: institution.id,
    ticketCode: `ESC-${seq}`,
    requesterName: input.requesterName.trim().slice(0, 80),
    phone: formatPakPhone(input.phone),
    pickupBuildingId: pickup.id,
    pickupLabel: pickup.name,
    destinationBuildingId: destination.id,
    destinationName: destination.name,
    assistanceType: input.assistanceType,
    notes: input.notes.trim().slice(0, 300),
    status: 'pending',
    assignedUnit: '',
    staffNote: '',
    createdAt: now,
    updatedAt: now,
  };
  db.escortRequests.unshift(created);
  persistDb();
  return created;
}

export function listEscortRequestsAdmin(institutionId: string): EscortRequest[] {
  return filterByInstitution(db.escortRequests, institutionId).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function updateEscortRequestAdmin(
  institutionId: string,
  escortId: string,
  patch: Partial<Pick<EscortRequest, 'status' | 'assignedUnit' | 'staffNote'>>,
): EscortRequest | null {
  const item = db.escortRequests.find(
    (e) => e.id === escortId && e.institution_id === institutionId,
  );
  if (!item) return null;
  if (patch.status) item.status = patch.status as EscortStatus;
  if (typeof patch.assignedUnit === 'string') item.assignedUnit = patch.assignedUnit.trim().slice(0, 60);
  if (typeof patch.staffNote === 'string') item.staffNote = patch.staffNote.trim().slice(0, 300);
  item.updatedAt = new Date().toISOString();
  persistDb();
  return item;
}

function toWatchlistPublic(rule: WatchlistRuleStored): WatchlistRulePublic {
  return {
    id: rule.id,
    institution_id: rule.institution_id,
    matchType: rule.matchType,
    patternDisplay: rule.patternDisplay,
    severity: rule.severity,
    reason: rule.reason,
    active: rule.active,
    createdBy: rule.createdBy,
    createdAt: rule.createdAt,
  };
}

export function listWatchlistRulesAdmin(institutionId: string): WatchlistRulePublic[] {
  return filterByInstitution(db.watchlistRules, institutionId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toWatchlistPublic);
}

export function createWatchlistRuleAdmin(
  institutionId: string,
  input: {
    matchType: WatchlistMatchType;
    pattern: string;
    severity: WatchlistSeverity;
    reason: string;
    createdBy: string;
  },
): WatchlistRulePublic | { error: string; status: number } {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return { error: 'Active institution not found.', status: 404 };

  const normalizedKey = normalizeWatchlistKey(input.matchType, input.pattern);
  if (normalizedKey.length < 4) {
    return {
      error:
        input.matchType === 'plate'
          ? 'Enter a valid vehicle number plate (e.g., ICT-9999).'
          : 'Enter a valid CNIC or passport number.',
      status: 400,
    };
  }
  const cleanReason = input.reason.trim().slice(0, 240);
  if (cleanReason.length < 4) {
    return { error: 'Provide a clear reason for the security watchlist note.', status: 400 };
  }
  if (
    db.watchlistRules.some(
      (r) =>
        r.institution_id === institution.id &&
        r.matchType === input.matchType &&
        r.normalizedKey === normalizedKey,
    )
  ) {
    return { error: 'A watchlist entry for this identifier already exists.', status: 409 };
  }

  const rule: WatchlistRuleStored = {
    id: `wl-${crypto.randomUUID().slice(0, 8)}`,
    institution_id: institution.id,
    matchType: input.matchType,
    normalizedKey,
    patternDisplay: maskWatchlistPattern(input.matchType, normalizedKey),
    severity: input.severity === 'restrict' ? 'restrict' : 'advisory',
    reason: cleanReason,
    active: true,
    createdBy: input.createdBy.trim().slice(0, 80) || 'Campus Admin',
    createdAt: new Date().toISOString(),
  };
  db.watchlistRules.unshift(rule);
  persistDb();
  return toWatchlistPublic(rule);
}

export function toggleWatchlistRuleAdmin(
  institutionId: string,
  ruleId: string,
  active: boolean,
): WatchlistRulePublic | null {
  const rule = db.watchlistRules.find(
    (r) => r.id === ruleId && r.institution_id === institutionId,
  );
  if (!rule) return null;
  rule.active = active;
  persistDb();
  return toWatchlistPublic(rule);
}

export function deleteWatchlistRuleAdmin(institutionId: string, ruleId: string): boolean {
  const idx = db.watchlistRules.findIndex(
    (r) => r.id === ruleId && r.institution_id === institutionId,
  );
  if (idx === -1) return false;
  db.watchlistRules.splice(idx, 1);
  persistDb();
  return true;
}

export function createAccessibilityReport(
  institutionId: string,
  input: Omit<AccessibilityReport, 'id' | 'institution_id' | 'status' | 'adminNote' | 'createdAt' | 'updatedAt'>,
): AccessibilityReport | null {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return null;

  const now = new Date().toISOString();
  const report: AccessibilityReport = {
    id: `rep-${crypto.randomUUID().slice(0, 8)}`,
    institution_id: institution.id,
    buildingId: input.buildingId,
    edgeId: input.edgeId,
    locationLabel: input.locationLabel.trim().slice(0, 120),
    category: input.category,
    severity: input.severity,
    blocksStepFree: Boolean(input.blocksStepFree),
    description: input.description.trim().slice(0, 500),
    reporterRole: input.reporterRole,
    status: 'open',
    adminNote: '',
    createdAt: now,
    updatedAt: now,
  };

  db.reports.unshift(report);
  persistDb();
  return report;
}

export function listReportsAdmin(institutionId: string): AccessibilityReport[] {
  return filterByInstitution(db.reports, institutionId).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function updateReportAdmin(
  institutionId: string,
  reportId: string,
  patch: Partial<Pick<AccessibilityReport, 'status' | 'adminNote' | 'blocksStepFree' | 'severity'>>,
): AccessibilityReport | null {
  const report = db.reports.find(
    (r) => r.id === reportId && r.institution_id === institutionId,
  );
  if (!report) return null;
  if (patch.status) report.status = patch.status;
  if (typeof patch.adminNote === 'string') report.adminNote = patch.adminNote.trim().slice(0, 400);
  if (typeof patch.blocksStepFree === 'boolean') report.blocksStepFree = patch.blocksStepFree;
  if (patch.severity) report.severity = patch.severity;
  report.updatedAt = new Date().toISOString();
  persistDb();
  return report;
}

export function upsertBuildingAdmin(
  institutionId: string,
  input: Partial<Building> & { name: string; code: string },
  existingId?: string,
): Building | null {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return null;

  const clampedX = Math.max(95, Math.min(1025, Math.round(Number(input.mapX) || 555)));
  const clampedY = Math.max(105, Math.min(635, Math.round(Number(input.mapY) || 265)));
  const clampedW = Math.max(92, Math.min(180, Math.round(Number(input.footprintW) || 128)));
  const clampedH = Math.max(38, Math.min(82, Math.round(Number(input.footprintH) || 58)));

  if (existingId) {
    const idx = db.buildings.findIndex(
      (b) => b.id === existingId && b.institution_id === institution.id,
    );
    if (idx === -1) return null;
    const prev = db.buildings[idx];
    const updated: Building = {
      ...prev,
      code: input.code.trim().toUpperCase().slice(0, 8),
      name: input.name.trim().slice(0, 100),
      shortLabel: (input.shortLabel || input.name).trim().slice(0, 26),
      category: input.category ?? prev.category,
      description: (input.description ?? prev.description).trim().slice(0, 500),
      floors: Math.max(1, Math.min(15, Math.round(Number(input.floors) || prev.floors))),
      hours: (input.hours ?? prev.hours).trim().slice(0, 90),
      contactExt: (input.contactExt ?? prev.contactExt).trim().slice(0, 30),
      departments: Array.isArray(input.departments)
        ? input.departments.map((d) => String(d).trim()).filter(Boolean).slice(0, 16)
        : prev.departments,
      services: Array.isArray(input.services)
        ? input.services.map((s) => String(s).trim()).filter(Boolean).slice(0, 16)
        : prev.services,
      mapX: clampedX,
      mapY: clampedY,
      footprintW: clampedW,
      footprintH: clampedH,
      accessibility: input.accessibility ? { ...prev.accessibility, ...input.accessibility } : prev.accessibility,
    };
    db.buildings[idx] = updated;
    const node = db.navNodes.find(
      (n) => n.id === updated.nodeId && n.institution_id === institution.id,
    );
    if (node) {
      node.label = updated.name;
      node.x = clampedX;
      node.y = Math.min(650, clampedY + Math.round(clampedH / 2));
    }
    persistDb();
    return updated;
  }

  const slugPart = crypto.randomUUID().slice(0, 6);
  const newId = `bldg-${slugPart}`;
  const newNodeId = `n-${slugPart}`;
  const doorY = Math.min(650, clampedY + Math.round(clampedH / 2));

  const newBuilding: Building = {
    id: newId,
    institution_id: institution.id,
    code: input.code.trim().toUpperCase().slice(0, 8),
    name: input.name.trim().slice(0, 100),
    shortLabel: (input.shortLabel || input.name).trim().slice(0, 26),
    category: input.category ?? 'academic',
    description: (input.description ?? '').trim().slice(0, 500),
    floors: Math.max(1, Math.min(15, Math.round(Number(input.floors) || 1))),
    hours: (input.hours ?? '08:00 – 16:00 (Monday – Friday)').trim().slice(0, 90),
    contactExt: (input.contactExt ?? '').trim().slice(0, 30),
    departments: Array.isArray(input.departments)
      ? input.departments.map((d) => String(d).trim()).filter(Boolean).slice(0, 16)
      : [],
    services: Array.isArray(input.services)
      ? input.services.map((s) => String(s).trim()).filter(Boolean).slice(0, 16)
      : [],
    nodeId: newNodeId,
    mapX: clampedX,
    mapY: clampedY,
    footprintW: clampedW,
    footprintH: clampedH,
    isGate: input.category === 'gate',
    vehicleEntryAllowed: input.category === 'gate',
    imageKey: null,
    accessibility: {
      wheelchairRamp: Boolean(input.accessibility?.wheelchairRamp ?? true),
      rampGrade: (input.accessibility?.rampGrade ?? '1:12 paved ramp').trim().slice(0, 60),
      elevator: Boolean(input.accessibility?.elevator ?? false),
      accessibleRestroom: Boolean(input.accessibility?.accessibleRestroom ?? true),
      tactilePaving: Boolean(input.accessibility?.tactilePaving ?? false),
      brailleSignage: Boolean(input.accessibility?.brailleSignage ?? false),
      accessibleParking: Boolean(input.accessibility?.accessibleParking ?? false),
      audioGuidance: Boolean(input.accessibility?.audioGuidance ?? false),
      notes: (input.accessibility?.notes ?? '').trim().slice(0, 260),
    },
  };

  db.buildings.push(newBuilding);

  const newNode: NavNode = {
    id: newNodeId,
    institution_id: institution.id,
    label: newBuilding.name,
    x: clampedX,
    y: doorY,
    kind: newBuilding.isGate ? 'gate' : 'building',
  };
  db.navNodes.push(newNode);

  // Connect newly created building automatically to its nearest campus walkway junction so routing works immediately.
  const junctions = filterByInstitution(db.navNodes, institution.id).filter(
    (n) => n.kind === 'junction' || n.kind === 'ramp' || n.kind === 'shuttle',
  );
  if (junctions.length > 0) {
    let nearest = junctions[0];
    let bestDist = Math.hypot(nearest.x - clampedX, nearest.y - doorY);
    for (const candidate of junctions.slice(1)) {
      const d = Math.hypot(candidate.x - clampedX, candidate.y - doorY);
      if (d < bestDist) {
        bestDist = d;
        nearest = candidate;
      }
    }
    const edge: NavEdge = {
      id: `e-${slugPart}`,
      institution_id: institution.id,
      from: newNodeId,
      to: nearest.id,
      distanceMeters: Math.max(16, Math.round(bestDist * 0.42)),
      wheelchairAccessible: newBuilding.accessibility.wheelchairRamp,
      hasStairs: !newBuilding.accessibility.wheelchairRamp,
      hasTactilePaving: newBuilding.accessibility.tactilePaving,
      isShaded: true,
      surface: newBuilding.accessibility.wheelchairRamp ? 'Paved access ramp' : 'Stepped entry path',
      instructionHint: `${newBuilding.shortLabel} entry link`,
    };
    db.navEdges.push(edge);
  }

  persistDb();
  return newBuilding;
}

export function deleteBuildingAdmin(institutionId: string, buildingId: string): boolean {
  const idx = db.buildings.findIndex(
    (b) => b.id === buildingId && b.institution_id === institutionId,
  );
  if (idx === -1) return false;
  const target = db.buildings[idx];
  // Protect the primary gate from accidental removal so QR onboarding stays functional.
  if (target.id === 'aiou-gate-1') return false;
  db.buildings.splice(idx, 1);
  db.navNodes = db.navNodes.filter((n) => n.id !== target.nodeId);
  db.navEdges = db.navEdges.filter((e) => e.from !== target.nodeId && e.to !== target.nodeId);
  persistDb();
  return true;
}

export function upsertTransportAdmin(
  institutionId: string,
  input: Partial<TransportRoute> & { code: string; name: string },
  existingId?: string,
): TransportRoute | null {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return null;

  if (existingId) {
    const idx = db.transport.findIndex(
      (t) => t.id === existingId && t.institution_id === institution.id,
    );
    if (idx === -1) return null;
    const prev = db.transport[idx];
    const updated: TransportRoute = {
      ...prev,
      code: input.code.trim().toUpperCase().slice(0, 8),
      name: input.name.trim().slice(0, 100),
      kind: input.kind ?? prev.kind,
      stops: Array.isArray(input.stops)
        ? input.stops.map((s) => String(s).trim()).filter(Boolean).slice(0, 16)
        : prev.stops,
      boardingBuildingId: input.boardingBuildingId ?? prev.boardingBuildingId,
      boardingLabel: (input.boardingLabel ?? prev.boardingLabel).trim().slice(0, 100),
      frequency: (input.frequency ?? prev.frequency).trim().slice(0, 60),
      hours: (input.hours ?? prev.hours).trim().slice(0, 60),
      wheelchairLift:
        typeof input.wheelchairLift === 'boolean' ? input.wheelchairLift : prev.wheelchairLift,
      accessibilityNote: (input.accessibilityNote ?? prev.accessibilityNote).trim().slice(0, 260),
      status: input.status ?? prev.status,
    };
    db.transport[idx] = updated;
    persistDb();
    return updated;
  }

  const created: TransportRoute = {
    id: `tr-${crypto.randomUUID().slice(0, 8)}`,
    institution_id: institution.id,
    code: input.code.trim().toUpperCase().slice(0, 8),
    name: input.name.trim().slice(0, 100),
    kind: input.kind ?? 'internal_shuttle',
    stops: Array.isArray(input.stops)
      ? input.stops.map((s) => String(s).trim()).filter(Boolean).slice(0, 16)
      : [],
    boardingBuildingId: input.boardingBuildingId ?? 'aiou-gate-1',
    boardingLabel: (input.boardingLabel ?? 'Gate 1 Shuttle Stop').trim().slice(0, 100),
    frequency: (input.frequency ?? 'Every 20 min').trim().slice(0, 60),
    hours: (input.hours ?? '08:00 – 16:30 (Mon – Fri)').trim().slice(0, 60),
    wheelchairLift: Boolean(input.wheelchairLift),
    accessibilityNote: (input.accessibilityNote ?? '').trim().slice(0, 260),
    status: input.status ?? 'operating',
  };
  db.transport.push(created);
  persistDb();
  return created;
}

export function deleteTransportAdmin(institutionId: string, routeId: string): boolean {
  const idx = db.transport.findIndex(
    (t) => t.id === routeId && t.institution_id === institutionId,
  );
  if (idx === -1) return false;
  db.transport.splice(idx, 1);
  persistDb();
  return true;
}

export function createInstitutionDraft(input: {
  id: string;
  name: string;
  shortName: string;
  location: string;
  city: string;
  country: string;
}): Institution | { error: string; status: number } {
  const cleanId = input.id.trim().toLowerCase();
  if (db.institutions.some((i) => i.id === cleanId)) {
    return { error: 'An institution with this identifier already exists.', status: 409 };
  }
  const draft: Institution = {
    id: cleanId,
    name: input.name.trim().slice(0, 120),
    shortName: input.shortName.trim().slice(0, 24),
    location: input.location.trim().slice(0, 120),
    city: input.city.trim().slice(0, 60),
    country: (input.country || 'Pakistan').trim().slice(0, 60),
    status: 'draft_unconfigured',
    isDefault: false,
    mapViewBox: { width: 1120, height: 720 },
    timezone: 'Asia/Karachi',
    emergencyPhone: '',
    facilitationPhone: '',
    website: '',
    notes:
      'Reserved tenant placeholder for future onboarding. No campus map, routes, or gate data have been published; Campus Sector H-8 remains isolated as the active pilot.',
    createdAt: new Date().toISOString(),
  };
  db.institutions.push(draft);
  persistDb();
  return draft;
}

export function deleteInstitutionDraft(institutionId: string): boolean {
  const idx = db.institutions.findIndex(
    (i) => i.id === institutionId && i.status === 'draft_unconfigured' && !i.isDefault,
  );
  if (idx === -1) return false;
  db.institutions.splice(idx, 1);
  persistDb();
  return true;
}

export function getDashboardOverview(institutionId: string): DashboardOverviewPayload | null {
  const institution = getActiveInstitution(institutionId);
  if (!institution) return null;

  const buildings = filterByInstitution(db.buildings, institution.id);
  const nodes = filterByInstitution(db.navNodes, institution.id);
  const edges = filterByInstitution(db.navEdges, institution.id);
  const transport = filterByInstitution(db.transport, institution.id);
  const reports = filterByInstitution(db.reports, institution.id);
  const entries = listGateEntriesAdmin(institution.id);

  const todayKey = new Date().toISOString().slice(0, 10);
  const todayEntries = entries.filter((e) => e.entryTime.slice(0, 10) === todayKey);
  const inside = entries.filter((e) => e.status === 'checked_in');
  const openReportsList = reports
    .filter((r) => r.status === 'open' || r.status === 'in_progress')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Build 7-day gate entry summary combining actual stored records per day with quiet zeros for unlogged past days.
  const dayFormatter = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
  const dailyTraffic = Array.from({ length: 7 }, (_, offset) => {
    const d = new Date(Date.now() - (6 - offset) * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const matching = entries.filter((e) => e.entryTime.slice(0, 10) === key);
    return {
      label: offset === 6 ? 'Today' : dayFormatter.format(d),
      dateKey: key,
      pedestrian: matching.filter((m) => m.arrivalMode === 'pedestrian').length,
      vehicle: matching.filter((m) => m.arrivalMode === 'vehicle').length,
    };
  });

  const nonGateBuildings = buildings.filter((b) => !b.isGate);
  const gates = buildings
    .filter((b) => b.isGate)
    .sort((a, b) => (a.gateNumber ?? 0) - (b.gateNumber ?? 0));

  const gateBreakdown = gates.map((gate) => {
    const gateAll = entries.filter((e) => e.gateId === gate.id);
    const gateInside = gateAll.filter((e) => e.status === 'checked_in');
    return {
      gateId: gate.id,
      code: gate.code,
      gateName: gate.shortLabel || gate.name,
      insideCount: gateInside.length,
      insideVehicles: gateInside.filter((e) => e.arrivalMode === 'vehicle').length,
      totalEntries: gateAll.length,
    };
  });

  const escorts = listEscortRequestsAdmin(institution.id);
  const openEscortList = escorts.filter((e) => e.status === 'pending' || e.status === 'dispatched');
  const activeWatchlistAlerts = inside.filter((e) => Boolean(e.watchlistMatch)).length;
  const overdueVisitors = inside.filter((e) => Boolean(e.isOverdue)).length;

  return {
    institutionId: institution.id,
    visitorsOnCampus: inside.length,
    vehiclesOnCampus: inside.filter((e) => e.arrivalMode === 'vehicle').length,
    entriesToday: todayEntries.length,
    pedestriansToday: todayEntries.filter((e) => e.arrivalMode === 'pedestrian').length,
    vehiclesToday: todayEntries.filter((e) => e.arrivalMode === 'vehicle').length,
    totalBuildings: nonGateBuildings.length,
    stepFreeBuildings: nonGateBuildings.filter((b) => b.accessibility.wheelchairRamp).length,
    elevatorBuildings: nonGateBuildings.filter((b) => b.accessibility.elevator).length,
    openReports: openReportsList.length,
    highSeverityReports: openReportsList.filter((r) => r.severity === 'high').length,
    activeShuttles: transport.filter((t) => t.status !== 'suspended').length,
    pendingEscorts: openEscortList.length,
    activeWatchlistAlerts,
    overdueVisitors,
    dailyTraffic,
    gateBreakdown,
    collectionCounts: {
      buildings: nonGateBuildings.length,
      navNodes: nodes.length,
      navEdges: edges.length,
      gates: gates.length,
      transportRoutes: transport.length,
      reports: reports.length,
      gateEntries: entries.length,
    },
    recentEntries: entries.slice(0, 5),
    openReportsList: openReportsList.slice(0, 4),
    openEscortList: openEscortList.slice(0, 5),
  };
}
