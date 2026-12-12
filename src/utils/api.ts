import type {
  AccessibilityReport,
  AdminUser,
  AssistantResponsePayload,
  AuthStatusPayload,
  Building,
  DashboardOverviewPayload,
  EscortAssistanceType,
  EscortRequest,
  GateEntryPublic,
  GatePassReceipt,
  Institution,
  PublicCampusPayload,
  StaffAccountPublic,
  StaffRole,
  TransportRoute,
  WatchlistMatchType,
  WatchlistRulePublic,
  WatchlistSeverity,
} from '../types/campus';
import {
  staticBootstrapAdminAccount,
  staticCheckoutAdminGateEntry,
  staticCheckoutGatePassByReceipt,
  staticCreateAdminInstitutionDraft,
  staticCreateAdminStaff,
  staticCreateAdminWatchlistRule,
  staticDeleteAdminWatchlistRule,
  staticDownloadGateRegisterCsv,
  staticFetchAdminEscortRequests,
  staticFetchAdminGateEntries,
  staticFetchAdminGateEntryPhotoBlob,
  staticFetchAdminInstitutions,
  staticFetchAdminOverview,
  staticFetchAdminReports,
  staticFetchAdminStaff,
  staticFetchAdminWatchlist,
  staticFetchAuthStatus,
  staticFetchGatePassByReceipt,
  staticFetchPublicCampus,
  staticLoginAdminAccount,
  staticLogoutAdminAccount,
  staticPatchAdminEscortRequest,
  staticPatchAdminReport,
  staticPatchAdminStaffStatus,
  staticPatchAdminWatchlistRule,
  staticQueryCampusAssistant,
  staticRemoveAdminBuilding,
  staticRemoveAdminInstitutionDraft,
  staticRemoveAdminTransport,
  staticRevealAdminGateEntryDocument,
  staticSaveAdminBuilding,
  staticSaveAdminTransport,
  staticSubmitAccessibilityReport,
  staticSubmitEscortRequest,
  staticSubmitGateEntry,
} from './staticFallbackApi';

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

class StaticHostUnavailableError extends Error {
  constructor() {
    super('Backend API unavailable on static host.');
  }
}

let staticHostDetected = false;

