import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DEFAULT_INSTITUTION_ID, REPORT_CATEGORIES } from './src/data/aiouSeed.ts';
import type {
  AdminUser,
  BuildingCategory,
  EscortAssistanceType,
  EscortStatus,
  ReportCategory,
  ReportSeverity,
  ReportStatus,
  StaffRole,
  TransportKind,
  TransportStatus,
  WatchlistMatchType,
  WatchlistSeverity,
} from './src/types/campus.ts';
import {
  escapeCsvCell,
  isValidInstitutionSlug,
  parseDataUrlImage,
  validateEscortRequestInput,
  validateGateEntryInput,
} from './src/utils/validation.ts';
import { askCampusAssistant } from './server/gemini.ts';
import { logServerEvent } from './server/logger.ts';
import {
  authenticateAdmin,
  bootstrapAdmin,
  checkAuthRateLimit,
  checkOutGateEntry,
  checkOutGatePassByReceipt,
  createAccessibilityReport,
  createEscortRequest,
  createGateEntry,
  createInstitutionDraft,
  createStaffAccountAdmin,
  createWatchlistRuleAdmin,
  deleteBuildingAdmin,
  deleteInstitutionDraft,
  deleteTransportAdmin,
  deleteWatchlistRuleAdmin,
  getAuthStatus,
  getDashboardOverview,
  getGatePassByReceipt,
  getPublicCampusPayload,
  listEscortRequestsAdmin,
  listGateEntriesAdmin,
  listGateEntriesAdminForCsv,
  listInstitutions,
  listReportsAdmin,
  listStaffAccountsAdmin,
  listWatchlistRulesAdmin,
  readIdPhotoPath,
  revealGateEntryDocument,
  revokeSessionToken,
  setStaffAccountActiveAdmin,
  toggleWatchlistRuleAdmin,
  updateEscortRequestAdmin,
  updateReportAdmin,
  upsertBuildingAdmin,
  upsertTransportAdmin,
  verifySessionToken,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  staffUser?: AdminUser;
  authToken?: string;
}

const VALID_CATEGORIES = new Set<BuildingCategory>([
  'academic',
  'administration',
  'student_services',
  'gate',
  'amenity',
]);
const VALID_SEVERITIES = new Set<ReportSeverity>(['low', 'medium', 'high']);
const VALID_REPORT_STATUSES = new Set<ReportStatus>(['open', 'in_progress', 'resolved', 'dismissed']);
const VALID_REPORT_CATEGORIES = new Set<string>(REPORT_CATEGORIES);
const VALID_ROLES = new Set(['Student', 'Visitor', 'Faculty', 'Staff']);
const VALID_TRANSPORT_KINDS = new Set<TransportKind>(['internal_shuttle', 'city_point', 'metro_connector']);
const VALID_TRANSPORT_STATUSES = new Set<TransportStatus>(['operating', 'limited', 'suspended']);

const VALID_ESCORT_TYPES = new Set<EscortAssistanceType>([
  'wheelchair_shuttle',
  'visual_guide',
  'medical_priority',
]);
const VALID_ESCORT_STATUSES = new Set<EscortStatus>(['pending', 'dispatched', 'completed', 'cancelled']);

function readQueryString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function readParamString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim() || undefined;
}

function requireStaffAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Staff sign-in is required to access this resource.' });
    return;
  }
  req.staffUser = user;
  req.authToken = token;
  next();
}

function requireAdminOnly(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (req.staffUser?.role !== 'Campus Administrator') {
    res.status(403).json({ error: 'Administrator privileges are required for this action.' });
    return;
  }
  next();
}

