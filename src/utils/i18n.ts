import type { AppLanguage, Building, ComputedRoute, RouteStep, RoutingMode } from '../types/campus';

export const URDU_BUILDING_NAMES: Record<string, string> = {
  'aiou-gate-1': 'گیٹ 1 — مرکزی دروازہ',
  'aiou-gate-2': 'گیٹ 2 — فیسیلیٹیشن و آئی سی ٹی گیٹ',
  'aiou-gate-3': 'گیٹ 3 — ہاسٹل و میڈیکل گیٹ',
  'aiou-facilitation': 'طلبہ سہولت مرکز',
  'aiou-arabic-islamic': 'فیکلٹی آف عربی و اسلامی علوم',
  'aiou-medical': 'میڈیکل سینٹر و ڈسپنسری',
  'aiou-press': 'پرنٹنگ پریس و میلنگ بلاک',
  'aiou-vc-admin': 'وی سی سیکرٹریٹ و ایڈمن بلاک',
  'aiou-masjid': 'جامع مسجد علامہ اقبال اوپن یونیورسٹی',
  'aiou-hostels': 'طلبہ ہاسٹلز و گیسٹ ہاؤس',
  'aiou-cafeteria': 'مرکزی کیفے ٹیریا و بینک انکلیو',
  'aiou-ict-exam': 'آئی سی ٹی و امتحانات کمپلیکس',
  'aiou-central-library': 'مرکزی لائبریری',
  'aiou-sciences': 'فیکلٹی آف سائنسز بلاک',
  'aiou-social-edu': 'فیکلٹی آف ایجوکیشن و سوشل سائنسز',
  'aiou-auditorium': 'علامہ اقبال آڈیٹوریم',
};

export const URDU_VISIT_PURPOSES: Record<string, string> = {
  'Admission Inquiry': 'داخلہ معلومات',
  'Degree / Transcript Verification': 'ڈگری / ٹرانسکرپٹ تصدیق',
  'Examination Branch': 'شعبہ امتحانات',
  'Student Facilitation Desk': 'طلبہ سہولت ڈیسک',
  'Meeting Faculty / Official': 'فیکلٹی / آفیسر سے ملاقات',
  'Student Family / Drop-Off': 'طالب علم کے اہل خانہ / ڈراپ آف',
  'Library / Seminar Event': 'لائبریری / سیمینار تقریب',
  'Vendor / Delivery': 'وینڈر / ترسیل',
  Other: 'دیگر',
};

export const URDU_VEHICLE_TYPES: Record<string, string> = {
  'Car / Sedan': 'کار / سیڈان',
  Motorcycle: 'موٹر سائیکل',
  'Van / Hiace': 'وین / ہائی ایس',
  'Taxi / Ride-Hailing': 'ٹیکسی / رائیڈ ہیلنگ',
  'Delivery Vehicle': 'ترسیلی گاڑی',
};

export function getLocalizedBuildingName(building: Building | null | undefined, language: AppLanguage): string {
  if (!building) return '';
  if (language === 'ur') {
    return URDU_BUILDING_NAMES[building.id] ?? building.name;
  }
  return building.name;
}

export function getLocalizedVisitPurpose(purpose: string, language: AppLanguage): string {
  if (language === 'ur') {
    return URDU_VISIT_PURPOSES[purpose] ?? purpose;
  }
  return purpose;
}

export function getLocalizedVehicleType(vehicleType: string, language: AppLanguage): string {
  if (language === 'ur') {
    return URDU_VEHICLE_TYPES[vehicleType] ?? vehicleType;
  }
  return vehicleType;
}

export function getMobilityLabel(mode: RoutingMode, language: AppLanguage): string {
  if (language === 'ur') {
    switch (mode) {
      case 'wheelchair':
        return 'وہیل چیئر';
      case 'standard':
        return 'معمول';
      case 'visual':
        return 'بصری مدد';
      case 'shaded':
        return 'سایہ دار';
    }
  }
  switch (mode) {
    case 'wheelchair':
      return 'Wheelchair';
    case 'standard':
      return 'Standard';
    case 'visual':
      return 'Visual Aid';
    case 'shaded':
      return 'Shaded';
  }
}

