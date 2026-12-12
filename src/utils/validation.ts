import type { ArrivalMode, DocumentType } from '../types/campus.ts';

const CNIC_PATTERN = /^\d{5}-\d{7}-\d$/;
const PASSPORT_PATTERN = /^[A-Z0-9]{6,12}$/;
const PLATE_PATTERN = /^[A-Z]{1,4}[-\s]?(?:\d{2}[-\s]?)?\d{1,5}[A-Z]?$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+){1,6}$/;
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function formatCnic(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function validateCnic(cnic: string): boolean {
  return CNIC_PATTERN.test(cnic.trim());
}

export function formatPassport(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function validatePassport(passport: string): boolean {
  return PASSPORT_PATTERN.test(passport.trim().toUpperCase());
}

export function formatPakPhone(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('+')) {
    return `+${trimmed.slice(1).replace(/\D/g, '').slice(0, 13)}`;
  }
  const digits = trimmed.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}

export function validatePakPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

export function formatVehiclePlate(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-\s]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 14);
}

export function validateVehiclePlate(plate: string): boolean {
  const normalized = formatVehiclePlate(plate).replace(/^-|-$/g, '');
  return PLATE_PATTERN.test(normalized);
}

export function maskDocumentNumber(type: DocumentType, raw: string): string {
  const clean = raw.trim().toUpperCase();
  if (type === 'cnic') {
    const formatted = formatCnic(clean);
    if (formatted.length === 15) {
      return `${formatted.slice(0, 6)}•••••••${formatted.slice(13)}`;
    }
    return '•••••-•••••••-•';
  }
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 2)}${'•'.repeat(Math.max(2, clean.length - 4))}${clean.slice(-2)}`;
}

export function getDocumentLast4(raw: string): string {
  const alnum = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return alnum.slice(-4);
}

export function isAllowedIdPhotoMime(mime: string): boolean {
  return ALLOWED_IMAGE_MIME.has(mime.toLowerCase());
}

export function parseDataUrlImage(
  dataUrl: string,
  maxBytes = 2_500_000,
): { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp'; buffer: Buffer } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
  const base64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) return null;

  // Inspect leading file magic bytes to guard against spoofed MIME headers.
  if (mime === 'image/png') {
    if (buffer.length < 8 || buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4e || buffer[3] !== 0x47) {
      return null;
    }
    return { mime, ext: 'png', buffer };
  }
  if (mime === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return null;
    }
    return { mime, ext: 'jpg', buffer };
  }
  if (
    buffer.length < 12 ||
    buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return null;
  }
  return { mime, ext: 'webp', buffer };
}

export interface GateEntryDraftInput {
  visitorName: string;
  documentType: DocumentType;
  documentNumber: string;
  phone: string;
  gateId: string;
  purpose: string;
  purposeNotes?: string;
  destinationBuildingId: string;
  arrivalMode: ArrivalMode;
  vehicleType?: string;
  vehiclePlate?: string;
  hasIdPhoto: boolean;
}

export type GateEntryErrors = Partial<Record<keyof GateEntryDraftInput, string>>;

export function validateGateEntryInput(input: GateEntryDraftInput): GateEntryErrors {
  const errors: GateEntryErrors = {};
  const name = input.visitorName.trim();
  if (name.length < 2 || name.length > 100) {
    errors.visitorName = 'Enter the visitor’s full name (at least 2 characters).';
  }

  if (input.documentType === 'cnic') {
    if (!validateCnic(formatCnic(input.documentNumber))) {
      errors.documentNumber = 'Enter a valid 13-digit CNIC (format: 61101-1234567-1).';
    }
  } else if (!validatePassport(input.documentNumber)) {
    errors.documentNumber = 'Enter a valid passport number (6–12 letters or digits).';
  }

  if (!validatePakPhone(input.phone)) {
    errors.phone = 'Enter a valid mobile number (e.g., 0300-1234567).';
  }

  if (!input.gateId.trim()) {
    errors.gateId = 'Select the entry gate.';
  }

  if (!input.purpose.trim()) {
    errors.purpose = 'Select the purpose of visit.';
  }

  if (input.purpose === 'Other' && (!input.purposeNotes || input.purposeNotes.trim().length < 4)) {
    errors.purposeNotes = 'Briefly describe the purpose of your visit.';
  }

  if (!input.destinationBuildingId.trim()) {
    errors.destinationBuildingId = 'Select the destination building or office.';
  }

  if (!input.hasIdPhoto) {
    errors.hasIdPhoto = 'Capture or upload a clear photo of the CNIC or ID card.';
  }

  if (input.arrivalMode === 'vehicle') {
    if (!input.vehicleType?.trim()) {
      errors.vehicleType = 'Select a vehicle type.';
    }
    const normalizedPlate = formatVehiclePlate(input.vehiclePlate ?? '').replace(/^-|-$/g, '');
    if (!validateVehiclePlate(normalizedPlate)) {
      errors.vehiclePlate = 'Enter a valid vehicle number plate (e.g., ICT-4821 or LEA-24-908).';
    }
  }

  return errors;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  const trimmedStart = str.replace(/^ +/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function filterByInstitution<T extends { institution_id: string }>(
  records: T[],
  institutionId: string,
): T[] {
  return records.filter((item) => item.institution_id === institutionId);
}

export function isValidInstitutionSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug.trim().toLowerCase());
}

export function slugifyInstitutionName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function formatPassTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-PK', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function extractGuardLookupTerm(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Support scanned digital pass URLs: https://.../?view=gate-pass&mode=pass&pass=AIOU-G1-1046&token=...
  if (trimmed.includes('pass=')) {
    try {
      const normalizedUrl = trimmed.startsWith('http') ? trimmed : `https://local.test/?${trimmed.replace(/^\?/, '')}`;
      const parsed = new URL(normalizedUrl);
      const passParam = parsed.searchParams.get('pass');
      if (passParam) return passParam.trim().toUpperCase();
    } catch {
      const match = /[?&]pass=([A-Za-z0-9-]+)/.exec(trimmed);
      if (match?.[1]) return match[1].trim().toUpperCase();
    }
  }

  // Support legacy JSON QR payloads if pasted directly
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { passCode?: unknown; plate?: unknown };
      if (typeof parsed.passCode === 'string' && parsed.passCode.trim()) {
        return parsed.passCode.trim().toUpperCase();
      }
      if (typeof parsed.plate === 'string' && parsed.plate.trim()) {
        return parsed.plate.trim().toUpperCase();
      }
    } catch {
      // Ignore malformed JSON and fall back to uppercase token search
    }
  }

  return trimmed.toUpperCase();
}

