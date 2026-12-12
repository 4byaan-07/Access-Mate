import test from 'node:test';
import assert from 'node:assert/strict';
import {
  staticBootstrapAdminAccount,
  staticCheckoutGatePassByReceipt,
  staticFetchAdminOverview,
  staticFetchGatePassByReceipt,
  staticFetchPublicCampus,
  staticQueryCampusAssistant,
  staticSubmitAccessibilityReport,
  staticSubmitGateEntry,
} from './staticFallbackApi';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('staticFallbackApi supports full public campus, barrier rerouting, QR gate check-in/checkout, assistant, and admin dashboard on Netlify', async () => {
  const campus = await staticFetchPublicCampus('aiou-h8-islamabad');
  assert.equal(campus.institution.shortName, 'Campus');
  assert.ok(campus.buildings.length >= 16);

  // Submit a step-free blocking barrier and confirm blockedEdgeIds updates immediately
  const reportRes = await staticSubmitAccessibilityReport({
    institution_id: 'aiou-h8-islamabad',
    buildingId: 'aiou-central-library',
    edgeId: 'e-c-plaza-lib',
    locationLabel: 'Library Plaza Ramp',
    category: 'Blocked Ramp',
    severity: 'high',
    blocksStepFree: true,
    description: 'Temporary maintenance barricade across east ramp',
    reporterRole: 'Student',
  });
  assert.equal(reportRes.report.status, 'open');

  const updatedCampus = await staticFetchPublicCampus('aiou-h8-islamabad');
  assert.ok(updatedCampus.blockedEdgeIds.includes('e-c-plaza-lib'));

  // Digital QR gate check-in & token-verified exit checkout
  const pass = await staticSubmitGateEntry({
    institution_id: 'aiou-h8-islamabad',
    gateId: 'aiou-gate-1',
    visitorName: 'Bilal Ahmad',
    documentType: 'cnic',
    documentNumber: '61101-2233445-1',
    phone: '0300-1122334',
    purpose: 'Admission Inquiry',
    purposeNotes: '',
    destinationBuildingId: 'aiou-facilitation',
    hostName: 'Counter 2',
    arrivalMode: 'pedestrian',
    vehicleType: '',
    vehiclePlate: '',
    vehicleColor: '',
    idPhotoDataUrl: SAMPLE_PNG_DATA_URL,
  });
  assert.equal(pass.entry.status, 'checked_in');
  assert.ok(pass.receiptToken.length >= 16);

  const lookup = await staticFetchGatePassByReceipt(pass.entry.passCode, pass.receiptToken);
  assert.equal(lookup.entry.visitorName, 'Bilal Ahmad');

  const checkedOut = await staticCheckoutGatePassByReceipt(pass.entry.passCode, pass.receiptToken);
  assert.equal(checkedOut.entry.status, 'checked_out');
  assert.equal(checkedOut.alreadyCheckedOut, false);

  // Campus assistant answers locally when no backend Gemini route exists
  const assistant = await staticQueryCampusAssistant(
    'aiou-h8-islamabad',
    'Which campus shuttle has a wheelchair ramp?',
  );
  assert.ok(assistant.answer.toLowerCase().includes('shuttle') || assistant.answer.includes('S1'));

  // Admin bootstrap & overview
  const admin = await staticBootstrapAdminAccount({
    name: 'Campus Officer',
    email: 'officer@campus.edu.pk',
    password: 'StrongPassword2026!',
  });
  const overview = await staticFetchAdminOverview('aiou-h8-islamabad', admin.token);
  assert.ok(overview.totalBuildings >= 13);
});