async function withStaticFallback<T>(
  apiCall: () => Promise<T>,
  fallbackCall: () => Promise<T>,
): Promise<T> {
  if (staticHostDetected) {
    try {
      return await fallbackCall();
    } catch (err) {
      if (err instanceof Error && 'status' in err) {
        const typed = err as Error & { status: number; fieldErrors?: Record<string, string> };
        throw new ApiError(typed.message, typed.status, typed.fieldErrors);
      }
      throw err;
    }
  }

  try {
    return await apiCall();
  } catch (err) {
    if (err instanceof StaticHostUnavailableError) {
      staticHostDetected = true;
      try {
        return await fallbackCall();
      } catch (fbErr) {
        if (fbErr instanceof Error && 'status' in fbErr) {
          const typed = fbErr as Error & { status: number; fieldErrors?: Record<string, string> };
          throw new ApiError(typed.message, typed.status, typed.fieldErrors);
        }
        throw fbErr;
      }
    }
    throw err;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  authToken?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new StaticHostUnavailableError();
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  const text = await response.text();

  // Static hosts (e.g. Netlify SPA rewrite) return text/html for /api/* instead of JSON.
  if (
    contentType.includes('text/html') ||
    (text.trimStart().startsWith('<') && !contentType.includes('application/json'))
  ) {
    throw new StaticHostUnavailableError();
  }

  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      if (!contentType.includes('application/json')) {
        throw new StaticHostUnavailableError();
      }
      data = { error: text };
    }
  }

  if (!response.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${response.status}).`,
      response.status,
      data.fieldErrors && typeof data.fieldErrors === 'object'
        ? (data.fieldErrors as Record<string, string>)
        : undefined,
    );
  }
  return data as T;
}

export function fetchPublicCampus(institutionId: string): Promise<PublicCampusPayload> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () => requestJson<PublicCampusPayload>(`/api/campus?${params.toString()}`),
    () => staticFetchPublicCampus(institutionId),
  );
}

export function submitAccessibilityReport(payload: {
  institution_id: string;
  buildingId: string | null;
  edgeId: string | null;
  locationLabel: string;
  category: string;
  severity: 'low' | 'medium' | 'high';
  blocksStepFree: boolean;
  description: string;
  reporterRole: 'Student' | 'Visitor' | 'Faculty' | 'Staff';
}): Promise<{ report: AccessibilityReport }> {
  return withStaticFallback(
    () =>
      requestJson('/api/reports', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => staticSubmitAccessibilityReport(payload),
  );
}

export function submitGateEntry(payload: {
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
  return withStaticFallback(
    () =>
      requestJson<GatePassReceipt>('/api/gate-entries', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => staticSubmitGateEntry(payload),
  );
}

export function fetchGatePassByReceipt(
  passCode: string,
  receiptToken: string,
): Promise<Omit<GatePassReceipt, 'receiptToken'>> {
  const params = new URLSearchParams({ token: receiptToken });
  return withStaticFallback(
    () => requestJson(`/api/gate-entries/pass/${encodeURIComponent(passCode)}?${params.toString()}`),
    () => staticFetchGatePassByReceipt(passCode, receiptToken),
  );
}

export function checkoutGatePassByReceipt(
  passCode: string,
  receiptToken: string,
  checkedOutBy = 'Visitor QR Checkout',
): Promise<Omit<GatePassReceipt, 'receiptToken'> & { alreadyCheckedOut?: boolean }> {
  return withStaticFallback(
    () =>
      requestJson(`/api/gate-entries/pass/${encodeURIComponent(passCode)}/checkout`, {
        method: 'POST',
        body: JSON.stringify({ token: receiptToken, checkedOutBy }),
      }),
    () => staticCheckoutGatePassByReceipt(passCode, receiptToken, checkedOutBy),
  );
}

export function queryCampusAssistant(
  institutionId: string,
  question: string,
): Promise<AssistantResponsePayload> {
  return withStaticFallback(
    () =>
      requestJson<AssistantResponsePayload>('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({ institution_id: institutionId, question }),
      }),
    () => staticQueryCampusAssistant(institutionId, question),
  );
}

export function fetchAuthStatus(): Promise<AuthStatusPayload> {
  return withStaticFallback(
    () => requestJson<AuthStatusPayload>('/api/auth/status'),
    () => staticFetchAuthStatus(),
  );
}

export function bootstrapAdminAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  return withStaticFallback(
    () =>
      requestJson('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => staticBootstrapAdminAccount(payload),
  );
}

export function loginAdminAccount(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  return withStaticFallback(
    () =>
      requestJson('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => staticLoginAdminAccount(payload),
  );
}

export function logoutAdminAccount(token: string): Promise<{ ok: boolean }> {
  return withStaticFallback(
    () => requestJson('/api/auth/logout', { method: 'POST' }, token),
    () => staticLogoutAdminAccount(token),
  );
}

export function fetchAdminOverview(
  institutionId: string,
  token: string,
): Promise<DashboardOverviewPayload> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () => requestJson(`/api/admin/overview?${params.toString()}`, {}, token),
    () => staticFetchAdminOverview(institutionId, token),
  );
}

export function fetchAdminGateEntries(
  institutionId: string,
  token: string,
): Promise<{ entries: GateEntryPublic[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () => requestJson(`/api/admin/gate-entries?${params.toString()}`, {}, token),
    () => staticFetchAdminGateEntries(institutionId, token),
  );
}

export async function fetchAdminGateEntryPhotoBlob(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<string> {
  return withStaticFallback(
    async () => {
      const params = new URLSearchParams({ institution_id: institutionId });
      let response: Response;
      try {
        response = await fetch(
          `/api/admin/gate-entries/${encodeURIComponent(entryId)}/photo?${params.toString()}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
      } catch {
        throw new StaticHostUnavailableError();
      }
      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw new StaticHostUnavailableError();
      }
      if (!response.ok) {
        throw new ApiError('Unable to load visitor ID image.', response.status);
      }
      const blob = await response.blob();
      return URL.createObjectURL(blob);
    },
    () => staticFetchAdminGateEntryPhotoBlob(institutionId, entryId, token),
  );
}