export function normalizeWatchlistKey(matchType: 'plate' | 'document', raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return '';
  if (matchType === 'plate') {
    return formatVehiclePlate(trimmed).replace(/^-|-$/g, '');
  }
  return trimmed.replace(/[^A-Z0-9]/g, '');
}

export function maskWatchlistPattern(matchType: 'plate' | 'document', normalized: string): string {
  if (matchType === 'plate') return normalized;
  if (normalized.length === 13) {
    return `${normalized.slice(0, 5)}-•••••••-${normalized.slice(-1)}`;
  }
  if (normalized.length <= 4) return '••••';
  return `${normalized.slice(0, 2)}${'•'.repeat(Math.max(2, normalized.length - 4))}${normalized.slice(-2)}`;
}

export function isVisitorOverdue(
  status: 'checked_in' | 'checked_out',
  entryTimeIso: string,
  nowMs = Date.now(),
  thresholdHours = 6,
): boolean {
  if (status !== 'checked_in') return false;
  const enteredAt = new Date(entryTimeIso).getTime();
  if (Number.isNaN(enteredAt)) return false;
  return nowMs - enteredAt > thresholdHours * 3_600_000;
}

export interface EscortRequestDraftInput {
  requesterName: string;
  phone: string;
  pickupBuildingId: string;
  destinationBuildingId: string;
  assistanceType: string;
  notes?: string;
}

export function validateEscortRequestInput(
  input: EscortRequestDraftInput,
): Partial<Record<keyof EscortRequestDraftInput, string>> {
  const errors: Partial<Record<keyof EscortRequestDraftInput, string>> = {};
  if (input.requesterName.trim().length < 2 || input.requesterName.trim().length > 80) {
    errors.requesterName = 'Enter your name (2–80 characters).';
  }
  if (!validatePakPhone(input.phone)) {
    errors.phone = 'Enter a valid Pakistani mobile number (e.g., 0300-1234567).';
  }
  if (!input.pickupBuildingId.trim()) {
    errors.pickupBuildingId = 'Select your current pickup gate or building.';
  }
  if (!input.destinationBuildingId.trim()) {
    errors.destinationBuildingId = 'Select your destination building.';
  }
  if (!['wheelchair_shuttle', 'visual_guide', 'medical_priority'].includes(input.assistanceType)) {
    errors.assistanceType = 'Select a valid assistance type.';
  }
  return errors;
}