async function startServer(): Promise<void> {
  logServerEvent('INFO', 'boot', `Starting AccessMate server (NODE_ENV=${process.env.NODE_ENV || 'development'}, DISABLE_HMR=${process.env.DISABLE_HMR || 'false'})`);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // Lightweight security headers (keep iframe embedding open for AI Studio preview).
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // -------------------------------------------------------------------------
  // Public Campus & Accessibility APIs (strictly active pilot, zero visitor PII)
  // -------------------------------------------------------------------------

  app.get('/api/institutions', (_req, res) => {
    res.json({
      defaultInstitutionId: DEFAULT_INSTITUTION_ID,
      institutions: listInstitutions(false),
    });
  });

  app.get('/api/campus', (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const payload = getPublicCampusPayload(institutionId);
    if (!payload) {
      res.status(404).json({
        error: 'The requested university is not yet configured in AccessMate. University Campus (Sector H-8) is the active pilot campus.',
      });
      return;
    }
    res.json(payload);
  });

  app.post('/api/reports', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const locationLabel = typeof body.locationLabel === 'string' ? body.locationLabel.trim() : '';
    const category = typeof body.category === 'string' ? body.category : '';
    const severity = typeof body.severity === 'string' ? body.severity : 'medium';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const reporterRole = typeof body.reporterRole === 'string' ? body.reporterRole : 'Student';
    const buildingId = typeof body.buildingId === 'string' && body.buildingId.trim() ? body.buildingId.trim() : null;
    const edgeId = typeof body.edgeId === 'string' && body.edgeId.trim() ? body.edgeId.trim() : null;
    const blocksStepFree = body.blocksStepFree === true;

    if (locationLabel.length < 3) {
      res.status(400).json({ error: 'Provide a specific building or walkway location.' });
      return;
    }
    if (!VALID_REPORT_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Select a valid accessibility issue category.' });
      return;
    }
    if (!VALID_SEVERITIES.has(severity as ReportSeverity)) {
      res.status(400).json({ error: 'Select a valid severity level.' });
      return;
    }
    if (description.length < 8) {
      res.status(400).json({ error: 'Describe the barrier in at least 8 characters.' });
      return;
    }

    const created = createAccessibilityReport(institutionId, {
      buildingId,
      edgeId,
      locationLabel,
      category: category as ReportCategory,
      severity: severity as ReportSeverity,
      blocksStepFree,
      description,
      reporterRole: (VALID_ROLES.has(reporterRole) ? reporterRole : 'Student') as 'Student' | 'Visitor' | 'Faculty' | 'Staff',
    });

    if (!created) {
      res.status(404).json({ error: 'Active institution not found.' });
      return;
    }
    res.status(201).json({ report: created });
  });

  // -------------------------------------------------------------------------
  // Public QR Gate Self-Registration API (write-only; returns only own receipt)
  // -------------------------------------------------------------------------

  app.post('/api/gate-entries', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const gateId = typeof body.gateId === 'string' ? body.gateId : '';
    const visitorName = typeof body.visitorName === 'string' ? body.visitorName : '';
    const documentType = body.documentType === 'passport' ? 'passport' : 'cnic';
    const documentNumber = typeof body.documentNumber === 'string' ? body.documentNumber : '';
    const phone = typeof body.phone === 'string' ? body.phone : '';
    const purpose = typeof body.purpose === 'string' ? body.purpose : '';
    const purposeNotes = typeof body.purposeNotes === 'string' ? body.purposeNotes : '';
    const destinationBuildingId = typeof body.destinationBuildingId === 'string' ? body.destinationBuildingId : '';
    const hostName = typeof body.hostName === 'string' ? body.hostName : '';
    const arrivalMode = body.arrivalMode === 'vehicle' ? 'vehicle' : 'pedestrian';
    const vehicleType = typeof body.vehicleType === 'string' ? body.vehicleType : '';
    const vehiclePlate = typeof body.vehiclePlate === 'string' ? body.vehiclePlate : '';
    const vehicleColor = typeof body.vehicleColor === 'string' ? body.vehicleColor : '';
    const idPhotoDataUrl = typeof body.idPhotoDataUrl === 'string' ? body.idPhotoDataUrl : '';

    const parsedPhoto = idPhotoDataUrl ? parseDataUrlImage(idPhotoDataUrl, 2_500_000) : null;
    const errors = validateGateEntryInput({
      visitorName,
      documentType,
      documentNumber,
      phone,
      gateId,
      purpose,
      purposeNotes,
      destinationBuildingId,
      arrivalMode,
      vehicleType,
      vehiclePlate,
      hasIdPhoto: parsedPhoto !== null,
    });

    if (idPhotoDataUrl && !parsedPhoto) {
      errors.hasIdPhoto = 'Upload a valid JPG, PNG, or WebP ID card photo under 2.5 MB.';
    }

    if (Object.keys(errors).length > 0 || !parsedPhoto) {
      res.status(400).json({ error: 'Please fix the highlighted visitor details.', fieldErrors: errors });
      return;
    }

    const result = createGateEntry({
      institutionId,
      gateId,
      visitorName,
      documentType,
      documentNumber,
      phone,
      purpose,
      purposeNotes,
      destinationBuildingId,
      hostName,
      arrivalMode,
      vehicleType,
      vehiclePlate,
      vehicleColor,
      photo: parsedPhoto,
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(201).json({
      entry: result.entry,
      receiptToken: result.receiptToken,
      institutionName: result.institution.name,
      institutionLocation: `${result.institution.location}, ${result.institution.city}`,
    });
  });

  app.get('/api/gate-entries/pass/:passCode', (req, res) => {
    const passCode = readParamString(req.params.passCode).trim();
    const token = readQueryString(req.query.token);
    const found = getGatePassByReceipt(passCode, token);
    if (!found) {
      res.status(404).json({ error: 'Gate pass not found or receipt token is invalid.' });
      return;
    }
    res.json({
      entry: found.entry,
      institutionName: found.institution.name,
      institutionLocation: `${found.institution.location}, ${found.institution.city}`,
    });
  });

  app.post('/api/gate-entries/pass/:passCode/checkout', (req, res) => {
    const passCode = readParamString(req.params.passCode).trim();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const token =
      typeof body.token === 'string' && body.token.trim()
        ? body.token.trim()
        : readQueryString(req.query.token);
    const actor =
      typeof body.checkedOutBy === 'string' && body.checkedOutBy.trim()
        ? body.checkedOutBy.trim()
        : 'Visitor QR Checkout';

    if (!token) {
      res.status(400).json({ error: 'Receipt verification token is required to check out this QR pass.' });
      return;
    }

    const updated = checkOutGatePassByReceipt(passCode, token, actor);
    if (!updated) {
      res.status(404).json({ error: 'Gate pass not found or receipt token is invalid.' });
      return;
    }

    res.json({
      entry: updated.entry,
      institutionName: updated.institution.name,
      institutionLocation: `${updated.institution.location}, ${updated.institution.city}`,
      alreadyCheckedOut: updated.alreadyCheckedOut,
    });
  });

  app.post('/api/escort-requests', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const requesterName = typeof body.requesterName === 'string' ? body.requesterName : '';
    const phone = typeof body.phone === 'string' ? body.phone : '';
    const pickupBuildingId = typeof body.pickupBuildingId === 'string' ? body.pickupBuildingId : '';
    const destinationBuildingId = typeof body.destinationBuildingId === 'string' ? body.destinationBuildingId : '';
    const assistanceType =
      typeof body.assistanceType === 'string' && VALID_ESCORT_TYPES.has(body.assistanceType as EscortAssistanceType)
        ? (body.assistanceType as EscortAssistanceType)
        : 'wheelchair_shuttle';
    const notes = typeof body.notes === 'string' ? body.notes : '';

    const fieldErrors = validateEscortRequestInput({
      requesterName,
      phone,
      pickupBuildingId,
      destinationBuildingId,
      assistanceType,
    });
    if (Object.keys(fieldErrors).length > 0) {
      res.status(400).json({ error: 'Please complete the escort request fields.', fieldErrors });
      return;
    }

    const result = createEscortRequest(institutionId, {
      requesterName,
      phone,
      pickupBuildingId,
      destinationBuildingId,
      assistanceType,
      notes,
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ request: result });
  });

  // -------------------------------------------------------------------------
  // Server-Side Gemini AI Campus Assistant API
  // -------------------------------------------------------------------------

  app.post('/api/assistant', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const question = typeof body.question === 'string' ? body.question.trim() : '';

    if (question.length < 2 || question.length > 400) {
      res.status(400).json({ error: 'Enter a question between 2 and 400 characters.' });
      return;
    }

    const campus = getPublicCampusPayload(institutionId);
    if (!campus) {
      res.status(404).json({ error: 'Active institution not found.' });
      return;
    }

    try {
      const reply = await askCampusAssistant(question, campus);
      res.json(reply);
    } catch (err) {
      const errorObj = err as Error & { statusCode?: number; status?: number };
      const status =
        typeof errorObj.statusCode === 'number'
          ? errorObj.statusCode
          : typeof errorObj.status === 'number' && errorObj.status >= 400 && errorObj.status < 600
            ? errorObj.status
            : 502;
      const msg =
        status === 400 || status === 403
          ? 'The Gemini API key was rejected. Check the key configured in Settings > Secrets.'
          : status === 429
            ? 'The Gemini API quota was reached. Try again later or verify billing in Settings > Secrets.'
            : errorObj.message || 'Unable to reach the campus AI assistant right now.';
      res.status(status).json({ error: msg });
    }
  });

  // -------------------------------------------------------------------------
  // Staff Authentication Routes (in-memory Bearer sessions, scrypt hashing)
  // -------------------------------------------------------------------------

  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthStatus());
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    if (!checkAuthRateLimit(req.ip ?? 'local')) {
      res.status(429).json({ error: 'Too many authentication attempts. Try again shortly.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name : '';
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = bootstrapAdmin(name, email, password);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.post('/api/auth/login', (req, res) => {
    if (!checkAuthRateLimit(req.ip ?? 'local')) {
      res.status(429).json({ error: 'Too many sign-in attempts. Try again shortly.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = authenticateAdmin(email, password);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeSessionToken(extractBearerToken(req));
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireStaffAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.staffUser });
  });

  // -------------------------------------------------------------------------
  // Protected Campus Data Management & Security Gate Register APIs
  // -------------------------------------------------------------------------

  app.get('/api/admin/overview', requireStaffAuth, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const overview = getDashboardOverview(institutionId);
    if (!overview) {
      res.status(404).json({ error: 'Active institution not found.' });
      return;
    }
    res.json(overview);
  });

  app.get('/api/admin/gate-entries', requireStaffAuth, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    res.json({ entries: listGateEntriesAdmin(institutionId) });
  });

  app.get('/api/admin/gate-entries/export', requireStaffAuth, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const rows = listGateEntriesAdminForCsv(institutionId);
    const header = [
      'Pass Code',
      'Institution ID',
      'Status',
      'Gate',
      'Visitor Name',
      'Document Type',
      'Masked Document Number',
      'Phone',
      'Purpose',
      'Purpose Notes',
      'Destination',
      'Host / Office',
      'Arrival Mode',
      'Vehicle Type',
      'Vehicle Number Plate',
      'Vehicle Color',
      'Entry Time',
      'Exit Time',
      'Checked Out By',
    ];
    const lines = [
      header.map(escapeCsvCell).join(','),
      ...rows.map((r) =>
        [
          r.passCode,
          r.institution_id,
          r.status === 'checked_in' ? 'On Campus' : 'Checked Out',
          r.gateName,
          r.visitorName,
          r.documentType.toUpperCase(),
          r.documentMasked,
          r.phone,
          r.purpose,
          r.purposeNotes,
          r.destinationName,
          r.hostName,
          r.arrivalMode === 'vehicle' ? 'Vehicle' : 'On Foot',
          r.vehicleType,
          r.vehiclePlate,
          r.vehicleColor,
          r.entryTime,
          r.exitTime ?? '',
          r.checkedOutBy ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];
    const safeSlug = institutionId.replace(/[^a-z0-9-]/gi, '') || 'campus';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}-gate-register.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(lines.join('\r\n'));
  });

  app.get('/api/admin/gate-entries/:id/photo', requireStaffAuth, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const entryId = readParamString(req.params.id);
    const asset = readIdPhotoPath(institutionId, entryId);
    if (!asset) {
      res.status(404).json({ error: 'ID photo not found for this visitor record.' });
      return;
    }
    res.setHeader('Content-Type', asset.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(asset.filePath);
  });

  app.post('/api/admin/gate-entries/:id/reveal', requireStaffAuth, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const revealed = revealGateEntryDocument(institutionId, readParamString(req.params.id));
    if (!revealed) {
      res.status(404).json({ error: 'Visitor entry not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(revealed);
  });

  app.post('/api/admin/gate-entries/:id/checkout', requireStaffAuth, (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const updated = checkOutGateEntry(
      institutionId,
      readParamString(req.params.id),
      req.staffUser?.name ?? 'Gate Staff',
    );
    if (!updated) {
      res.status(404).json({ error: 'Visitor entry not found.' });
      return;
    }
    res.json({ entry: updated });
  });

  app.post('/api/admin/buildings', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const category = typeof body.category === 'string' && VALID_CATEGORIES.has(body.category as BuildingCategory)
      ? (body.category as BuildingCategory)
      : 'academic';

    if (name.length < 2 || code.length < 2) {
      res.status(400).json({ error: 'Building name and short code (2+ characters) are required.' });
      return;
    }

    const created = upsertBuildingAdmin(institutionId, { ...body, name, code, category });
    if (!created) {
      res.status(404).json({ error: 'Active institution not found.' });
      return;
    }
    res.status(201).json({ building: created });
  });

  app.put('/api/admin/buildings/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (name.length < 2 || code.length < 2) {
      res.status(400).json({ error: 'Building name and short code are required.' });
      return;
    }
    const category =
      typeof body.category === 'string' && VALID_CATEGORIES.has(body.category as BuildingCategory)
        ? (body.category as BuildingCategory)
        : undefined;

    const updated = upsertBuildingAdmin(
      institutionId,
      { ...body, name, code, ...(category ? { category } : {}) },
      readParamString(req.params.id),
    );
    if (!updated) {
      res.status(404).json({ error: 'Building not found.' });
      return;
    }
    res.json({ building: updated });
  });

  app.delete('/api/admin/buildings/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const removed = deleteBuildingAdmin(institutionId, readParamString(req.params.id));
    if (!removed) {
      res.status(400).json({ error: 'Building could not be removed (Gate 1 is locked as the default checkpoint).' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/reports', requireStaffAuth, requireAdminOnly, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    res.json({ reports: listReportsAdmin(institutionId) });
  });

  app.patch('/api/admin/reports/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const status =
      typeof body.status === 'string' && VALID_REPORT_STATUSES.has(body.status as ReportStatus)
        ? (body.status as ReportStatus)
        : undefined;
    const severity =
      typeof body.severity === 'string' && VALID_SEVERITIES.has(body.severity as ReportSeverity)
        ? (body.severity as ReportSeverity)
        : undefined;
    const adminNote = typeof body.adminNote === 'string' ? body.adminNote : undefined;
    const blocksStepFree = typeof body.blocksStepFree === 'boolean' ? body.blocksStepFree : undefined;

    const updated = updateReportAdmin(institutionId, readParamString(req.params.id), {
      status,
      severity,
      adminNote,
      blocksStepFree,
    });
    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report: updated });
  });

  app.post('/api/admin/transport', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (code.length < 1 || name.length < 3) {
      res.status(400).json({ error: 'Route code and name are required.' });
      return;
    }
    const kind =
      typeof body.kind === 'string' && VALID_TRANSPORT_KINDS.has(body.kind as TransportKind)
        ? (body.kind as TransportKind)
        : 'internal_shuttle';
    const status =
      typeof body.status === 'string' && VALID_TRANSPORT_STATUSES.has(body.status as TransportStatus)
        ? (body.status as TransportStatus)
        : 'operating';
    const created = upsertTransportAdmin(institutionId, { ...body, code, name, kind, status });
    if (!created) {
      res.status(404).json({ error: 'Active institution not found.' });
      return;
    }
    res.status(201).json({ route: created });
  });

  app.put('/api/admin/transport/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (code.length < 1 || name.length < 3) {
      res.status(400).json({ error: 'Route code and name are required.' });
      return;
    }
    const kind =
      typeof body.kind === 'string' && VALID_TRANSPORT_KINDS.has(body.kind as TransportKind)
        ? (body.kind as TransportKind)
        : undefined;
    const status =
      typeof body.status === 'string' && VALID_TRANSPORT_STATUSES.has(body.status as TransportStatus)
        ? (body.status as TransportStatus)
        : undefined;
    const updated = upsertTransportAdmin(
      institutionId,
      { ...body, code, name, ...(kind ? { kind } : {}), ...(status ? { status } : {}) },
      readParamString(req.params.id),
    );
    if (!updated) {
      res.status(404).json({ error: 'Transport route not found.' });
      return;
    }
    res.json({ route: updated });
  });

  app.delete('/api/admin/transport/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const ok = deleteTransportAdmin(institutionId, readParamString(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Transport route not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/institutions', requireStaffAuth, requireAdminOnly, (_req, res) => {
    res.json({ institutions: listInstitutions(true) });
  });

  app.post('/api/admin/institutions/draft', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id.trim().toLowerCase() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const shortName = typeof body.shortName === 'string' ? body.shortName.trim() : '';
    const location = typeof body.location === 'string' ? body.location.trim() : '';
    const city = typeof body.city === 'string' ? body.city.trim() : '';
    const country = typeof body.country === 'string' ? body.country.trim() : 'Pakistan';

    if (!isValidInstitutionSlug(id)) {
      res.status(400).json({ error: 'Use a lowercase hyphenated institution_id (e.g., future-campus-city).' });
      return;
    }
    if (name.length < 3 || shortName.length < 2 || city.length < 2) {
      res.status(400).json({ error: 'Institution name, short code, and city are required.' });
      return;
    }

    const result = createInstitutionDraft({ id, name, shortName, location, city, country });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ institution: result });
  });

  app.delete('/api/admin/institutions/draft/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const ok = deleteInstitutionDraft(readParamString(req.params.id));
    if (!ok) {
      res.status(400).json({ error: 'Only unconfigured future campus drafts can be removed.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/escort-requests', requireStaffAuth, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    res.json({ requests: listEscortRequestsAdmin(institutionId) });
  });

  app.patch('/api/admin/escort-requests/:id', requireStaffAuth, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const status =
      typeof body.status === 'string' && VALID_ESCORT_STATUSES.has(body.status as EscortStatus)
        ? (body.status as EscortStatus)
        : undefined;
    const assignedUnit = typeof body.assignedUnit === 'string' ? body.assignedUnit : undefined;
    const staffNote = typeof body.staffNote === 'string' ? body.staffNote : undefined;

    const updated = updateEscortRequestAdmin(institutionId, readParamString(req.params.id), {
      status,
      assignedUnit,
      staffNote,
    });
    if (!updated) {
      res.status(404).json({ error: 'Escort request not found.' });
      return;
    }
    res.json({ request: updated });
  });

  app.get('/api/admin/watchlist', requireStaffAuth, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    res.json({ rules: listWatchlistRulesAdmin(institutionId) });
  });

  app.post('/api/admin/watchlist', requireStaffAuth, requireAdminOnly, (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const matchType: WatchlistMatchType = body.matchType === 'document' ? 'document' : 'plate';
    const pattern = typeof body.pattern === 'string' ? body.pattern : '';
    const severity: WatchlistSeverity = body.severity === 'restrict' ? 'restrict' : 'advisory';
    const reason = typeof body.reason === 'string' ? body.reason : '';

    const result = createWatchlistRuleAdmin(institutionId, {
      matchType,
      pattern,
      severity,
      reason,
      createdBy: req.staffUser?.name ?? 'Campus Admin',
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ rule: result });
  });

  app.patch('/api/admin/watchlist/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const institutionId = typeof body.institution_id === 'string' ? body.institution_id : DEFAULT_INSTITUTION_ID;
    const active = body.active !== false;
    const updated = toggleWatchlistRuleAdmin(institutionId, readParamString(req.params.id), active);
    if (!updated) {
      res.status(404).json({ error: 'Watchlist rule not found.' });
      return;
    }
    res.json({ rule: updated });
  });

  app.delete('/api/admin/watchlist/:id', requireStaffAuth, requireAdminOnly, (req, res) => {
    const institutionId = readQueryString(req.query.institution_id, DEFAULT_INSTITUTION_ID);
    const ok = deleteWatchlistRuleAdmin(institutionId, readParamString(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Watchlist rule not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/staff', requireStaffAuth, requireAdminOnly, (_req, res) => {
    res.json({ staff: listStaffAccountsAdmin() });
  });

  app.post('/api/admin/staff', requireStaffAuth, requireAdminOnly, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name : '';
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role: StaffRole =
      body.role === 'Gate Operator' ? 'Gate Operator' : 'Campus Administrator';

    const result = createStaffAccountAdmin({ name, email, role, password });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ staff: result });
  });

  app.patch('/api/admin/staff/:id', requireStaffAuth, requireAdminOnly, (req: AuthenticatedRequest, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const active = Boolean(body.active);
    const result = setStaffAccountActiveAdmin(readParamString(req.params.id), active, req.staffUser?.id);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ staff: result });
  });

  // Catch unknown API routes cleanly before SPA fallback.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // -------------------------------------------------------------------------
  // Vite middleware (dev) or static bundle (production)
  // -------------------------------------------------------------------------

  const cliPortIdx = process.argv.findIndex((a) => a === '--port' || a.startsWith('--port='));
  let cliPort: number | undefined;
  if (cliPortIdx !== -1) {
    const arg = process.argv[cliPortIdx];
    const rawPort = arg.includes('=') ? arg.split('=')[1] : process.argv[cliPortIdx + 1];
    const parsed = Number(rawPort);
    if (Number.isFinite(parsed) && parsed > 0) cliPort = parsed;
  }

  const cliHostIdx = process.argv.findIndex((a) => a === '--host' || a.startsWith('--host='));
  let host = '0.0.0.0';
  if (cliHostIdx !== -1) {
    const arg = process.argv[cliHostIdx];
    const rawHost = arg.includes('=') ? arg.split('=')[1] : process.argv[cliHostIdx + 1];
    if (rawHost && !rawHost.startsWith('--')) host = rawHost;
  }

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  const safeEnvPort =
    Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort ? envPort : undefined;
  const PORT =
    cliPort ||
    safeEnvPort ||
    (Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  const httpServer = http.createServer(app);
  const disableHmr = process.env.DISABLE_HMR === 'true';
  let viteServer: { close: () => Promise<void>; middlewares: express.RequestHandler } | null = null;

  if (!isProd) {
    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            allowedHosts: true,
            hmr: disableHmr ? false : { server: httpServer },
            ws: disableHmr ? false : { server: httpServer },
          },
          appType: 'spa',
        }),
      )
      .then((server) => {
        viteServer = server;
        return server;
      });

    vitePromise.catch((err) => {
      logServerEvent('ERROR', 'vite', 'Failed to initialize Vite dev middleware', err);
      console.error('Failed to initialize Vite dev middleware:', err);
    });

    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    logServerEvent('ERROR', 'http', `Unhandled error on ${req.method} ${req.originalUrl}`, err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  const shutdown = (signal = 'SIGTERM') => {
    logServerEvent('INFO', 'process', `Received ${signal}; closing AccessMate server`);
    httpServer.closeAllConnections?.();
    httpServer.close(() => {
      if (viteServer) {
        viteServer
          .close()
          .catch((err) => logServerEvent('WARN', 'vite', 'Vite close error during shutdown', err))
          .finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 500).unref();
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  httpServer.on('error', (err) => {
    logServerEvent('FATAL', 'boot', `HTTP server error binding ${host}:${PORT}`, err);
    console.error('HTTP server failed:', err);
    process.exit(1);
  });

  httpServer.listen(PORT, host, () => {
    logServerEvent('INFO', 'boot', `AccessMate listening on http://${host}:${PORT}`);
    console.log(`AccessMate listening on http://${host}:${PORT}`);
  });
}

process.on('uncaughtException', (err) => {
  logServerEvent('FATAL', 'process', 'Uncaught exception in server process', err);
  console.error('Uncaught exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logServerEvent('ERROR', 'process', 'Unhandled promise rejection in server process', reason);
  console.error('Unhandled rejection:', reason);
});

startServer().catch((err) => {
  logServerEvent('FATAL', 'boot', 'Fatal startup failure in startServer()', err);
  console.error('Fatal startup error:', err);
  process.exit(1);
});
