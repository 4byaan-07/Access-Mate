import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Camera,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Footprints,
  Languages,
  LogOut,
  Navigation,
  Printer,
  QrCode,
  Trash2,
  Upload,
} from 'lucide-react';
import { VEHICLE_TYPES, VISIT_PURPOSES } from '../data/aiouSeed';
import type {
  AppLanguage,
  ArrivalMode,
  DocumentType,
  GatePassReceipt,
  PublicCampusPayload,
} from '../types/campus';
import {
  ApiError,
  checkoutGatePassByReceipt,
  fetchGatePassByReceipt,
  submitGateEntry,
} from '../utils/api';
import {
  CHECKOUT_COPY,
  GATE_COPY,
  getLocalizedBuildingName,
  getLocalizedVehicleType,
  getLocalizedVisitPurpose,
} from '../utils/i18n';
import {
  formatCnic,
  formatPakPhone,
  formatPassTime,
  formatPassport,
  formatVehiclePlate,
  isAllowedIdPhotoMime,
  validateGateEntryInput,
  type GateEntryErrors,
} from '../utils/validation';
import { QrCodeGraphic } from './QrCodeGraphic';

interface GatePassViewProps {
  campus: PublicCampusPayload;
  initialGateId: string;
  initialMode: 'check-in' | 'standees';
  scannedViaLink: boolean;
  initialPassCode?: string | null;
  initialReceiptToken?: string | null;
  language: AppLanguage;
  onToggleLanguage: () => void;
  onOpenEscortModal: (pickupId?: string, destId?: string) => void;
  onNavigateFromGate: (gateId: string, destinationBuildingId: string) => void;
  onModeSync: (mode: 'check-in' | 'standees', gateId: string) => void;
}