export function formatStepInstruction(step: RouteStep, language: AppLanguage): string {
  if (language !== 'ur') return step.instruction;
  if (step.direction === 'start') {
    return 'منتخب مقام سے اپنا راستہ شروع کریں۔';
  }
  if (step.direction === 'arrive') {
    return `آپ اپنی منزل تک پہنچ گئے ہیں (${step.distanceMeters > 0 ? `${step.distanceMeters} میٹر` : 'آمد'})۔`;
  }
  const turnText =
    step.direction === 'left'
      ? 'بائیں مڑیں'
      : step.direction === 'right'
        ? 'دائیں مڑیں'
        : 'سیدھے آگے بڑھیں';
  return `${turnText} — ${step.distanceMeters} میٹر (${step.instruction})`;
}

export function buildVoiceGuidanceUtterance(
  route: ComputedRoute,
  fromBuilding: Building | null,
  toBuilding: Building | null,
  language: AppLanguage,
  stepIndex: number | null,
): { text: string; lang: string } {
  if (language === 'ur') {
    if (stepIndex !== null && route.steps[stepIndex]) {
      const step = route.steps[stepIndex];
      const text = `مرحلہ ${step.index} از ${route.steps.length}: ${formatStepInstruction(step, 'ur')}`;
      return { text, lang: 'ur-PK' };
    }
    const fromName = getLocalizedBuildingName(fromBuilding, 'ur');
    const toName = getLocalizedBuildingName(toBuilding, 'ur');
    const stepSummary = route.steps
      .map((s: RouteStep) => `مرحلہ ${s.index}: ${formatStepInstruction(s, 'ur')}`)
      .join(' ');
    const text = `${route.isStepFree ? 'بغیر سیڑھیوں والا' : 'عام'} راستہ، ${fromName} سے ${toName} تک۔ کل فاصلہ ${route.totalDistanceMeters} میٹر، اندازاً ${route.estimatedMinutes} منٹ۔ ${stepSummary}`;
    return { text, lang: 'ur-PK' };
  }

  if (stepIndex !== null && route.steps[stepIndex]) {
    const step = route.steps[stepIndex];
    const text = `Step ${step.index} of ${route.steps.length}: ${step.instruction}${step.accessibilityCue ? `. ${step.accessibilityCue}.` : ''}`;
    return { text, lang: 'en-US' };
  }

  const intro = `${route.isStepFree ? 'Step-free' : 'Standard'} route from ${fromBuilding?.name ?? ''} to ${toBuilding?.name ?? ''}. Total distance ${route.totalDistanceMeters} meters, about ${route.estimatedMinutes} minute${route.estimatedMinutes === 1 ? '' : 's'}.`;
  const body = route.steps.map((s: RouteStep) => `Step ${s.index}: ${s.instruction}`).join(' ');
  return { text: `${intro} ${body}`, lang: 'en-US' };
}

