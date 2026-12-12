import { useEffect, useState } from 'react';
import { CheckCircle2, Accessibility, Phone, X } from 'lucide-react';
import type { AppLanguage, Building, EscortAssistanceType, EscortRequest } from '../types/campus';
import { ApiError, submitEscortRequest } from '../utils/api';
import { getLocalizedBuildingName } from '../utils/i18n';
import { formatPakPhone, validateEscortRequestInput } from '../utils/validation';

interface EscortRequestModalProps {
  open: boolean;
  institutionId: string;
  facilitationPhone: string;
  emergencyPhone: string;
  buildings: Building[];
  language: AppLanguage;
  initialPickupId?: string;
  initialDestinationId?: string;
  onClose: () => void;
}

const ASSISTANCE_OPTIONS: Array<{
  value: EscortAssistanceType;
  en: string;
  ur: string;
  hintEn: string;
  hintUr: string;
}> = [
  {
    value: 'wheelchair_shuttle',
    en: 'Wheelchair Shuttle Van',
    ur: 'وہیل چیئر شٹل وین',
    hintEn: 'Ramped campus shuttle pickup to building entrance',
    hintUr: 'ریمپ والی شٹل کے ذریعے عمارت کے دروازے تک رسائی',
  },
  {
    value: 'visual_guide',
    en: 'Visual Guide Escort',
    ur: 'بصری رہنمائی اسکارٹ',
    hintEn: 'Trained student-affairs volunteer walks along tactile path',
    hintUr: 'تربیت یافتہ عملہ یا رضاکار کے ساتھ پیدل رہنمائی',
  },
  {
    value: 'medical_priority',
    en: 'Urgent / Medical Priority',
    ur: 'فوری / طبی ترجیح',
    hintEn: 'Fast-track dispatch via Medical Center & Gate Security',
    hintUr: 'میڈیکل سینٹر اور سیکیورٹی کی جانب سے فوری مدد',
  },
];

