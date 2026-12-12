import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'accessmate-store-test-'));
const ORIG_CWD = process.cwd();
const ORIG_ENV_PASS = process.env.ADMIN_PASSCODE;

// Minimal valid 1x1 PNG buffer (magic bytes + chunk header) for gate photo tests
const SAMPLE_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

test('store RBAC, dual ADMIN_PASSCODE + staff auth, watchlist isolation, overdue detection, and escort dispatch', async (t) => {
  delete process.env.ADMIN_PASSCODE;
  process.chdir(TEST_ROOT);

  const store = await import('./store');

  t.after(() => {
    process.chdir(ORIG_CWD);
    if (ORIG_ENV_PASS !== undefined) {
      process.env.ADMIN_PASSCODE = ORIG_ENV_PASS;
    } else {
      delete process.env.ADMIN_PASSCODE;
    }
    fs.rmSync(TEST_ROOT, { recursive: true, force: true });
  });

  // 1. Initial bootstrap claims Campus Administrator
  assert.equal(store.getAuthStatus().needsSetup, true);
  const boot = store.bootstrapAdmin('Dr. Salman Raza', 'admin@aiou.edu.pk', 'AdminPass2026!');
  assert.ok('token' in boot);
  assert.equal(boot.user.role, 'Campus Administrator');
  assert.equal(store.verifySessionToken(boot.token)?.role, 'Campus Administrator');

  // Bootstrap rejects a second claim
  const secondBoot = store.bootstrapAdmin('Second', 'other@aiou.edu.pk', 'OtherPass2026!');
  assert.ok('error' in secondBoot && secondBoot.status === 409);

  // 2. Create Gate Operator & authenticate even when ADMIN_PASSCODE override is active
  const operator = store.createStaffAccountAdmin({
    name: 'Subedar Kamran',
    email: 'operator@aiou.edu.pk',
    role: 'Gate Operator',
    password: 'GatePass2026!',
  });
  assert.ok(!('error' in operator));
  assert.equal(operator.role, 'Gate Operator');

  process.env.ADMIN_PASSCODE = 'DeploySecret2026!';
  const opLogin = store.authenticateAdmin('operator@aiou.edu.pk', 'GatePass2026!');
  assert.ok('token' in opLogin);
  assert.equal(opLogin.user.role, 'Gate Operator');

  const envAdminLogin = store.authenticateAdmin('', 'DeploySecret2026!');
  assert.ok('token' in envAdminLogin);
  assert.equal(envAdminLogin.user.role, 'Campus Administrator');
  delete process.env.ADMIN_PASSCODE;

  // 3. Deactivating a staff account immediately revokes their active Bearer sessions
  const deactivated = store.setStaffAccountActiveAdmin(operator.id, false, boot.user.id);
  assert.ok(!('error' in deactivated));
  assert.equal(deactivated.active, false);
  assert.equal(store.verifySessionToken(opLogin.token), null);

  const rejectedDeactivatedLogin = store.authenticateAdmin('operator@aiou.edu.pk', 'GatePass2026!');
  assert.ok('error' in rejectedDeactivatedLogin && rejectedDeactivatedLogin.status === 403);

  // 4. Watchlist isolation: public gate entry omits alert fields while admin register detects ICT-9999 + repeats
  const createdGate = store.createGateEntry({
    institutionId: 'aiou-h8-islamabad',
    gateId: 'aiou-gate-1',
    visitorName: 'Zainab Farooq',
    documentType: 'cnic',
    documentNumber: '6110199887761',
    phone: '03017788990',
    purpose: 'Admission Inquiry',
    purposeNotes: '',
    destinationBuildingId: 'aiou-facilitation',
    hostName: '',
    arrivalMode: 'vehicle',
    vehicleType: 'Car / Sedan',
    vehiclePlate: 'ICT-9999',
    vehicleColor: 'White',
    photo: { buffer: SAMPLE_PNG, ext: 'png', mime: 'image/png' },
  });
  assert.ok(!('error' in createdGate));
  assert.equal((createdGate.entry as unknown as Record<string, unknown>).watchlistMatch, undefined);
  assert.equal((createdGate.entry as unknown as Record<string, unknown>).isOverdue, undefined);

  const publicLookup = store.getGatePassByReceipt(createdGate.entry.passCode, createdGate.receiptToken);
  assert.ok(publicLookup);
  assert.equal((publicLookup.entry as unknown as Record<string, unknown>).watchlistMatch, undefined);

  // Second entry with same CNIC triggers repeatVisitCount >= 2 in admin register
  const secondGate = store.createGateEntry({
    institutionId: 'aiou-h8-islamabad',
    gateId: 'aiou-gate-2',
    visitorName: 'Zainab Farooq',
    documentType: 'cnic',
    documentNumber: '6110199887761',
    phone: '03017788990',
    purpose: 'Examination Branch',
    purposeNotes: '',
    destinationBuildingId: 'aiou-ict-exam',
    hostName: '',
    arrivalMode: 'pedestrian',
    vehicleType: '',
    vehiclePlate: '',
    vehicleColor: '',
    photo: { buffer: SAMPLE_PNG, ext: 'png', mime: 'image/png' },
  });
  assert.ok(!('error' in secondGate));

  const adminEntries = store.listGateEntriesAdmin('aiou-h8-islamabad');
  const flaggedRecord = adminEntries.find((e) => e.passCode === createdGate.entry.passCode);
  assert.ok(flaggedRecord?.watchlistMatch);
  assert.equal(flaggedRecord.watchlistMatch.matchedOn, 'plate');
  assert.equal(flaggedRecord.watchlistMatch.severity, 'advisory');
  assert.equal(flaggedRecord.repeatVisitCount, 2);

  // 5. Escort dispatch workflow & overview summary counters
  const escort = store.createEscortRequest('aiou-h8-islamabad', {
    requesterName: 'Hafiz Usman Tariq',
    phone: '03345519082',
    pickupBuildingId: 'aiou-gate-1',
    destinationBuildingId: 'aiou-central-library',
    assistanceType: 'wheelchair_shuttle',
    notes: 'Gate 1 shaded ramp curb',
  });
  assert.ok(!('error' in escort));
  assert.match(escort.ticketCode, /^ESC-\d+$/);

  const dispatched = store.updateEscortRequestAdmin('aiou-h8-islamabad', escort.id, {
    status: 'dispatched',
    assignedUnit: 'Shuttle S1',
    staffNote: 'En route to Gate 1',
  });
  assert.equal(dispatched?.status, 'dispatched');
  assert.equal(dispatched?.assignedUnit, 'Shuttle S1');

  const overview = store.getDashboardOverview('aiou-h8-islamabad');
  assert.ok(overview);
  assert.ok(overview.activeWatchlistAlerts >= 1);
  assert.ok(overview.pendingEscorts >= 1);

  // 6. Direct QR pass receipt-token checkout system
  const badCheckout = store.checkOutGatePassByReceipt(createdGate.entry.passCode, 'invalid-token-000');
  assert.equal(badCheckout, null);

  const qrCheckout = store.checkOutGatePassByReceipt(
    createdGate.entry.passCode,
    createdGate.receiptToken,
    'Visitor QR Checkout',
  );
  assert.ok(qrCheckout);
  assert.equal(qrCheckout.alreadyCheckedOut, false);
  assert.equal(qrCheckout.entry.status, 'checked_out');
  assert.equal(qrCheckout.entry.checkedOutBy, 'Visitor QR Checkout');
  assert.ok(qrCheckout.entry.exitTime);

  // Repeat checkout from the same QR pass is idempotent
  const repeatCheckout = store.checkOutGatePassByReceipt(
    createdGate.entry.passCode,
    createdGate.receiptToken,
  );
  assert.ok(repeatCheckout);
  assert.equal(repeatCheckout.alreadyCheckedOut, true);
  assert.equal(repeatCheckout.entry.status, 'checked_out');
});