export const NAV_COPY = {
  en: {
    pilotSubtitle: 'Main Pilot Campus',
    heading: 'Accessible campus navigation',
    largerText: 'Larger Text',
    highContrast: 'High Contrast',
    reportBarrier: 'Report Barrier',
    requestEscort: 'Request Escort',
    tabs: { route: 'Route', search: 'Search', assistant: 'Assistant' },
    originLabel: 'Starting point (A)',
    destLabel: 'Destination (B)',
    swapAria: 'Swap starting point and destination',
    mobilityLabel: 'Mobility profile',
    distance: 'Distance',
    walkTime: 'Walk time',
    path: 'Path',
    stepFree: 'Step-free',
    hasSteps: 'Has steps',
    guideStart: 'Guide Step-by-Step',
    guideExit: 'Exit Guide',
    stepLabel: 'Step',
    switchWheelchair: 'Switch to step-free wheelchair path',
    noRoute: 'No direct route found',
    searchPlaceholder: 'Search buildings, offices, labs...',
    filters: { all: 'All', ramp: 'Ramp', elevator: 'Elevator', restroom: 'Restroom', braille: 'Braille' },
    routeBtn: 'Route',
    resetSearch: 'Reset search',
    noSearchMatches: 'No AIOU locations match your filter.',
    assistantTitle: 'AIOU H-8 Campus Assistant',
    assistantDesc:
      'Ask about departments, degree verification, ramps, elevators, Braille resources, shuttle timings, or active access notices.',
    suggestedQuestions: 'Suggested questions',
    assistantPlaceholder: 'Ask about a building or ramp…',
    assistantLookingUp: 'Looking up verified AIOU campus records…',
  },
  ur: {
    pilotSubtitle: 'مرکزی پائلٹ کیمپس',
    heading: 'آسان اور قابلِ رسائی کیمپس رہنمائی',
    largerText: 'بڑا متن',
    highContrast: 'تیز کنٹراسٹ',
    reportBarrier: 'رکاوٹ کی اطلاع',
    requestEscort: 'اسکارٹ طلب کریں',
    tabs: { route: 'راستہ', search: 'تلاش', assistant: 'معاون' },
    originLabel: 'ابتدائی مقام (A)',
    destLabel: 'منزل (B)',
    swapAria: 'ابتدائی مقام اور منزل تبدیل کریں',
    mobilityLabel: 'سفر کی نوعیت',
    distance: 'فاصلہ',
    walkTime: 'پیدل وقت',
    path: 'راستہ',
    stepFree: 'ہموار راستہ',
    hasSteps: 'سیڑھیاں موجود',
    guideStart: 'قدم بہ قدم رہنمائی',
    guideExit: 'رہنمائی بند کریں',
    stepLabel: 'مرحلہ',
    switchWheelchair: 'بغیر سیڑھیوں کے وہیل چیئر راستے پر جائیں',
    noRoute: 'براہِ راست راستہ دستیاب نہیں',
    searchPlaceholder: 'عمارتیں، دفاتر، لیب تلاش کریں...',
    filters: { all: 'سب', ramp: 'ریمپ', elevator: 'لفٹ', restroom: 'واش روم', braille: 'بریل' },
    routeBtn: 'راستہ دیکھیں',
    resetSearch: 'تلاش صاف کریں',
    noSearchMatches: 'آپ کے فلٹر کے مطابق کوئی مقام نہیں ملا۔',
    assistantTitle: 'AIOU H-8 کیمپس معاون',
    assistantDesc:
      'شعبہ جات، ڈگری تصدیق، ریمپ، لفٹ، بریل وسائل، شٹل اوقات یا رکاوٹوں کے بارے میں پوچھیں۔',
    suggestedQuestions: 'تجویز کردہ سوالات',
    assistantPlaceholder: 'عمارت یا ریمپ کے بارے میں پوچھیں…',
    assistantLookingUp: 'تصدیق شدہ AIOU کیمپس ریکارڈ دیکھا جا رہا ہے…',
  },
} as const;