export function revealAdminGateEntryDocument(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<{ documentNumber: string; documentType: 'cnic' | 'passport'; lastRevealedAt: string }> {
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/gate-entries/${encodeURIComponent(entryId)}/reveal`,
        { method: 'POST', body: JSON.stringify({ institution_id: institutionId }) },
        token,
      ),
    () => staticRevealAdminGateEntryDocument(institutionId, entryId, token),
  );
}

export function checkoutAdminGateEntry(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<{ entry: GateEntryPublic }> {
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/gate-entries/${encodeURIComponent(entryId)}/checkout`,
        { method: 'POST', body: JSON.stringify({ institution_id: institutionId }) },
        token,
      ),
    () => staticCheckoutAdminGateEntry(institutionId, entryId, token),
  );
}

export async function downloadGateRegisterCsv(institutionId: string, token: string): Promise<void> {
  return withStaticFallback(
    async () => {
      const params = new URLSearchParams({ institution_id: institutionId });
      let response: Response;
      try {
        response = await fetch(`/api/admin/gate-entries/export?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        throw new StaticHostUnavailableError();
      }
      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw new StaticHostUnavailableError();
      }
      if (!response.ok) {
        throw new ApiError('Failed to export gate register.', response.status);
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `${institutionId}-gate-register.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    },
    () => staticDownloadGateRegisterCsv(institutionId, token),
  );
}

export function saveAdminBuilding(
  institutionId: string,
  building: Partial<Building> & { name: string; code: string },
  token: string,
  existingId?: string,
): Promise<{ building: Building }> {
  const url = existingId
    ? `/api/admin/buildings/${encodeURIComponent(existingId)}`
    : '/api/admin/buildings';
  return withStaticFallback(
    () =>
      requestJson(
        url,
        {
          method: existingId ? 'PUT' : 'POST',
          body: JSON.stringify({ ...building, institution_id: institutionId }),
        },
        token,
      ),
    () => staticSaveAdminBuilding(institutionId, building, token, existingId),
  );
}

export function removeAdminBuilding(
  institutionId: string,
  buildingId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/buildings/${encodeURIComponent(buildingId)}?${params.toString()}`,
        { method: 'DELETE' },
        token,
      ),
    () => staticRemoveAdminBuilding(institutionId, buildingId, token),
  );
}

export function fetchAdminReports(
  institutionId: string,
  token: string,
): Promise<{ reports: AccessibilityReport[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () => requestJson(`/api/admin/reports?${params.toString()}`, {}, token),
    () => staticFetchAdminReports(institutionId, token),
  );
}

export function patchAdminReport(
  institutionId: string,
  reportId: string,
  patch: Partial<Pick<AccessibilityReport, 'status' | 'adminNote' | 'blocksStepFree' | 'severity'>>,
  token: string,
): Promise<{ report: AccessibilityReport }> {
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/reports/${encodeURIComponent(reportId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ ...patch, institution_id: institutionId }),
        },
        token,
      ),
    () => staticPatchAdminReport(institutionId, reportId, patch, token),
  );
}

export function saveAdminTransport(
  institutionId: string,
  route: Partial<TransportRoute> & { code: string; name: string },
  token: string,
  existingId?: string,
): Promise<{ route: TransportRoute }> {
  const url = existingId
    ? `/api/admin/transport/${encodeURIComponent(existingId)}`
    : '/api/admin/transport';
  return withStaticFallback(
    () =>
      requestJson(
        url,
        {
          method: existingId ? 'PUT' : 'POST',
          body: JSON.stringify({ ...route, institution_id: institutionId }),
        },
        token,
      ),
    () => staticSaveAdminTransport(institutionId, route, token, existingId),
  );
}

export function removeAdminTransport(
  institutionId: string,
  routeId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/transport/${encodeURIComponent(routeId)}?${params.toString()}`,
        { method: 'DELETE' },
        token,
      ),
    () => staticRemoveAdminTransport(institutionId, routeId, token),
  );
}

export function fetchAdminInstitutions(token: string): Promise<{ institutions: Institution[] }> {
  return withStaticFallback(
    () => requestJson('/api/admin/institutions', {}, token),
    () => staticFetchAdminInstitutions(token),
  );
}

export function createAdminInstitutionDraft(
  payload: {
    id: string;
    name: string;
    shortName: string;
    location: string;
    city: string;
    country: string;
  },
  token: string,
): Promise<{ institution: Institution }> {
  return withStaticFallback(
    () =>
      requestJson(
        '/api/admin/institutions/draft',
        { method: 'POST', body: JSON.stringify(payload) },
        token,
      ),
    () => staticCreateAdminInstitutionDraft(payload, token),
  );
}