async function compressImageFile(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (file.size <= 350_000) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 1200;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function GatePassView({
  campus,
  initialGateId,
  initialMode,
  scannedViaLink,
  initialPassCode = null,
  initialReceiptToken = null,
  language,
  onToggleLanguage,
  onOpenEscortModal,
  onNavigateFromGate,
  onModeSync,
}: GatePassViewProps) {
  const gt = GATE_COPY[language];
  const ct = CHECKOUT_COPY[language];
  const isUr = language === 'ur';
  const gates = useMemo(
    () =>
      campus.buildings
        .filter((b) => b.isGate)
        .sort((a, b) => (a.gateNumber ?? 0) - (b.gateNumber ?? 0)),
    [campus.buildings],
  );
  const destinations = useMemo(
    () =>
      campus.buildings
        .filter((b) => !b.isGate)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [campus.buildings],
  );

  const [tab, setTab] = useState<'check-in' | 'standees'>(initialMode);
  const [selectedGateId, setSelectedGateId] = useState<string>(
    gates.some((g) => g.id === initialGateId) ? initialGateId : (gates[0]?.id ?? ''),
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Visitor registration form state
  const [visitorName, setVisitorName] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>('cnic');
  const [documentNumber, setDocumentNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [purpose, setPurpose] = useState<string>(VISIT_PURPOSES[0]);
  const [purposeNotes, setPurposeNotes] = useState('');
  const [destinationBuildingId, setDestinationBuildingId] = useState<string>(
    destinations.find((d) => d.id === 'aiou-facilitation')?.id ?? destinations[0]?.id ?? '',
  );
  const [hostName, setHostName] = useState('');
  const [arrivalMode, setArrivalMode] = useState<ArrivalMode>('pedestrian');
  const [vehicleType, setVehicleType] = useState<string>(VEHICLE_TYPES[0]);
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [idPhotoDataUrl, setIdPhotoDataUrl] = useState('');
  const [idPhotoName, setIdPhotoName] = useState('');

  // Camera capture state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fieldErrors, setFieldErrors] = useState<GateEntryErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<GatePassReceipt | null>(null);
  const [loadingPass, setLoadingPass] = useState(false);
  const [copiedPassUrl, setCopiedPassUrl] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (gates.some((g) => g.id === initialGateId)) {
      setSelectedGateId(initialGateId);
    }
  }, [initialGateId, gates]);

  useEffect(() => {
    if (!initialPassCode || !initialReceiptToken) return;
    let active = true;
    setLoadingPass(true);
    setFormError(null);
    fetchGatePassByReceipt(initialPassCode, initialReceiptToken)
      .then((res) => {
        if (!active) return;
        setReceipt({ ...res, receiptToken: initialReceiptToken });
        setSelectedGateId(res.entry.gateId);
      })
      .catch((err) => {
        if (!active) return;
        setReceipt(null);
        setFormError(err instanceof ApiError ? err.message : 'Unable to verify this visitor gate pass.');
      })
      .finally(() => {
        if (active) setLoadingPass(false);
      });
    return () => {
      active = false;
    };
  }, [initialPassCode, initialReceiptToken]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const selectedGate = gates.find((g) => g.id === selectedGateId) ?? gates[0];

  const gateScanUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({
      view: 'gate-pass',
      mode: 'check-in',
      gate: selectedGate?.id ?? 'aiou-gate-1',
      institution: campus.institution.id,
    });
    return `${origin}/?${params.toString()}`;
  }, [selectedGate?.id, campus.institution.id]);

  const receiptQrPayload = useMemo(() => {
    if (!receipt) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({
      view: 'gate-pass',
      mode: 'pass',
      pass: receipt.entry.passCode,
      token: receipt.receiptToken,
      institution: receipt.entry.institution_id,
    });
    return `${origin}/?${params.toString()}`;
  }, [receipt]);

  const handleStartCamera = async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available on this browser. Upload an ID card image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Unable to access the camera. Grant permission or upload an ID card image below.');
    }
  };

  const handleCaptureSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera preview is still warming up. Wait a moment and capture again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
    setIdPhotoDataUrl(jpegUrl);
    setIdPhotoName('Captured from camera');
    setFieldErrors((prev) => ({ ...prev, hasIdPhoto: undefined }));
    stopCamera();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    if (!isAllowedIdPhotoMime(file.type)) {
      setFieldErrors((prev) => ({
        ...prev,
        hasIdPhoto: 'Select a JPG, PNG, or WebP photo of the CNIC or ID card.',
      }));
      return;
    }
    if (file.size > 6_000_000) {
      setFieldErrors((prev) => ({
        ...prev,
        hasIdPhoto: 'Image file must be under 6 MB.',
      }));
      return;
    }
    try {
      const encoded = await compressImageFile(file);
      setIdPhotoDataUrl(encoded);
      setIdPhotoName(file.name);
      setFieldErrors((prev) => ({ ...prev, hasIdPhoto: undefined }));
      stopCamera();
    } catch {
      setFieldErrors((prev) => ({
        ...prev,
        hasIdPhoto: 'Could not read the selected image file.',
      }));
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(gateScanUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleCopyPassUrl = async () => {
    if (!receiptQrPayload) return;
    try {
      await navigator.clipboard.writeText(receiptQrPayload);
      setCopiedPassUrl(true);
      setTimeout(() => setCopiedPassUrl(false), 2000);
    } catch {
      setCopiedPassUrl(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const errors = validateGateEntryInput({
      visitorName,
      documentType,
      documentNumber,
      phone,
      gateId: selectedGate?.id ?? '',
      purpose,
      purposeNotes,
      destinationBuildingId,
      arrivalMode,
      vehicleType,
      vehiclePlate,
      hasIdPhoto: Boolean(idPhotoDataUrl),
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Complete the highlighted required fields before checking in.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const created = await submitGateEntry({
        institution_id: campus.institution.id,
        gateId: selectedGate.id,
        visitorName: visitorName.trim(),
        documentType,
        documentNumber,
        phone,
        purpose,
        purposeNotes: purposeNotes.trim(),
        destinationBuildingId,
        hostName: hostName.trim(),
        arrivalMode,
        vehicleType: arrivalMode === 'vehicle' ? vehicleType : '',
        vehiclePlate: arrivalMode === 'vehicle' ? vehiclePlate : '',
        vehicleColor: arrivalMode === 'vehicle' ? vehicleColor.trim() : '',
        idPhotoDataUrl,
      });
      setReceipt(created);
      stopCamera();
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams({
          view: 'gate-pass',
          mode: 'pass',
          pass: created.entry.passCode,
          token: created.receiptToken,
          institution: created.entry.institution_id,
        });
        window.history.replaceState({}, '', `/?${params.toString()}`);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
        if (err.fieldErrors) {
          setFieldErrors(err.fieldErrors as GateEntryErrors);
        }
      } else {
        setFormError('Could not save gate entry. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQrPassCheckout = async () => {
    if (!receipt || receipt.entry.status === 'checked_out' || checkingOut) return;
    setCheckingOut(true);
    setCheckoutError(null);
    setCheckoutNotice(null);
    try {
      const updated = await checkoutGatePassByReceipt(
        receipt.entry.passCode,
        receipt.receiptToken,
        'Visitor QR Checkout',
      );
      setReceipt((prev) => (prev ? { ...prev, entry: updated.entry } : null));
      setCheckoutNotice(ct.completedBanner);
    } catch (err) {
      setCheckoutError(
        err instanceof ApiError ? err.message : 'Unable to check out this visitor gate pass.',
      );
    } finally {
      setCheckingOut(false);
    }
  };

  const handleResetForNextVisitor = () => {
    setReceipt(null);
    setVisitorName('');
    setDocumentNumber('');
    setPhone('');
    setPurpose(VISIT_PURPOSES[0]);
    setPurposeNotes('');
    setHostName('');
    setArrivalMode('pedestrian');
    setVehiclePlate('');
    setVehicleColor('');
    setIdPhotoDataUrl('');
    setIdPhotoName('');
    setFieldErrors({});
    setFormError(null);
    setCheckoutNotice(null);
    setCheckoutError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const switchMode = (next: 'check-in' | 'standees', gateId = selectedGateId) => {
    stopCamera();
    setTab(next);
    setSelectedGateId(gateId);
    onModeSync(next, gateId);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div
        dir={isUr ? 'rtl' : 'ltr'}
        className="flex flex-col md:flex-row md:items-end justify-between gap-4 no-print"
      >
        <div className="space-y-1">
          <p className="text-xs sm:text-sm text-[#4D6056]">
            {campus.institution.name} · {gt.digitalGateEntry} · {selectedGate?.shortLabel ?? 'Main Gate'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1F18]">
            {tab === 'standees' ? gt.titleStandees : gt.titleCheckIn}
          </h1>
          <p className="text-sm text-[#4B5D54] max-w-2xl">
            {tab === 'standees' ? gt.descStandees : gt.descCheckIn}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="gate-language-toggle"
            aria-pressed={isUr}
            onClick={onToggleLanguage}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isUr
                ? 'bg-[#0B5D3B] text-white border-[#0B5D3B]'
                : 'bg-white text-[#23352C] border-[#D4DDD7] hover:border-[#0B5D3B] hover:text-[#0B5D3B]'
            }`}
          >
            <Languages className="w-3.5 h-3.5" aria-hidden="true" />
            {isUr ? 'English' : 'اردو'}
          </button>

          <div
            className="flex items-center gap-1 p-1 bg-[#E9EEEB] rounded-lg w-fit shrink-0"
            role="tablist"
            aria-label="Gate pass sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'check-in'}
              onClick={() => switchMode('check-in')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'check-in'
                  ? 'bg-white text-[#0F1F18] shadow-xs'
                  : 'text-[#4B5D54] hover:text-[#0F1F18]'
              }`}
            >
              {scannedViaLink ? gt.tabCheckInForm : gt.tabCheckIn}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'standees'}
              onClick={() => switchMode('standees')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'standees'
                  ? 'bg-white text-[#0F1F18] shadow-xs'
                  : 'text-[#4B5D54] hover:text-[#0F1F18]'
              }`}
            >
              {gt.tabStandees}
            </button>
          </div>
        </div>
      </div>

      {tab === 'standees' && selectedGate && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
          {/* Gate checkpoint picker */}
          <div className="surface-panel bg-white border border-[#D8E0DA] rounded-xl divide-y divide-[#EAEFEA] no-print">
            <div className="p-4">
              <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
                Campus entrance checkpoints
              </h2>
              <p className="mt-0.5 text-xs text-[#5A6B62]">
                Each gate generates a unique URL so visitor logs tag the exact entry point automatically.
              </p>
            </div>
            {gates.map((gate) => {
              const active = gate.id === selectedGate.id;
              return (
                <button
                  key={gate.id}
                  type="button"
                  onClick={() => switchMode('standees', gate.id)}
                  aria-pressed={active}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    active ? 'bg-[#ECF5F0]' : 'hover:bg-[#F7F9F7]'
                  }`}
                >
                  <p className="text-xs font-mono font-medium text-[#0B5D3B]">
                    {gate.code} · {gate.vehicleEntryAllowed ? 'Pedestrian & Vehicle' : 'Pedestrian'}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F1F18]">{gate.name}</p>
                  <p className="mt-1 text-xs text-[#54665D]">{gate.hours}</p>
                </button>
              );
            })}
          </div>

          {/* Printable Gate Standee Poster */}
          <div className="print-surface surface-panel bg-white border border-[#D8E0DA] rounded-xl p-6 sm:p-8">
            <div className="flex flex-col md:flex-row items-center md:items-start gap-8">
              <div className="flex flex-col items-center shrink-0">
                <QrCodeGraphic
                  value={gateScanUrl}
                  size={224}
                  label={`QR code for ${selectedGate.name} visitor self-registration`}
                />
                <p className="mt-2.5 font-mono text-xs text-[#4D6056]">{selectedGate.code} · {campus.institution.shortName}</p>
              </div>

              <div className="flex-1 space-y-4 text-center md:text-left min-w-0">
                <div>
                  <p className="text-xs font-medium text-[#0B5D3B]">
                    {campus.institution.name} · Sector H-8, Islamabad
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[#0F1F18]">
                    {selectedGate.name}
                  </h2>
                  <p className="mt-1 text-sm text-[#495B52]">
                    Scan with your phone camera before entering campus to create your digital visitor pass.
                  </p>
                </div>

                <ol className="text-left text-xs sm:text-sm text-[#2A3C33] space-y-2 border-y border-[#E7ECE8] py-4 list-decimal list-inside">
                  <li>Enter your full name, mobile number, destination office, and visit purpose.</li>
                  <li>Type your 13-digit CNIC (or passport) number and capture a photo of your ID card.</li>
                  <li>If arriving by car, bike, or van, switch to Vehicle and record the number plate.</li>
                  <li>Show the issued digital pass code at the barrier and follow step-free directions.</li>
                </ol>

                <div className="no-print space-y-3">
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#F5F8F6] border border-[#DCE4DF]">
                    <span className="font-mono text-[11px] text-[#3F5148] truncate flex-1">
                      {gateScanUrl}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F1F18] bg-white border border-[#CFD8D2] rounded-md hover:bg-[#EEF3F0] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#156F42]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedUrl ? 'Copied' : 'Copy Link'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => switchMode('check-in', selectedGate.id)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" aria-hidden="true" />
                      Open Visitor Registration
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#102019] border border-[#CFD8D2] bg-white hover:bg-[#F3F6F4] rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      <Printer className="w-4 h-4" aria-hidden="true" />
                      Print Standee
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'check-in' && loadingPass && !receipt && (
        <div className="max-w-xl mx-auto surface-panel bg-white border border-[#D8E0DA] rounded-xl p-8 text-center text-sm text-[#4D6056]">
          Verifying digital gate pass…
        </div>
      )}

      {tab === 'check-in' && !loadingPass && !receipt && (
        <div className="max-w-2xl mx-auto" dir={isUr ? 'rtl' : 'ltr'}>
          <form
            onSubmit={handleSubmit}
            noValidate
            className="surface-panel bg-white border border-[#D8E0DA] rounded-xl divide-y divide-[#E7ECE8]"
          >
            {formError && (
              <div role="alert" className="p-4 bg-[#FEF2F2] text-sm text-[#8A1C14]">
                {formError}
              </div>
            )}

            {/* Gate checkpoint selection */}
            <div className="p-5 sm:p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#0F1F18]">
                {gt.section1}
              </h2>
              <div>
                <label htmlFor="vp-gate" className="block text-xs font-medium text-[#374A41] mb-1">
                  {gt.gateLabel}
                </label>
                <select
                  id="vp-gate"
                  value={selectedGateId}
                  onChange={(e) => setSelectedGateId(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-[#F8FAF8] border border-[#CED7D1] rounded-lg text-[#0F1F18] focus:bg-white focus:border-[#0B5D3B]"
                >
                  {gates.map((gate) => (
                    <option key={gate.id} value={gate.id}>
                      {getLocalizedBuildingName(gate, language)}
                    </option>
                  ))}
                </select>
                {fieldErrors.gateId && (
                  <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.gateId}</p>
                )}
              </div>
            </div>

            {/* Visitor identity & CNIC photo */}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#0F1F18]">
                  {gt.section2}
                </h2>
                <div className="flex items-center gap-1 p-0.5 bg-[#EBF0EC] rounded-md" role="group" aria-label="Identity document type">
                  <button
                    type="button"
                    aria-pressed={documentType === 'cnic'}
                    onClick={() => {
                      setDocumentType('cnic');
                      setDocumentNumber('');
                      setFieldErrors((p) => ({ ...p, documentNumber: undefined }));
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                      documentType === 'cnic'
                        ? 'bg-white text-[#0F1F18] shadow-xs'
                        : 'text-[#4B5D54]'
                    }`}
                  >
                    {gt.cnicBtn}
                  </button>
                  <button
                    type="button"
                    aria-pressed={documentType === 'passport'}
                    onClick={() => {
                      setDocumentType('passport');
                      setDocumentNumber('');
                      setFieldErrors((p) => ({ ...p, documentNumber: undefined }));
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                      documentType === 'passport'
                        ? 'bg-white text-[#0F1F18] shadow-xs'
                        : 'text-[#4B5D54]'
                    }`}
                  >
                    {gt.passportBtn}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="vp-name" className="block text-xs font-medium text-[#374A41] mb-1">
                  {gt.fullName}
                </label>
                <input
                  id="vp-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={visitorName}
                  onChange={(e) => {
                    setVisitorName(e.target.value);
                    if (fieldErrors.visitorName) setFieldErrors((p) => ({ ...p, visitorName: undefined }));
                  }}
                  placeholder={gt.fullNamePlaceholder}
                  className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                />
                {fieldErrors.visitorName && (
                  <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.visitorName}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vp-doc" className="block text-xs font-medium text-[#374A41] mb-1">
                    {documentType === 'cnic' ? gt.cnicNumber : gt.passportNumber}
                  </label>
                  <input
                    id="vp-doc"
                    type="text"
                    dir="ltr"
                    inputMode={documentType === 'cnic' ? 'numeric' : 'text'}
                    required
                    value={documentNumber}
                    onChange={(e) => {
                      const next =
                        documentType === 'cnic'
                          ? formatCnic(e.target.value)
                          : formatPassport(e.target.value);
                      setDocumentNumber(next);
                      if (fieldErrors.documentNumber) {
                        setFieldErrors((p) => ({ ...p, documentNumber: undefined }));
                      }
                    }}
                    placeholder={documentType === 'cnic' ? '61101-1234567-1' : 'AB1234567'}
                    className="w-full h-11 px-3 font-mono tabular-nums text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                  />
                  {fieldErrors.documentNumber && (
                    <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.documentNumber}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="vp-phone" className="block text-xs font-medium text-[#374A41] mb-1">
                    {gt.mobileNumber}
                  </label>
                  <input
                    id="vp-phone"
                    type="tel"
                    dir="ltr"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(formatPakPhone(e.target.value));
                      if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
                    }}
                    placeholder="0300-1234567"
                    className="w-full h-11 px-3 font-mono tabular-nums text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              {/* CNIC / ID Card Photo capture or upload */}
              <div className="space-y-2">
                <label htmlFor="vp-id-upload" className="block text-xs font-medium text-[#374A41]">
                  {documentType === 'cnic' ? gt.cnicPhotoLabel : gt.passportPhotoLabel}
                </label>

                <input
                  ref={fileInputRef}
                  id="vp-id-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handleFileSelected}
                  className="sr-only"
                />

                {!idPhotoDataUrl && !cameraOpen && (
                  <div className="rounded-lg border border-dashed border-[#B7C4BC] bg-[#F8FAF8] p-4 sm:p-5 text-center space-y-3">
                    <p className="text-xs text-[#4C5E55]">
                      {gt.photoHint}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleStartCamera}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0F1F18] bg-white border border-[#C9D3CD] rounded-lg hover:bg-[#EEF3F0] cursor-pointer"
                      >
                        <Camera className="w-4 h-4" aria-hidden="true" />
                        {gt.takePhoto}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0B5D3B] bg-[#ECF5F0] hover:bg-[#DCECE3] rounded-lg cursor-pointer"
                      >
                        <Upload className="w-4 h-4" aria-hidden="true" />
                        {gt.uploadPhoto}
                      </button>
                    </div>
                  </div>
                )}

                {cameraOpen && (
                  <div className="rounded-lg border border-[#CED7D1] overflow-hidden bg-[#102019]">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full max-h-64 object-cover"
                    />
                    <div className="p-3 bg-white flex items-center justify-between gap-2 border-t border-[#E2E8E4]">
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="px-3 py-2 text-xs font-medium text-[#3B4D44] hover:bg-[#EEF3F0] rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleCaptureSnapshot}
                        className="px-4 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg cursor-pointer"
                      >
                        Capture ID Photo
                      </button>
                    </div>
                  </div>
                )}

                {idPhotoDataUrl && (
                  <div className="rounded-lg border border-[#CFD8D2] bg-[#F8FAF8] p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                    <img
                      src={idPhotoDataUrl}
                      alt="Uploaded visitor identity card preview"
                      className="w-full sm:w-36 h-24 object-cover rounded-md border border-[#D8E0DA] bg-white"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-[#156F42]">{gt.photoAttached}</p>
                      <p className="text-xs text-[#54665D] truncate mt-0.5">{idPhotoName}</p>
                      <div className="mt-2.5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-medium text-[#0B5D3B] hover:underline underline-offset-2 cursor-pointer"
                        >
                          {gt.replacePhoto}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIdPhotoDataUrl('');
                            setIdPhotoName('');
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#B42318] hover:underline underline-offset-2 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {gt.removePhoto}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {cameraError && <p className="text-xs text-[#9A5B00]">{cameraError}</p>}
                {fieldErrors.hasIdPhoto && (
                  <p className="text-xs text-[#B42318]">{fieldErrors.hasIdPhoto}</p>
                )}
              </div>
            </div>

            {/* Visit purpose & destination */}
            <div className="p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#0F1F18]">
                {gt.section3}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vp-purpose" className="block text-xs font-medium text-[#374A41] mb-1">
                    {gt.purposeLabel}
                  </label>
                  <select
                    id="vp-purpose"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg text-[#0F1F18] focus:border-[#0B5D3B]"
                  >
                    {VISIT_PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {getLocalizedVisitPurpose(p, language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="vp-destination" className="block text-xs font-medium text-[#374A41] mb-1">
                    {gt.destinationLabel}
                  </label>
                  <select
                    id="vp-destination"
                    value={destinationBuildingId}
                    onChange={(e) => setDestinationBuildingId(e.target.value)}
                    className="w-full h-11 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg text-[#0F1F18] focus:border-[#0B5D3B]"
                  >
                    {destinations.map((b) => (
                      <option key={b.id} value={b.id}>
                        {getLocalizedBuildingName(b, language)} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="vp-host" className="block text-xs font-medium text-[#374A41] mb-1">
                    {gt.hostLabel}
                  </label>
                  <input
                    id="vp-host"
                    type="text"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder={gt.hostPlaceholder}
                    className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                  />
                </div>

                <div>
                  <label htmlFor="vp-notes" className="block text-xs font-medium text-[#374A41] mb-1">
                    {gt.notesLabel} {purpose === 'Other' ? gt.notesRequired : gt.notesOptional}
                  </label>
                  <input
                    id="vp-notes"
                    type="text"
                    value={purposeNotes}
                    onChange={(e) => {
                      setPurposeNotes(e.target.value);
                      if (fieldErrors.purposeNotes) setFieldErrors((p) => ({ ...p, purposeNotes: undefined }));
                    }}
                    placeholder={gt.notesPlaceholder}
                    className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                  />
                  {fieldErrors.purposeNotes && (
                    <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.purposeNotes}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Arrival mode & conditional vehicle plate */}
            <div className="p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#0F1F18]">
                {gt.section4}
              </h2>

              <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Visitor arrival mode">
                <button
                  type="button"
                  aria-pressed={arrivalMode === 'pedestrian'}
                  onClick={() => {
                    setArrivalMode('pedestrian');
                    setFieldErrors((p) => ({ ...p, vehiclePlate: undefined, vehicleType: undefined }));
                  }}
                  className={`flex items-center justify-center gap-2 h-11 px-4 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                    arrivalMode === 'pedestrian'
                      ? 'bg-[#ECF5F0] border-[#0B5D3B] text-[#08472D]'
                      : 'bg-white border-[#D3DCD6] text-[#35473E] hover:bg-[#F6F8F6]'
                  }`}
                >
                  <Footprints className="w-4 h-4" aria-hidden="true" />
                  {gt.onFoot}
                </button>
                <button
                  type="button"
                  aria-pressed={arrivalMode === 'vehicle'}
                  onClick={() => setArrivalMode('vehicle')}
                  className={`flex items-center justify-center gap-2 h-11 px-4 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                    arrivalMode === 'vehicle'
                      ? 'bg-[#ECF5F0] border-[#0B5D3B] text-[#08472D]'
                      : 'bg-white border-[#D3DCD6] text-[#35473E] hover:bg-[#F6F8F6]'
                  }`}
                >
                  <Car className="w-4 h-4" aria-hidden="true" />
                  {gt.withVehicle}
                </button>
              </div>

              {arrivalMode === 'vehicle' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
                  <div>
                    <label htmlFor="vp-plate" className="block text-xs font-medium text-[#374A41] mb-1">
                      {gt.vehiclePlateLabel}
                    </label>
                    <input
                      id="vp-plate"
                      type="text"
                      dir="ltr"
                      required
                      value={vehiclePlate}
                      onChange={(e) => {
                        setVehiclePlate(formatVehiclePlate(e.target.value));
                        if (fieldErrors.vehiclePlate) {
                          setFieldErrors((p) => ({ ...p, vehiclePlate: undefined }));
                        }
                      }}
                      placeholder="ICT-4821"
                      className="w-full h-11 px-3 font-mono uppercase tabular-nums text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                    />
                    {fieldErrors.vehiclePlate && (
                      <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.vehiclePlate}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="vp-vtype" className="block text-xs font-medium text-[#374A41] mb-1">
                      {gt.vehicleTypeLabel}
                    </label>
                    <select
                      id="vp-vtype"
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value)}
                      className="w-full h-11 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg text-[#0F1F18] focus:border-[#0B5D3B]"
                    >
                      {VEHICLE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {getLocalizedVehicleType(t, language)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="vp-vcolor" className="block text-xs font-medium text-[#374A41] mb-1">
                      {gt.vehicleColorLabel}
                    </label>
                    <input
                      id="vp-vcolor"
                      type="text"
                      value={vehicleColor}
                      onChange={(e) => setVehicleColor(e.target.value)}
                      placeholder={gt.vehicleColorPlaceholder}
                      className="w-full h-11 px-3 text-sm border border-[#CED7D1] rounded-lg text-[#0F1F18] placeholder:text-[#74857C] focus:border-[#0B5D3B]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 bg-[#F8FAF8] flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-b-xl">
              <p className="text-xs text-[#54665D]">
                {gt.footerNote}
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-6 py-3 text-sm font-semibold text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {submitting ? gt.submitBusy : gt.submitBtn}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Issued Digital Visitor Pass Receipt */}
      {tab === 'check-in' && receipt && (
        <div className="max-w-xl mx-auto" dir={isUr ? 'rtl' : 'ltr'}>
          <section
            aria-labelledby="pass-issued-heading"
            className="print-surface surface-panel bg-white border border-[#0B5D3B]/45 rounded-xl overflow-hidden"
          >
            <div className={`${receipt.entry.status === 'checked_out' ? 'bg-[#3B4D44]' : 'bg-[#0B5D3B]'} text-white p-5 sm:p-6 flex items-start justify-between gap-4`}>
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D6EFE2]">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  {receipt.entry.status === 'checked_out' ? gt.passCheckedOut : gt.passLogged}
                </p>
                <h2 id="pass-issued-heading" className="mt-1 font-display text-2xl font-bold" dir="ltr">
                  {receipt.entry.passCode}
                </h2>
                <p className="mt-0.5 text-xs text-[#DCEEE4]">
                  {receipt.institutionName} · {receipt.entry.gateName}
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-[#E5F4EC] text-right shrink-0" dir="ltr">
                {receipt.entry.status === 'checked_out' ? 'Checked out' : 'Checked in'}<br />
                {formatPassTime(receipt.entry.exitTime ?? receipt.entry.entryTime)}
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <QrCodeGraphic
                  value={receiptQrPayload}
                  size={156}
                  label={`Digital gate pass QR for ${receipt.entry.passCode}`}
                  className="shrink-0"
                />
                <dl className="w-full grid grid-cols-1 gap-2.5 text-sm">
                  <div>
                    <dt className="text-xs text-[#5D6E65]">Visitor name</dt>
                    <dd className="font-semibold text-[#0F1F18]">{receipt.entry.visitorName}</dd>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-xs text-[#5D6E65]">
                        {receipt.entry.documentType === 'cnic' ? 'CNIC (masked)' : 'Passport (masked)'}
                      </dt>
                      <dd
                        dir="ltr"
                        className={`font-mono text-xs tabular-nums font-medium text-[#0F1F18] mt-0.5 ${isUr ? 'text-right' : ''}`}
                      >
                        {receipt.entry.documentMasked}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#5D6E65]">Mobile</dt>
                      <dd
                        dir="ltr"
                        className={`font-mono text-xs tabular-nums text-[#0F1F18] mt-0.5 ${isUr ? 'text-right' : ''}`}
                      >
                        {receipt.entry.phone}
                      </dd>
                    </div>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5D6E65]">ID card photo</dt>
                    <dd className="text-xs font-medium text-[#156F42]">
                      Captured & linked privately to gate desk
                    </dd>
                  </div>
                </dl>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E6ECE8] text-sm">
                <div>
                  <dt className="text-xs text-[#5D6E65]">Destination</dt>
                  <dd className="font-medium text-[#0F1F18] mt-0.5">{receipt.entry.destinationName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5D6E65]">Purpose</dt>
                  <dd className="text-[#0F1F18] mt-0.5">
                    {receipt.entry.purpose}
                    {receipt.entry.purposeNotes ? ` — ${receipt.entry.purposeNotes}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5D6E65]">Arrival mode</dt>
                  <dd className="text-[#0F1F18] mt-0.5">
                    {receipt.entry.arrivalMode === 'vehicle'
                      ? `${receipt.entry.vehicleType}${receipt.entry.vehicleColor ? ` · ${receipt.entry.vehicleColor}` : ''}`
                      : 'On foot (pedestrian lane)'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#5D6E65]">Vehicle number plate</dt>
                  <dd
                    dir="ltr"
                    className={`font-mono tabular-nums font-semibold text-[#0F1F18] mt-0.5 ${isUr ? 'text-right' : ''}`}
                  >
                    {receipt.entry.vehiclePlate || 'Not applicable'}
                  </dd>
                </div>
                {receipt.entry.status === 'checked_out' && receipt.entry.exitTime && (
                  <>
                    <div>
                      <dt className="text-xs text-[#5D6E65]">{ct.exitTimestamp}</dt>
                      <dd
                        dir="ltr"
                        className={`font-mono text-xs tabular-nums font-semibold text-[#0F1F18] mt-0.5 ${isUr ? 'text-right' : ''}`}
                      >
                        {formatPassTime(receipt.entry.exitTime)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#5D6E65]">{ct.checkedOutBy}</dt>
                      <dd className="text-[#0F1F18] font-medium mt-0.5">
                        {receipt.entry.checkedOutBy || 'Visitor QR Checkout'}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <div
                data-testid="qr-pass-status-banner"
                className={`rounded-lg border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                  receipt.entry.status === 'checked_out'
                    ? 'bg-[#EEF3F0] border-[#C5D1CA] text-[#24372E]'
                    : 'bg-[#F5F8F6] border-[#DCE5DF] text-[#495C52]'
                }`}
              >
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      receipt.entry.status === 'checked_out' ? 'bg-[#52665C]' : 'bg-[#156F42]'
                    }`}
                  />
                  {receipt.entry.status === 'checked_out' ? ct.statusOut : ct.statusInside}
                </span>
                <span className="font-mono text-[11px] text-[#5D6E65]" dir="ltr">
                  {receipt.entry.passCode}
                </span>
              </div>

              {checkoutNotice && (
                <div
                  role="status"
                  className="bg-[#ECF5F0] border border-[#0B5D3B]/35 text-[#08472D] rounded-lg px-3.5 py-2.5 text-xs font-medium"
                >
                  {checkoutNotice}
                </div>
              )}

              {checkoutError && (
                <div
                  role="alert"
                  className="bg-[#FEF2F2] border border-[#F5C2C0] text-[#991B1B] rounded-lg px-3.5 py-2.5 text-xs font-medium"
                >
                  {checkoutError}
                </div>
              )}

              {receipt.entry.status === 'checked_in' && (
                <p className="text-xs text-[#56685F] bg-[#F5F8F6] border border-[#E1E8E3] rounded-lg p-3">
                  {ct.hintActive}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 no-print">
                {receipt.entry.status === 'checked_in' && (
                  <button
                    type="button"
                    data-testid="qr-pass-checkout-btn"
                    disabled={checkingOut}
                    onClick={handleQrPassCheckout}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1D352A] hover:bg-[#0F1F18] rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    {checkingOut ? ct.btnBusy : ct.btnCheckout}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onNavigateFromGate(receipt.entry.gateId, receipt.entry.destinationBuildingId)
                  }
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg cursor-pointer"
                >
                  <Navigation className="w-4 h-4" aria-hidden="true" />
                  {gt.navigateDest}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenEscortModal(receipt.entry.gateId, receipt.entry.destinationBuildingId)
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#08472D] border border-[#0B5D3B] bg-[#ECF5F0] hover:bg-[#DCECE3] rounded-lg cursor-pointer"
                >
                  <Accessibility className="w-4 h-4" aria-hidden="true" />
                  {gt.requestEscort}
                </button>
                <button
                  type="button"
                  onClick={handleCopyPassUrl}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#102019] border border-[#CFD8D2] bg-white hover:bg-[#F3F6F4] rounded-lg cursor-pointer"
                >
                  {copiedPassUrl ? <Check className="w-4 h-4 text-[#156F42]" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  {copiedPassUrl ? gt.copiedPassLink : gt.copyPassLink}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#102019] border border-[#CFD8D2] bg-white hover:bg-[#F3F6F4] rounded-lg cursor-pointer"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  {gt.printPass}
                </button>
              </div>
              <div className="text-center no-print">
                <button
                  type="button"
                  onClick={handleResetForNextVisitor}
                  className="text-xs font-medium text-[#4D6056] hover:text-[#0B5D3B] underline underline-offset-2 cursor-pointer"
                >
                  {gt.registerAnother}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