export const GATE_COPY = {
  en: {
    digitalGateEntry: 'Digital Gate Entry',
    titleStandees: 'Campus gate QR standees',
    titleCheckIn: 'Visitor gate check-in',
    descStandees:
      'Display these printable QR codes at AIOU Sector H-8 entrances. Visitors scan with a smartphone camera to log their entry automatically instead of signing paper registers.',
    descCheckIn:
      'Complete this form to register your visit digitally. Your CNIC photo and details are logged straight to the campus security gate desk.',
    tabCheckIn: 'Visitor Check-In',
    tabCheckInForm: 'Check-In Form',
    tabStandees: 'Gate QR Standees',
    section1: '1. Entrance checkpoint',
    gateLabel: 'AIOU Sector H-8 entry gate',
    section2: '2. Visitor identity & ID card',
    cnicBtn: 'CNIC',
    passportBtn: 'Passport',
    fullName: 'Full name (as shown on ID)',
    fullNamePlaceholder: 'e.g., Tariq Mahmood',
    cnicNumber: 'CNIC number',
    passportNumber: 'Passport number',
    mobileNumber: 'Mobile number',
    cnicPhotoLabel: 'CNIC card photo (front side)',
    passportPhotoLabel: 'Passport photo page',
    photoHint:
      'Take a clear photo with your camera or upload a JPG, PNG, or WebP image. Stored privately for campus security verification only.',
    takePhoto: 'Take Photo',
    uploadPhoto: 'Upload ID Photo',
    photoAttached: 'ID photo attached',
    replacePhoto: 'Replace photo',
    removePhoto: 'Remove',
    section3: '3. Purpose of visit & destination',
    purposeLabel: 'Purpose of visit',
    destinationLabel: 'Destination building',
    hostLabel: 'Person or counter to meet (optional)',
    hostPlaceholder: 'e.g., Counter 3 or Dr. Ahmad',
    notesLabel: 'Additional note',
    notesRequired: '(required)',
    notesOptional: '(optional)',
    notesPlaceholder: 'Short description of inquiry',
    section4: '4. Arrival mode & vehicle details',
    onFoot: 'On Foot',
    withVehicle: 'With Vehicle',
    vehiclePlateLabel: 'Vehicle number plate',
    vehicleTypeLabel: 'Vehicle type',
    vehicleColorLabel: 'Color (optional)',
    vehicleColorPlaceholder: 'e.g., White',
    footerNote: 'Entry is logged immediately into AIOU’s digital gate register.',
    submitBusy: 'Recording Entry…',
    submitBtn: 'Check In & Generate Pass',
    passLogged: 'Automatic gate entry logged',
    passCheckedOut: 'Visitor pass · Checked out',
    navigateDest: 'Navigate to Destination',
    requestEscort: 'Request Wheelchair Escort',
    copyPassLink: 'Copy Pass Link',
    copiedPassLink: 'Pass Link Copied',
    printPass: 'Print',
    registerAnother: 'Register another visitor',
  },
  ur: {
    digitalGateEntry: 'ڈیجیٹل گیٹ اندراج',
    titleStandees: 'کیمپس گیٹ کیو آر اسٹینڈیز',
    titleCheckIn: 'زائرین کا گیٹ چیک اِن',
    descStandees:
      'AIOU سیکٹر H-8 کے داخلی دروازوں پر یہ پرنٹ شدہ کیو آر کوڈ آویزاں کریں۔ زائرین کاغذی رجسٹر کے بجائے اسمارٹ فون سے خودکار اندراج کر سکتے ہیں۔',
    descCheckIn:
      'اپنا ڈیجیٹل وزٹ پاس بنانے کے لیے یہ فارم پُر کریں۔ آپ کی شناختی کارڈ تصویر اور تفصیلات براہِ راست گیٹ سیکیورٹی ڈیسک پر محفوظ ہوں گی۔',
    tabCheckIn: 'زائرین چیک اِن',
    tabCheckInForm: 'چیک اِن فارم',
    tabStandees: 'گیٹ کیو آر اسٹینڈیز',
    section1: '1. داخلی گیٹ کا انتخاب',
    gateLabel: 'AIOU سیکٹر H-8 داخلی گیٹ',
    section2: '2. زائر کی شناخت اور شناختی کارڈ',
    cnicBtn: 'شناختی کارڈ',
    passportBtn: 'پاسپورٹ',
    fullName: 'مکمل نام (شناختی کارڈ کے مطابق)',
    fullNamePlaceholder: 'مثلاً طارق محمود',
    cnicNumber: 'شناختی کارڈ نمبر',
    passportNumber: 'پاسپورٹ نمبر',
    mobileNumber: 'موبائل نمبر',
    cnicPhotoLabel: 'شناختی کارڈ کی تصویر (سامنے والا رخ)',
    passportPhotoLabel: 'پاسپورٹ تصویر والا صفحہ',
    photoHint:
      'کیمرے سے واضح تصویر لیں یا JPG، PNG یا WebP تصویر اپ لوڈ کریں۔ صرف سیکیورٹی تصدیق کے لیے محفوظ کی جاتی ہے۔',
    takePhoto: 'تصویر کھینچیں',
    uploadPhoto: 'تصویر اپ لوڈ کریں',
    photoAttached: 'شناختی کارڈ تصویر منسلک ہے',
    replacePhoto: 'تصویر تبدیل کریں',
    removePhoto: 'حذف کریں',
    section3: '3. آمد کا مقصد اور منزل',
    purposeLabel: 'آمد کا مقصد',
    destinationLabel: 'منزل کی عمارت',
    hostLabel: 'متعلقہ افسر یا کاؤنٹر (اختیاری)',
    hostPlaceholder: 'مثلاً کاؤنٹر 3 یا ڈاکٹر احمد',
    notesLabel: 'اضافی تفصیل',
    notesRequired: '(لازمی)',
    notesOptional: '(اختیاری)',
    notesPlaceholder: 'مختصر تفصیل درج کریں',
    section4: '4. آمد کا ذریعہ اور گاڑی کی تفصیلات',
    onFoot: 'پیدل',
    withVehicle: 'گاڑی کے ساتھ',
    vehiclePlateLabel: 'گاڑی کا نمبر پلیٹ',
    vehicleTypeLabel: 'گاڑی کی قسم',
    vehicleColorLabel: 'رنگ (اختیاری)',
    vehicleColorPlaceholder: 'مثلاً سفید',
    footerNote: 'آپ کا اندراج فوری طور پر AIOU کے ڈیجیٹل گیٹ رجسٹر میں محفوظ ہو جاتا ہے۔',
    submitBusy: 'اندراج محفوظ ہو رہا ہے…',
    submitBtn: 'چیک اِن کریں اور پاس حاصل کریں',
    passLogged: 'خودکار گیٹ اندراج مکمل ہو گیا',
    passCheckedOut: 'وزٹر پاس · چیک آؤٹ ہو چکا ہے',
    navigateDest: 'منزل کا راستہ دیکھیں',
    requestEscort: 'وہیل چیئر اسکارٹ طلب کریں',
    copyPassLink: 'پاس لنک کاپی کریں',
    copiedPassLink: 'پاس لنک کاپی ہو گیا',
    printPass: 'پرنٹ',
    registerAnother: 'نیا زائر درج کریں',
  },
} as const;