export function removeAdminInstitutionDraft(id: string, token: string): Promise<{ ok: boolean }> {
  return withStaticFallback(
    () => requestJson(`/api/admin/institutions/draft/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),
    () => staticRemoveAdminInstitutionDraft(id, token),
  );
}

export function submitEscortRequest(payload: {
  institution_id: string;
  requesterName: string;
  phone: string;
  pickupBuildingId: string;
  destinationBuildingId: string;
  assistanceType: EscortAssistanceType;
  notes: string;
}): Promise<{ request: EscortRequest }> {
  return withStaticFallback(
    () =>
      requestJson('/api/escort-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    () => staticSubmitEscortRequest(payload),
  );
}

export function fetchAdminEscortRequests(
  institutionId: string,
  token: string,
): Promise<{ requests: EscortRequest[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () => requestJson(`/api/admin/escort-requests?${params.toString()}`, {}, token),
    () => staticFetchAdminEscortRequests(institutionId, token),
  );
}

export function patchAdminEscortRequest(
  institutionId: string,
  escortId: string,
  patch: Partial<Pick<EscortRequest, 'status' | 'assignedUnit' | 'staffNote'>>,
  token: string,
): Promise<{ request: EscortRequest }> {
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/escort-requests/${encodeURIComponent(escortId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ ...patch, institution_id: institutionId }),
        },
        token,
      ),
    () => staticPatchAdminEscortRequest(institutionId, escortId, patch, token),
  );
}

export function fetchAdminWatchlist(
  institutionId: string,
  token: string,
): Promise<{ rules: WatchlistRulePublic[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () => requestJson(`/api/admin/watchlist?${params.toString()}`, {}, token),
    () => staticFetchAdminWatchlist(institutionId, token),
  );
}

export function createAdminWatchlistRule(
  institutionId: string,
  payload: {
    matchType: WatchlistMatchType;
    pattern: string;
    severity: WatchlistSeverity;
    reason: string;
  },
  token: string,
): Promise<{ rule: WatchlistRulePublic }> {
  return withStaticFallback(
    () =>
      requestJson(
        '/api/admin/watchlist',
        {
          method: 'POST',
          body: JSON.stringify({ ...payload, institution_id: institutionId }),
        },
        token,
      ),
    () => staticCreateAdminWatchlistRule(institutionId, payload, token),
  );
}

export function patchAdminWatchlistRule(
  institutionId: string,
  ruleId: string,
  active: boolean,
  token: string,
): Promise<{ rule: WatchlistRulePublic }> {
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/watchlist/${encodeURIComponent(ruleId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ active, institution_id: institutionId }),
        },
        token,
      ),
    () => staticPatchAdminWatchlistRule(institutionId, ruleId, active, token),
  );
}

export function deleteAdminWatchlistRule(
  institutionId: string,
  ruleId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/watchlist/${encodeURIComponent(ruleId)}?${params.toString()}`,
        { method: 'DELETE' },
        token,
      ),
    () => staticDeleteAdminWatchlistRule(institutionId, ruleId, token),
  );
}

export function fetchAdminStaff(token: string): Promise<{ staff: StaffAccountPublic[] }> {
  return withStaticFallback(
    () => requestJson('/api/admin/staff', {}, token),
    () => staticFetchAdminStaff(token),
  );
}

export function createAdminStaff(
  payload: { name: string; email: string; role: StaffRole; password: string },
  token: string,
): Promise<{ staff: StaffAccountPublic }> {
  return withStaticFallback(
    () =>
      requestJson(
        '/api/admin/staff',
        { method: 'POST', body: JSON.stringify(payload) },
        token,
      ),
    () => staticCreateAdminStaff(payload, token),
  );
}

export function patchAdminStaffStatus(
  staffId: string,
  active: boolean,
  token: string,
): Promise<{ staff: StaffAccountPublic }> {
  return withStaticFallback(
    () =>
      requestJson(
        `/api/admin/staff/${encodeURIComponent(staffId)}`,
        { method: 'PATCH', body: JSON.stringify({ active }) },
        token,
      ),
    () => staticPatchAdminStaffStatus(staffId, active, token),
  );
}