export function EscortRequestModal({
  open,
  institutionId,
  facilitationPhone,
  emergencyPhone,
  buildings,
  language,
  initialPickupId,
  initialDestinationId,
  onClose,
}: EscortRequestModalProps) {
  const isUr = language === 'ur';
  const defaultPickup = initialPickupId || 'aiou-gate-1';
  const defaultDest =
    initialDestinationId && initialDestinationId !== defaultPickup
      ? initialDestinationId
      : 'aiou-facilitation';

  const [requesterName, setRequesterName] = useState('');
  const [phone, setPhone] = useState('');
  const [pickupBuildingId, setPickupBuildingId] = useState(defaultPickup);
  const [destinationBuildingId, setDestinationBuildingId] = useState(defaultDest);
  const [assistanceType, setAssistanceType] = useState<EscortAssistanceType>('wheelchair_shuttle');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdRequest, setCreatedRequest] = useState<EscortRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    const pickup = initialPickupId || 'aiou-gate-1';
    const dest =
      initialDestinationId && initialDestinationId !== pickup
        ? initialDestinationId
        : 'aiou-facilitation';
    setPickupBuildingId(pickup);
    setDestinationBuildingId(dest);
    setAssistanceType('wheelchair_shuttle');
    setNotes('');
    setFieldErrors({});
    setError(null);
    setCreatedRequest(null);
  }, [open, initialPickupId, initialDestinationId]);

  if (!open) return null;

  const sortedBuildings = [...buildings].sort((a, b) => {
    if (a.isGate !== b.isGate) return a.isGate ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errors = validateEscortRequestInput({
      requesterName,
      phone,
      pickupBuildingId,
      destinationBuildingId,
      assistanceType,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError(
        isUr
          ? 'براہِ کرم نمایاں کردہ ضروری معلومات مکمل کریں۔'
          : 'Complete the highlighted required fields.',
      );
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await submitEscortRequest({
        institution_id: institutionId,
        requesterName: requesterName.trim(),
        phone,
        pickupBuildingId,
        destinationBuildingId,
        assistanceType,
        notes: notes.trim(),
      });
      setCreatedRequest(res.request);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setError(
          isUr ? 'اسکارٹ کی درخواست جمع نہ ہو سکی۔' : 'Unable to send escort request right now.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F18]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="escort-modal-title"
      dir={isUr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white border border-[#D4DDD7] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-[#ECF5F0] text-[#0B5D3B] inline-flex items-center justify-center shrink-0">
              <Accessibility className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="escort-modal-title" className="font-display text-lg font-semibold text-[#0F1F18]">
                {isUr ? 'وہیل چیئر یا اسکارٹ مدد کی درخواست' : 'Request wheelchair escort or shuttle'}
              </h2>
              <p className="mt-0.5 text-xs text-[#54665D]">
                {isUr
                  ? 'علامہ اقبال اوپن یونیورسٹی سیکٹر H-8 سہولت و سیکیورٹی ڈیسک'
                  : 'Dispatched directly to AIOU Sector H-8 Gate Control & Facilitation Unit.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={isUr ? 'بند کریں' : 'Close escort modal'}
            onClick={onClose}
            className="p-1.5 rounded-md text-[#54665D] hover:bg-[#EEF3F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {createdRequest ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#0B5D3B]/35 bg-[#F2F8F4] p-4 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B5D3B]">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                {isUr ? 'درخواست سیکیورٹی ڈیسک کو موصول ہو گئی ہے' : 'Escort request logged for dispatch'}
              </p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0F1F18]" data-testid="escort-ticket-code">
                {createdRequest.ticketCode}
              </p>
              <p className="text-xs text-[#2D4036]">
                {createdRequest.pickupLabel} → {createdRequest.destinationName}
              </p>
            </div>

            <div className="rounded-lg border border-[#DDE4DF] bg-[#FAFBF9] p-3.5 text-xs text-[#374A41] space-y-1.5">
              <p className="font-semibold text-[#0F1F18] inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#0B5D3B]" aria-hidden="true" />
                {isUr ? 'فوری رابطہ نمبرز (AIOU H-8)' : 'AIOU H-8 Direct Assistance Numbers'}
              </p>
              <p className="font-mono tabular-nums">
                {isUr ? 'سہولت ڈیسک:' : 'Facilitation Desk:'} {facilitationPhone} ·{' '}
                {isUr ? 'ایمرجنسی سیکیورٹی:' : 'Emergency Security:'} {emergencyPhone}
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg cursor-pointer"
              >
                {isUr ? 'مکمل' : 'Done'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            {error && (
              <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
                {error}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="esc-name" className="block text-xs font-medium text-[#2E4037] mb-1">
                  {isUr ? 'مکمل نام' : 'Full name'}
                </label>
                <input
                  id="esc-name"
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  placeholder={isUr ? 'مثلاً حافظ عثمان طارق' : 'e.g., Hafiz Usman Tariq'}
                  className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
                />
                {fieldErrors.requesterName && (
                  <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.requesterName}</p>
                )}
              </div>

              <div>
                <label htmlFor="esc-phone" className="block text-xs font-medium text-[#2E4037] mb-1">
                  {isUr ? 'موبائل نمبر' : 'Mobile number'}
                </label>
                <input
                  id="esc-phone"
                  type="tel"
                  dir="ltr"
                  required
                  value={phone}
                  onChange={(e) => setPhone(formatPakPhone(e.target.value))}
                  placeholder="0300-1234567"
                  className="w-full h-10 px-3 font-mono tabular-nums text-sm border border-[#CED7D1] rounded-lg"
                />
                {fieldErrors.phone && (
                  <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.phone}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="esc-pickup" className="block text-xs font-medium text-[#2E4037] mb-1">
                  {isUr ? 'پک اپ مقام (گیٹ / عمارت)' : 'Pickup location'}
                </label>
                <select
                  id="esc-pickup"
                  value={pickupBuildingId}
                  onChange={(e) => setPickupBuildingId(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
                >
                  {sortedBuildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {getLocalizedBuildingName(b, language)} ({b.code})
                    </option>
                  ))}
                </select>
                {fieldErrors.pickupBuildingId && (
                  <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.pickupBuildingId}</p>
                )}
              </div>

              <div>
                <label htmlFor="esc-dest" className="block text-xs font-medium text-[#2E4037] mb-1">
                  {isUr ? 'منزل کی عمارت' : 'Destination'}
                </label>
                <select
                  id="esc-dest"
                  value={destinationBuildingId}
                  onChange={(e) => setDestinationBuildingId(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
                >
                  {sortedBuildings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {getLocalizedBuildingName(b, language)} ({b.code})
                    </option>
                  ))}
                </select>
                {fieldErrors.destinationBuildingId && (
                  <p className="mt-1 text-xs text-[#B42318]">{fieldErrors.destinationBuildingId}</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#2E4037]">
                {isUr ? 'مدد کی نوعیت' : 'Assistance type'}
              </span>
              <div className="space-y-1.5">
                {ASSISTANCE_OPTIONS.map((opt) => {
                  const selected = assistanceType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setAssistanceType(opt.value)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isUr ? 'text-right' : 'text-left'
                      } ${
                        selected
                          ? 'bg-[#ECF5F0] border-[#0B5D3B] text-[#08472D]'
                          : 'bg-white border-[#D6DFDA] text-[#23352C] hover:bg-[#F7FAF8]'
                      }`}
                    >
                      <p className="text-xs font-semibold">{isUr ? opt.ur : opt.en}</p>
                      <p className="text-[11px] text-[#54665D] mt-0.5">{isUr ? opt.hintUr : opt.hintEn}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="esc-notes" className="block text-xs font-medium text-[#2E4037] mb-1">
                {isUr ? 'اضافی ہدایات (اختیاری)' : 'Brief notes (optional)'}
              </label>
              <input
                id="esc-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={240}
                placeholder={isUr ? 'مثلاً گیٹ 1 ریمپ کے پاس انتظار کر رہے ہیں' : 'e.g., Waiting near Gate 1 shaded pedestrian curb'}
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#2E4037] hover:bg-[#EEF3F0] rounded-lg cursor-pointer"
              >
                {isUr ? 'منسوخ' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? isUr
                    ? 'درخواست بھیجی جا رہی ہے…'
                    : 'Requesting…'
                  : isUr
                    ? 'اسکارٹ درخواست بھیجیں'
                    : 'Send Escort Request'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
