import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  extractGuardLookupTerm,
  filterByInstitution,
  formatCnic,
  formatPakPhone,
  formatVehiclePlate,
  isValidInstitutionSlug,
  isVisitorOverdue,
  maskDocumentNumber,
  maskWatchlistPattern,
  normalizeWatchlistKey,
  parseDataUrlImage,
  validateCnic,
  validateEscortRequestInput,
  validateGateEntryInput,
  validateVehiclePlate,
} from './validation';
import { SEED_BUILDINGS, SEED_NAV_EDGES, SEED_NAV_NODES } from '../data/aiouSeed';
import { buildVoiceGuidanceUtterance, getLocalizedBuildingName, URDU_BUILDING_NAMES } from './i18n';
import { findCampusRoute } from './pathfinding';

test('formats and validates Pakistani CNIC numbers accurately', () => {
  assert.equal(formatCnic('6110112345671'), '61101-1234567-1');
  assert.equal(formatCnic('61101-1234567-1999'), '61101-1234567-1');
  assert.equal(validateCnic('61101-1234567-1'), true);
  assert.equal(validateCnic('61101-123456-1'), false);
  assert.equal(maskDocumentNumber('cnic', '61101-1234567-1'), '61101-•••••••-1');
});

test('formats and validates Pakistani mobile and vehicle plate numbers', () => {
  assert.equal(formatPakPhone('03015548291'), '0301-5548291');
  assert.equal(formatVehiclePlate('ict 4821'), 'ICT-4821');
  assert.equal(validateVehiclePlate('ICT-4821'), true);
  assert.equal(validateVehiclePlate('LEA-24-908'), true);
  assert.equal(validateVehiclePlate('RIL-23-619'), true);
  assert.equal(validateVehiclePlate('12'), false);
});

test('validates visitor gate entry requiring ID photo and conditional vehicle plate', () => {
  const missingErrors = validateGateEntryInput({
    visitorName: 'A',
    documentType: 'cnic',
    documentNumber: '1234',
    phone: '030',
    gateId: '',
    purpose: 'Other',
    purposeNotes: '',
    destinationBuildingId: '',
    arrivalMode: 'vehicle',
    vehicleType: '',
    vehiclePlate: '',
    hasIdPhoto: false,
  });
  assert.ok(missingErrors.visitorName);
  assert.ok(missingErrors.documentNumber);
  assert.ok(missingErrors.phone);
  assert.ok(missingErrors.hasIdPhoto);
  assert.ok(missingErrors.purposeNotes);
  assert.ok(missingErrors.vehicleType);
  assert.ok(missingErrors.vehiclePlate);

  const pedestrianValid = validateGateEntryInput({
    visitorName: 'Ayesha Tariq',
    documentType: 'cnic',
    documentNumber: '61101-4589231-2',
    phone: '0301-5548291',
    gateId: 'aiou-gate-1',
    purpose: 'Admission Inquiry',
    destinationBuildingId: 'aiou-facilitation',
    arrivalMode: 'pedestrian',
    hasIdPhoto: true,
  });
  assert.deepEqual(pedestrianValid, {});

  const vehicleValid = validateGateEntryInput({
    visitorName: 'Tariq Mahmood',
    documentType: 'cnic',
    documentNumber: '61101-4589231-7',
    phone: '0301-5548291',
    gateId: 'aiou-gate-1',
    purpose: 'Degree / Transcript Verification',
    destinationBuildingId: 'aiou-facilitation',
    arrivalMode: 'vehicle',
    vehicleType: 'Car / Sedan',
    vehiclePlate: 'ICT-7492',
    hasIdPhoto: true,
  });
  assert.deepEqual(vehicleValid, {});
});

test('verifies image data URL magic bytes and rejects spoofed headers', () => {
  const validPngBase64 = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]).toString('base64');
  const parsed = parseDataUrlImage(`data:image/png;base64,${validPngBase64}`);
  assert.ok(parsed);
  assert.equal(parsed.ext, 'png');

  const spoofedSvg = Buffer.from('<svg onload=alert(1)></svg>').toString('base64');
  assert.equal(parseDataUrlImage(`data:image/png;base64,${spoofedSvg}`), null);
  assert.equal(parseDataUrlImage(`data:image/svg+xml;base64,${spoofedSvg}`), null);
});