export const STARTUP_COPY = {
  en: {
    eyebrow: 'Allama Iqbal Open University · Sector H-8, Islamabad',
    title: 'Choose how you are entering AIOU today',
    subtitle:
      'Get step-free turn-by-turn directions, shuttle schedules, or your digital QR gate pass before heading onto campus.',
    visitorTitle: 'Visitor',
    visitorDesc: 'Register at an entrance gate, capture ID verification, and receive your digital QR entry & exit pass.',
    visitorCta: 'Start QR Gate Check-In',
    studentTitle: 'Student',
    studentDesc: 'Access step-free routes to faculty blocks, Braille library support, shuttle points, and wheelchair escorts.',
    studentCta: 'Open Student Hub',
    mapTitle: 'Navigate Map',
    mapDesc: 'Jump straight to the interactive Google Maps & AIOU schematic with live GPS journey guidance.',
    mapCta: 'Open Campus Map',
    adminEyebrow: 'University Security & Operations',
    adminTitle: 'Administrative Login',
    adminDesc: 'Sign in to manage the visitor gate register, scan exit QR passes, dispatch escorts, and update accessibility notices.',
    adminCta: 'Open Staff Console',
  },
  ur: {
    eyebrow: 'علامہ اقبال اوپن یونیورسٹی · سیکٹر H-8، اسلام آباد',
    title: 'آج آپ AIOU کیمپس میں کس حیثیت سے داخل ہو رہے ہیں؟',
    subtitle:
      'کیمپس میں داخلے سے پہلے آسان راستے، شٹل اوقات، یا اپنا ڈیجیٹل کیو آر گیٹ پاس حاصل کریں۔',
    visitorTitle: 'زائر / مہمان',
    visitorDesc: 'داخلی گیٹ پر اندراج کریں، شناختی کارڈ کی تصویر منسلک کریں، اور ڈیجیٹل کیو آر انٹری و ایگزٹ پاس حاصل کریں۔',
    visitorCta: 'کیو آر گیٹ چیک اِن شروع کریں',
    studentTitle: 'طالب علم',
    studentDesc: 'فیکلٹی بلاکس کے آسان راستے، بریل لائبریری، شٹل اسٹاپس، اور وہیل چیئر اسکارٹ تک رسائی حاصل کریں۔',
    studentCta: 'اسٹوڈنٹ ہب کھولیں',
    mapTitle: 'کیمپس نقشہ دیکھیں',
    mapDesc: 'لائیو GPS سفر رہنمائی کے ساتھ انٹرایکٹو گوگل میپس اور AIOU کیمپس نقشہ فوری کھولیں۔',
    mapCta: 'نقشہ کھولیں',
    adminEyebrow: 'یونیورسٹی سیکیورٹی اور انتظامیہ',
    adminTitle: 'انتظامی لاگ اِن',
    adminDesc: 'زائرین کا گیٹ رجسٹر دیکھنے، ایگزٹ کیو آر اسکین کرنے، اسکارٹ بھیجنے اور رکاوٹوں کی اطلاع اپ ڈیٹ کرنے کے لیے سائن ان کریں۔',
    adminCta: 'اسٹاف کنسول کھولیں',
  },
} as const;

