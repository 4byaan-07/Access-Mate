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

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status: number, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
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

  const response = await fetch(url, { ...options, headers });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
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
  return requestJson<PublicCampusPayload>(`/api/campus?${params.toString()}`);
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
  return requestJson('/api/reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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
  return requestJson<GatePassReceipt>('/api/gate-entries', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchGatePassByReceipt(
  passCode: string,
  receiptToken: string,
): Promise<Omit<GatePassReceipt, 'receiptToken'>> {
  const params = new URLSearchParams({ token: receiptToken });
  return requestJson(`/api/gate-entries/pass/${encodeURIComponent(passCode)}?${params.toString()}`);
}

export function checkoutGatePassByReceipt(
  passCode: string,
  receiptToken: string,
  checkedOutBy = 'Visitor QR Checkout',
): Promise<Omit<GatePassReceipt, 'receiptToken'> & { alreadyCheckedOut?: boolean }> {
  return requestJson(
    `/api/gate-entries/pass/${encodeURIComponent(passCode)}/checkout`,
    {
      method: 'POST',
      body: JSON.stringify({ token: receiptToken, checkedOutBy }),
    },
  );
}

export function queryCampusAssistant(
  institutionId: string,
  question: string,
): Promise<AssistantResponsePayload> {
  return requestJson<AssistantResponsePayload>('/api/assistant', {
    method: 'POST',
    body: JSON.stringify({ institution_id: institutionId, question }),
  });
}

export function fetchAuthStatus(): Promise<AuthStatusPayload> {
  return requestJson<AuthStatusPayload>('/api/auth/status');
}

export function bootstrapAdminAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  return requestJson('/api/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAdminAccount(payload: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  return requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutAdminAccount(token: string): Promise<{ ok: boolean }> {
  return requestJson('/api/auth/logout', { method: 'POST' }, token);
}

export function fetchAdminOverview(
  institutionId: string,
  token: string,
): Promise<DashboardOverviewPayload> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(`/api/admin/overview?${params.toString()}`, {}, token);
}

export function fetchAdminGateEntries(
  institutionId: string,
  token: string,
): Promise<{ entries: GateEntryPublic[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(`/api/admin/gate-entries?${params.toString()}`, {}, token);
}

export async function fetchAdminGateEntryPhotoBlob(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<string> {
  const params = new URLSearchParams({ institution_id: institutionId });
  const response = await fetch(`/api/admin/gate-entries/${encodeURIComponent(entryId)}/photo?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    throw new ApiError('Unable to load visitor ID image.', response.status);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export function revealAdminGateEntryDocument(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<{ documentNumber: string; documentType: 'cnic' | 'passport'; lastRevealedAt: string }> {
  return requestJson(
    `/api/admin/gate-entries/${encodeURIComponent(entryId)}/reveal`,
    { method: 'POST', body: JSON.stringify({ institution_id: institutionId }) },
    token,
  );
}

export function checkoutAdminGateEntry(
  institutionId: string,
  entryId: string,
  token: string,
): Promise<{ entry: GateEntryPublic }> {
  return requestJson(
    `/api/admin/gate-entries/${encodeURIComponent(entryId)}/checkout`,
    { method: 'POST', body: JSON.stringify({ institution_id: institutionId }) },
    token,
  );
}

export async function downloadGateRegisterCsv(institutionId: string, token: string): Promise<void> {
  const params = new URLSearchParams({ institution_id: institutionId });
  const response = await fetch(`/api/admin/gate-entries/export?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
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
  return requestJson(
    url,
    {
      method: existingId ? 'PUT' : 'POST',
      body: JSON.stringify({ ...building, institution_id: institutionId }),
    },
    token,
  );
}

export function removeAdminBuilding(
  institutionId: string,
  buildingId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(
    `/api/admin/buildings/${encodeURIComponent(buildingId)}?${params.toString()}`,
    { method: 'DELETE' },
    token,
  );
}

export function fetchAdminReports(
  institutionId: string,
  token: string,
): Promise<{ reports: AccessibilityReport[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(`/api/admin/reports?${params.toString()}`, {}, token);
}

export function patchAdminReport(
  institutionId: string,
  reportId: string,
  patch: Partial<Pick<AccessibilityReport, 'status' | 'adminNote' | 'blocksStepFree' | 'severity'>>,
  token: string,
): Promise<{ report: AccessibilityReport }> {
  return requestJson(
    `/api/admin/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ ...patch, institution_id: institutionId }),
    },
    token,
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
  return requestJson(
    url,
    {
      method: existingId ? 'PUT' : 'POST',
      body: JSON.stringify({ ...route, institution_id: institutionId }),
    },
    token,
  );
}

export function removeAdminTransport(
  institutionId: string,
  routeId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(
    `/api/admin/transport/${encodeURIComponent(routeId)}?${params.toString()}`,
    { method: 'DELETE' },
    token,
  );
}

export function fetchAdminInstitutions(token: string): Promise<{ institutions: Institution[] }> {
  return requestJson('/api/admin/institutions', {}, token);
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
  return requestJson(
    '/api/admin/institutions/draft',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function removeAdminInstitutionDraft(id: string, token: string): Promise<{ ok: boolean }> {
  return requestJson(`/api/admin/institutions/draft/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);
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
  return requestJson('/api/escort-requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchAdminEscortRequests(
  institutionId: string,
  token: string,
): Promise<{ requests: EscortRequest[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(`/api/admin/escort-requests?${params.toString()}`, {}, token);
}

export function patchAdminEscortRequest(
  institutionId: string,
  escortId: string,
  patch: Partial<Pick<EscortRequest, 'status' | 'assignedUnit' | 'staffNote'>>,
  token: string,
): Promise<{ request: EscortRequest }> {
  return requestJson(
    `/api/admin/escort-requests/${encodeURIComponent(escortId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ ...patch, institution_id: institutionId }),
    },
    token,
  );
}

export function fetchAdminWatchlist(
  institutionId: string,
  token: string,
): Promise<{ rules: WatchlistRulePublic[] }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(`/api/admin/watchlist?${params.toString()}`, {}, token);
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
  return requestJson(
    '/api/admin/watchlist',
    {
      method: 'POST',
      body: JSON.stringify({ ...payload, institution_id: institutionId }),
    },
    token,
  );
}

export function patchAdminWatchlistRule(
  institutionId: string,
  ruleId: string,
  active: boolean,
  token: string,
): Promise<{ rule: WatchlistRulePublic }> {
  return requestJson(
    `/api/admin/watchlist/${encodeURIComponent(ruleId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ active, institution_id: institutionId }),
    },
    token,
  );
}

export function deleteAdminWatchlistRule(
  institutionId: string,
  ruleId: string,
  token: string,
): Promise<{ ok: boolean }> {
  const params = new URLSearchParams({ institution_id: institutionId });
  return requestJson(
    `/api/admin/watchlist/${encodeURIComponent(ruleId)}?${params.toString()}`,
    { method: 'DELETE' },
    token,
  );
}

export function fetchAdminStaff(token: string): Promise<{ staff: StaffAccountPublic[] }> {
  return requestJson('/api/admin/staff', {}, token);
}

export function createAdminStaff(
  payload: { name: string; email: string; role: StaffRole; password: string },
  token: string,
): Promise<{ staff: StaffAccountPublic }> {
  return requestJson(
    '/api/admin/staff',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function patchAdminStaffStatus(
  staffId: string,
  active: boolean,
  token: string,
): Promise<{ staff: StaffAccountPublic }> {
  return requestJson(
    `/api/admin/staff/${encodeURIComponent(staffId)}`,
    { method: 'PATCH', body: JSON.stringify({ active }) },
    token,
  );
}