test('neutralizes spreadsheet formula prefixes in CSV cells and isolates institution records', () => {
  assert.equal(escapeCsvCell('=CMD|calc'), "'=CMD|calc");
  assert.equal(escapeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(escapeCsvCell('Hello, "AIOU"'), '"Hello, ""AIOU"""');
  assert.equal(isValidInstitutionSlug('aiou-h8-islamabad'), true);
  assert.equal(isValidInstitutionSlug('Invalid Slug!'), false);

  const mixed = [
    { id: '1', institution_id: 'aiou-h8-islamabad' },
    { id: '2', institution_id: 'future-uni-lahore' },
  ];
  assert.equal(filterByInstitution(mixed, 'aiou-h8-islamabad').length, 1);
});

test('extracts pass codes and vehicle plates from scanned QR payloads or typed queries', () => {
  assert.equal(
    extractGuardLookupTerm('https://campus.example.edu/?view=gate-pass&mode=pass&pass=aiou-g1-1046&token=abc123'),
    'AIOU-G1-1046',
  );
  assert.equal(extractGuardLookupTerm('{"passCode":"AIOU-G2-1042","plate":null}'), 'AIOU-G2-1042');
  assert.equal(extractGuardLookupTerm('  ict-4821 '), 'ICT-4821');
  assert.equal(extractGuardLookupTerm(''), '');
});

test('normalizes and masks watchlist keys, detects overdue visitors, and validates escort requests', () => {
  assert.equal(normalizeWatchlistKey('plate', ' ict 9999 '), 'ICT-9999');
  assert.equal(normalizeWatchlistKey('document', '61101-1234567-1'), '6110112345671');
  assert.equal(maskWatchlistPattern('document', '6110112345671'), '61101-•••••••-1');

  const now = Date.now();
  const sevenHoursAgo = new Date(now - 7 * 3_600_000).toISOString();
  const oneHourAgo = new Date(now - 1 * 3_600_000).toISOString();
  assert.equal(isVisitorOverdue('checked_in', sevenHoursAgo, now), true);
  assert.equal(isVisitorOverdue('checked_out', sevenHoursAgo, now), false);
  assert.equal(isVisitorOverdue('checked_in', oneHourAgo, now), false);

  const invalidEscort = validateEscortRequestInput({
    requesterName: 'A',
    phone: '030',
    pickupBuildingId: '',
    destinationBuildingId: '',
    assistanceType: 'invalid',
  });
  assert.ok(invalidEscort.requesterName);
  assert.ok(invalidEscort.phone);
  assert.ok(invalidEscort.pickupBuildingId);
  assert.ok(invalidEscort.destinationBuildingId);
  assert.ok(invalidEscort.assistanceType);

  const validEscort = validateEscortRequestInput({
    requesterName: 'Hafiz Usman Tariq',
    phone: '0334-5519082',
    pickupBuildingId: 'aiou-gate-1',
    destinationBuildingId: 'aiou-central-library',
    assistanceType: 'wheelchair_shuttle',
  });
  assert.deepEqual(validEscort, {});
});

test('provides Urdu translations for all seeded AIOU buildings and Urdu voice guidance', () => {
  for (const building of SEED_BUILDINGS) {
    assert.ok(URDU_BUILDING_NAMES[building.id], `Missing Urdu translation for ${building.id}`);
    assert.equal(getLocalizedBuildingName(building, 'en'), building.name);
    assert.equal(getLocalizedBuildingName(building, 'ur'), URDU_BUILDING_NAMES[building.id]);
  }

  const gate1 = SEED_BUILDINGS.find((b) => b.id === 'aiou-gate-1')!;
  const library = SEED_BUILDINGS.find((b) => b.id === 'aiou-central-library')!;
  const route = findCampusRoute({
    institutionId: gate1.institution_id,
    nodes: SEED_NAV_NODES,
    edges: SEED_NAV_EDGES,
    fromNodeId: gate1.nodeId,
    toNodeId: library.nodeId,
    mode: 'wheelchair',
    blockedEdgeIds: [],
  });
  const urduSpeech = buildVoiceGuidanceUtterance(route, gate1, library, 'ur', null);
  assert.equal(urduSpeech.lang, 'ur-PK');
  assert.ok(urduSpeech.text.includes('مرکزی لائبریری'));
});