export const JOURNEY_COPY = {
  en: {
    view3dMap: 'AIOU 3D Map',
    viewGoogleMap: 'Google Maps (AIOU)',
    viewSchematic: 'AIOU Campus Map',
    startJourney: 'Start Navigation',
    stopJourney: 'End Navigation',
    pauseNavigation: 'Pause',
    resumeNavigation: 'Resume',
    replayNavigation: 'Replay Route',
    followCamera: 'Follow Cam',
    resetCamera: 'Reset View',
    sameOriginWarning: 'Origin and destination are the same block. Select another destination first.',
    simulateGate1: 'Campus Walk Mode',
    usingLiveGps: 'Live GPS Tracking',
    usingSimulatedGps: 'AIOU Guided Walk',
    acquiringGps: 'Acquiring GPS position…',
    arrivedTitle: 'You have arrived at your destination',
    remaining: 'Remaining',
    bearing: 'Heading',
    eta: 'ETA',
    nextTurn: 'Next direction',
    recenter: 'Re-center on me',
  },
  ur: {
    view3dMap: 'AIOU تھری ڈی نقشہ',
    viewGoogleMap: 'گوگل میپس (AIOU)',
    viewSchematic: 'AIOU کیمپس نقشہ',
    startJourney: 'نیویگیشن شروع کریں',
    stopJourney: 'نیویگیشن ختم کریں',
    pauseNavigation: 'روکیں',
    resumeNavigation: 'جاری رکھیں',
    replayNavigation: 'دوبارہ شروع کریں',
    followCamera: 'کیمرہ ساتھ رکھیں',
    resetCamera: 'پورا کیمپس دیکھیں',
    sameOriginWarning: 'آغاز اور منزل ایک ہی عمارت ہے، براہ کرم مختلف منزل منتخب کریں۔',
    simulateGate1: 'کیمپس واک موڈ',
    usingLiveGps: 'لائیو GPS ٹریکنگ',
    usingSimulatedGps: 'AIOU رہنمائی سفر',
    acquiringGps: 'آپ کی لوکیشن معلوم کی جا رہی ہے…',
    arrivedTitle: 'آپ اپنی منزل تک پہنچ چکے ہیں',
    remaining: 'باقی فاصلہ',
    bearing: 'سمت',
    eta: 'متوقع وقت',
    nextTurn: 'اگلا موڑ',
    recenter: 'اپنی لوکیشن پر آئیں',
  },
} as const;

export const CHECKOUT_COPY = {
  en: {
    btnCheckout: 'Check Out Visitor Pass',
    btnBusy: 'Checking Out…',
    completedBanner: 'Visitor checked out via QR pass',
    statusInside: 'On Campus · Active Pass',
    statusOut: 'Checked Out · Exit Logged',
    exitTimestamp: 'Exit time',
    checkedOutBy: 'Checked out via',
    hintActive:
      'When leaving campus, tap Check Out Visitor Pass below or let the gate attendant scan this QR code to log your exit immediately.',
  },
  ur: {
    btnCheckout: 'وزٹر پاس چیک آؤٹ کریں',
    btnBusy: 'چیک آؤٹ ہو رہا ہے…',
    completedBanner: 'کیو آر پاس کے ذریعے چیک آؤٹ مکمل ہو گیا',
    statusInside: 'کیمپس میں موجود · فعال پاس',
    statusOut: 'چیک آؤٹ مکمل · اخراج محفوظ',
    exitTimestamp: 'اخراج کا وقت',
    checkedOutBy: 'چیک آؤٹ ذریعہ',
    hintActive:
      'کیمپس سے نکلتے وقت نیچے دیے گئے چیک آؤٹ بٹن پر کلک کریں یا گیٹ اسٹاف کو یہ کیو آر کوڈ اسکین کروائیں۔',
  },
} as const;

