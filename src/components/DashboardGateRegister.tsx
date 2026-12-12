import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Eye, EyeOff, LogOut, QrCode, Search, ShieldAlert, X } from 'lucide-react';
import type { Building, GateEntryPublic } from '../types/campus';
import {
  ApiError,
  checkoutAdminGateEntry,
  fetchAdminGateEntryPhotoBlob,
  revealAdminGateEntryDocument,
} from '../utils/api';
import { extractGuardLookupTerm, formatPassTime } from '../utils/validation';

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>;
}

interface DashboardGateRegisterProps {
  institutionId: string;
  authToken: string;
  entries: GateEntryPublic[];
  gates: Building[];
  loading: boolean;
  onEntryUpdated: (entry: GateEntryPublic) => void;
  onOpenWalkInCheckIn: () => void;
}

export function DashboardGateRegister({
  institutionId,
  authToken,
  entries,
  gates,
  loading,
  onEntryUpdated,
  onOpenWalkInCheckIn,
}: DashboardGateRegisterProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'checked_out'>('all');
  const [gateFilter, setGateFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'vehicle' | 'pedestrian'>('all');
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  const [selected, setSelected] = useState<GateEntryPublic | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [revealedDoc, setRevealedDoc] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [guardQuery, setGuardQuery] = useState('');
  const [guardLookupMessage, setGuardLookupMessage] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (gateFilter !== 'all' && entry.gateId !== gateFilter) return false;
      if (modeFilter !== 'all' && entry.arrivalMode !== modeFilter) return false;
      if (flaggedOnly && !entry.watchlistMatch && !entry.isOverdue) return false;
      if (!q) return true;
      return (
        entry.visitorName.toLowerCase().includes(q) ||
        entry.passCode.toLowerCase().includes(q) ||
        entry.vehiclePlate.toLowerCase().includes(q) ||
        entry.phone.toLowerCase().includes(q) ||
        entry.documentMasked.toLowerCase().includes(q) ||
        entry.documentLast4.toLowerCase().includes(q) ||
        entry.destinationName.toLowerCase().includes(q) ||
        entry.purpose.toLowerCase().includes(q)
      );
    });
  }, [entries, search, statusFilter, gateFilter, modeFilter, flaggedOnly]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setRevealedDoc(null);
    setPhotoError(null);

    if (!selected || !selected.hasIdPhoto) {
      setPhotoUrl(null);
      setPhotoLoading(false);
      return;
    }

    setPhotoLoading(true);
    fetchAdminGateEntryPhotoBlob(institutionId, selected.id, authToken)
      .then((url) => {
        objectUrl = url;
        if (active) {
          setPhotoUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch(() => {
        if (active) {
          setPhotoUrl(null);
          setPhotoError('Unable to retrieve ID card image.');
        }
      })
      .finally(() => {
        if (active) setPhotoLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected?.id, selected?.hasIdPhoto, institutionId, authToken]);

  const handleCheckout = async (entry: GateEntryPublic) => {
    setActionError(null);
    setActionBusyId(entry.id);
    try {
      const { entry: updated } = await checkoutAdminGateEntry(institutionId, entry.id, authToken);
      onEntryUpdated(updated);
      if (selected?.id === updated.id) {
        setSelected(updated);
      }
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to mark visitor checked out.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleReveal = async () => {
    if (!selected) return;
    if (revealedDoc) {
      setRevealedDoc(null);
      return;
    }
    setActionError(null);
    try {
      const res = await revealAdminGateEntryDocument(institutionId, selected.id, authToken);
      setRevealedDoc(res.documentNumber);
      const updated: GateEntryPublic = { ...selected, lastRevealedAt: res.lastRevealedAt };
      setSelected(updated);
      onEntryUpdated(updated);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to reveal document number.');
    }
  };

  const lookupAndInspect = (rawInput: string): boolean => {
    setGuardLookupMessage(null);
    const term = extractGuardLookupTerm(rawInput);
    if (!term) {
      setGuardLookupMessage('Enter or scan a pass code (e.g., AIOU-G1-1041) or vehicle plate.');
      return false;
    }
    const match =
      entries.find((item) => item.passCode.toUpperCase() === term) ??
      entries.find(
        (item) =>
          item.status === 'checked_in' &&
          item.vehiclePlate &&
          item.vehiclePlate.toUpperCase() === term,
      ) ??
      entries.find((item) => item.vehiclePlate && item.vehiclePlate.toUpperCase() === term);

    if (!match) {
      setGuardLookupMessage(`No Campus gate record matched "${term}".`);
      return false;
    }
    setSelected(match);
    setGuardQuery('');
    return true;
  };

  const handleGuardQuickVerify = (e: React.FormEvent) => {
    e.preventDefault();
    lookupAndInspect(guardQuery);
  };

  const onCampusCount = entries.filter((e) => e.status === 'checked_in').length;
  const activeVehicles = entries.filter((e) => e.status === 'checked_in' && e.arrivalMode === 'vehicle').length;
  const flaggedCount = entries.filter((e) => Boolean(e.watchlistMatch) || Boolean(e.isOverdue)).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#54665D] tabular-nums">
        <p>
          <span className="font-mono font-medium text-[#0F1F18]">{onCampusCount}</span> currently on campus
          <span aria-hidden="true"> · </span>
          <span className="font-mono font-medium text-[#0F1F18]">{activeVehicles}</span> vehicles inside
          <span aria-hidden="true"> · </span>
          <span className="font-mono font-medium text-[#0F1F18]">{entries.length}</span> total digital entries
          {flaggedCount > 0 && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-mono font-semibold text-[#8A1C14]">{flaggedCount} flagged / overdue</span>
            </>
          )}
        </p>
        <button
          type="button"
          onClick={onOpenWalkInCheckIn}
          className="font-medium text-[#0B5D3B] hover:underline underline-offset-2 cursor-pointer"
        >
          Open walk-in QR check-in
        </button>
      </div>

      {/* Guard Desk Quick Pass / Vehicle Exit Verification */}
      <form
        onSubmit={handleGuardQuickVerify}
        className="bg-white border border-[#D8E0DA] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F1F18] shrink-0">
          <QrCode className="w-4 h-4 text-[#0B5D3B]" aria-hidden="true" />
          <span>Gate desk quick verify</span>
        </div>
        <label htmlFor="guard-quick-verify" className="sr-only">
          Scan pass QR link, pass code, or vehicle number plate to verify and check out
        </label>
        <input
          id="guard-quick-verify"
          type="text"
          value={guardQuery}
          onChange={(e) => {
            setGuardQuery(e.target.value);
            if (guardLookupMessage) setGuardLookupMessage(null);
          }}
          placeholder="Scan pass QR URL, pass code (AIOU-G1-1041), or plate (ICT-4821)…"
          className="flex-1 min-w-0 h-9 px-3 font-mono text-xs bg-[#F8FAF8] border border-[#CED7D1] rounded-lg focus:bg-white focus:border-[#0B5D3B]"
        />
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="open-qr-scanner"
            onClick={() => setScannerOpen(true)}
            className="h-9 px-3 text-xs font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] border border-[#CFD8D2] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-[#0B5D3B]" aria-hidden="true" />
            Scan QR
          </button>
          <button
            type="submit"
            className="h-9 px-3.5 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg whitespace-nowrap cursor-pointer"
          >
            Verify & Check Out
          </button>
        </div>
      </form>

      {guardLookupMessage && (
        <p role="status" className="px-3.5 py-2.5 rounded-lg bg-[#FDF6E9] border border-[#E7CE9C] text-xs text-[#6E4404]">
          {guardLookupMessage}
        </p>
      )}

      {actionError && (
        <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
          {actionError}
        </p>
      )}

      {/* Search & filter row */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[#5D6E65] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="gate-log-search" className="sr-only">
            Search visitor name, pass code, CNIC digits, or vehicle plate
          </label>
          <input
            id="gate-log-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, pass code, last 4 CNIC, plate (e.g. ICT-4821)…"
            className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#D3DCD6] rounded-lg focus:border-[#0B5D3B]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-[#E9EEEB] rounded-lg" role="group" aria-label="Filter by status">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'checked_in', label: 'On Campus' },
                { id: 'checked_out', label: 'Checked Out' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={statusFilter === s.id}
                onClick={() => setStatusFilter(s.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  statusFilter === s.id
                    ? 'bg-white text-[#0F1F18] shadow-xs'
                    : 'text-[#4B5D54] hover:text-[#0F1F18]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <label htmlFor="gate-filter-select" className="sr-only">
            Filter by gate
          </label>
          <select
            id="gate-filter-select"
            value={gateFilter}
            onChange={(e) => setGateFilter(e.target.value)}
            className="h-9 px-2.5 text-xs bg-white border border-[#D3DCD6] rounded-lg text-[#0F1F18]"
          >
            <option value="all">All Gates</option>
            {gates.map((g) => (
              <option key={g.id} value={g.id}>
                {g.shortLabel}
              </option>
            ))}
          </select>

          <label htmlFor="mode-filter-select" className="sr-only">
            Filter by arrival mode
          </label>
          <select
            id="mode-filter-select"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | 'vehicle' | 'pedestrian')}
            className="h-9 px-2.5 text-xs bg-white border border-[#D3DCD6] rounded-lg text-[#0F1F18]"
          >
            <option value="all">All Arrivals</option>
            <option value="vehicle">With Vehicle</option>
            <option value="pedestrian">On Foot</option>
          </select>

          <button
            type="button"
            aria-pressed={flaggedOnly}
            onClick={() => setFlaggedOnly((v) => !v)}
            className={`h-9 px-2.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              flaggedOnly
                ? 'bg-[#8A1C14] text-white border-[#8A1C14]'
                : 'bg-white text-[#374A41] border-[#D3DCD6] hover:border-[#8A1C14] hover:text-[#8A1C14]'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            Flagged / Overdue
          </button>
        </div>
      </div>

      {/* High-density digital gate register table */}
      <div className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-2.5 px-3.5">Pass Code</th>
                <th className="py-2.5 px-3.5">Visitor</th>
                <th className="py-2.5 px-3.5">CNIC / ID</th>
                <th className="py-2.5 px-3.5">Vehicle Plate</th>
                <th className="py-2.5 px-3.5">Gate & Destination</th>
                <th className="py-2.5 px-3.5">Purpose</th>
                <th className="py-2.5 px-3.5">Entry / Exit</th>
                <th className="py-2.5 px-3.5">Status</th>
                <th className="py-2.5 px-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] text-xs">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx} className="h-12">
                    <td colSpan={9} className="px-4 py-3">
                      <div className="h-4 bg-[#EEF2EF] rounded w-full animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-sm text-[#5A6B62]">
                    No gate visitor entries match the active filters.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr
                    key={entry.id}
                    className={`align-middle ${
                      entry.watchlistMatch?.severity === 'restrict'
                        ? 'bg-[#FEF2F2]/60 hover:bg-[#FEF2F2]'
                        : entry.watchlistMatch
                          ? 'bg-[#FFFBEB]/60 hover:bg-[#FFFBEB]'
                          : 'hover:bg-[#F8FAF8]'
                    }`}
                  >
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span className="font-mono font-medium text-[#0B5D3B]">{entry.passCode}</span>
                      {entry.watchlistMatch && (
                        <span
                          className={`mt-1 block w-fit px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold uppercase ${
                            entry.watchlistMatch.severity === 'restrict'
                              ? 'bg-[#FEF2F2] text-[#8A1C14] border border-[#F2C6C2]'
                              : 'bg-[#FFFBEB] text-[#78350F] border border-[#F3D792]'
                          }`}
                        >
                          Watchlist · {entry.watchlistMatch.severity}
                        </span>
                      )}
                      {entry.isOverdue && (
                        <span className="mt-1 block w-fit px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-[#FDF6E9] text-[#9A5B00] border border-[#E7CE9C]">
                          Overdue &gt;6h
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3.5">
                      <p className="font-semibold text-[#0F1F18] whitespace-nowrap">{entry.visitorName}</p>
                      <p className="font-mono text-[11px] tabular-nums text-[#5D6E65]">
                        {entry.phone}
                        {(entry.repeatVisitCount ?? 1) > 1 ? ` · Repeat ×${entry.repeatVisitCount}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 font-mono tabular-nums text-[#23352C] whitespace-nowrap">
                      <span>{entry.documentMasked}</span>
                      <span className="block font-sans text-[11px] text-[#64756C]">
                        {entry.documentType.toUpperCase()} · {entry.hasIdPhoto ? 'Photo saved' : 'No photo'}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      {entry.arrivalMode === 'vehicle' ? (
                        <div>
                          <span className="font-mono font-semibold text-[#0F1F18] tabular-nums">
                            {entry.vehiclePlate}
                          </span>
                          <span className="block text-[11px] text-[#5D6E65]">
                            {entry.vehicleType}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#64756C]">On foot</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 max-w-[200px]">
                      <p className="font-medium text-[#0F1F18] truncate">{entry.destinationName}</p>
                      <p className="text-[11px] text-[#5D6E65] truncate">{entry.gateName}</p>
                    </td>
                    <td className="py-3 px-3.5 text-[#374A41] max-w-[170px] truncate" title={entry.purpose}>
                      {entry.purpose}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-[11px] tabular-nums text-[#374A41] whitespace-nowrap">
                      <span className="block">In: {formatPassTime(entry.entryTime)}</span>
                      {entry.exitTime && (
                        <span className="block text-[#64756C]">Out: {formatPassTime(entry.exitTime)}</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span
                        className={
                          entry.status === 'checked_in'
                            ? 'text-[#156F42] font-semibold'
                            : 'text-[#5E7067]'
                        }
                      >
                        {entry.status === 'checked_in' ? 'On campus' : 'Checked out'}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelected(entry)}
                          aria-label={`Inspect ${entry.visitorName}`}
                          className="px-2.5 py-1.5 font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-md cursor-pointer"
                        >
                          Inspect
                        </button>
                        {entry.status === 'checked_in' && (
                          <button
                            type="button"
                            disabled={actionBusyId === entry.id}
                            onClick={() => handleCheckout(entry)}
                            aria-label={`Check out ${entry.visitorName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-md disabled:opacity-50 cursor-pointer"
                          >
                            <LogOut className="w-3 h-3" aria-hidden="true" />
                            Check Out
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Secure Visitor Inspection Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#0F1F18]/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="visitor-drawer-title"
        >
          <div className="w-full max-w-md bg-white border-l border-[#D4DDD7] h-full overflow-y-auto p-6 flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E5EAE6]">
              <div>
                <p className="font-mono text-xs font-medium text-[#0B5D3B]">
                  {selected.passCode} · {selected.status === 'checked_in' ? 'On campus' : 'Checked out'}
                </p>
                <h3 id="visitor-drawer-title" className="mt-0.5 font-display text-xl font-bold text-[#0F1F18]">
                  {selected.visitorName}
                </h3>
                <p className="text-xs text-[#54665D] mt-0.5">{selected.gateName}</p>
              </div>
              <button
                type="button"
                aria-label="Close visitor details"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-md text-[#52645B] hover:bg-[#EEF3F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selected.watchlistMatch && (
              <div
                role="alert"
                data-testid="drawer-watchlist-alert"
                className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                  selected.watchlistMatch.severity === 'restrict'
                    ? 'bg-[#FEF2F2] border-[#F2C6C2] text-[#8A1C14]'
                    : 'bg-[#FFFBEB] border-[#F3D792] text-[#78350F]'
                }`}
              >
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Watchlist Alert ({selected.watchlistMatch.severity.toUpperCase()}) · Matched on{' '}
                  {selected.watchlistMatch.matchedOn === 'plate' ? 'Vehicle Plate' : 'ID Document'}
                </p>
                <p className="leading-relaxed">{selected.watchlistMatch.reason}</p>
              </div>
            )}

            {selected.isOverdue && (
              <div className="p-3 rounded-lg bg-[#FDF6E9] border border-[#E7CE9C] text-xs text-[#6E4404]">
                Visitor has been checked in for more than 6 hours. Confirm departure or contact host.
              </div>
            )}

            {/* Private ID Card Photo Frame */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#0F1F18]">
                Submitted {selected.documentType === 'cnic' ? 'CNIC card photo' : 'Passport photo'}
              </p>
              {selected.hasIdPhoto ? (
                photoLoading ? (
                  <div className="h-44 rounded-lg bg-[#EEF2EF] animate-pulse" />
                ) : photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={`Identity document uploaded by ${selected.visitorName}`}
                    className="w-full max-h-56 object-contain rounded-lg border border-[#D4DDD7] bg-[#F7F9F7]"
                  />
                ) : (
                  <p className="p-4 rounded-lg border border-[#E2E8E4] bg-[#F8FAF8] text-xs text-[#8A1C14]">
                    {photoError ?? 'ID image unavailable.'}
                  </p>
                )
              ) : (
                <div className="p-4 rounded-lg border border-[#E2E8E4] bg-[#F8FAF8] text-xs text-[#5A6B62]">
                  Sample historical gate record — no ID photo file attached. Visitors submitting through the Gate QR form must upload or capture an ID photo.
                </div>
              )}
            </div>

            {/* Masked CNIC with explicit reveal */}
            <div className="p-3.5 rounded-lg bg-[#F7F9F7] border border-[#DFE6E1] flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-[#5A6B62]">
                  {selected.documentType === 'cnic' ? 'CNIC number' : 'Passport number'}
                </p>
                <p
                  data-testid="drawer-document-number"
                  className="font-mono tabular-nums text-sm font-semibold text-[#0F1F18] mt-0.5"
                >
                  {revealedDoc ?? selected.documentMasked}
                </p>
                {selected.lastRevealedAt && (
                  <p className="text-[11px] text-[#64756C] mt-0.5">
                    Last viewed: {formatPassTime(selected.lastRevealedAt)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleToggleReveal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F1F18] bg-white border border-[#CED7D1] rounded-md hover:bg-[#EEF3F0] whitespace-nowrap cursor-pointer"
              >
                {revealedDoc ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {revealedDoc ? 'Mask' : 'Reveal ID'}
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 text-xs">
              <div>
                <dt className="text-[#5D6E65]">Mobile number</dt>
                <dd className="font-mono tabular-nums text-[#0F1F18] font-medium mt-0.5">{selected.phone}</dd>
              </div>
              <div>
                <dt className="text-[#5D6E65]">Institution tenant</dt>
                <dd className="font-mono text-[#0F1F18] mt-0.5">{selected.institution_id}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#5D6E65]">Destination building</dt>
                <dd className="text-[#0F1F18] font-medium mt-0.5">{selected.destinationName}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#5D6E65]">Purpose of visit</dt>
                <dd className="text-[#0F1F18] mt-0.5">
                  {selected.purpose}
                  {selected.purposeNotes ? ` — ${selected.purposeNotes}` : ''}
                </dd>
              </div>
              {selected.hostName && (
                <div className="col-span-2">
                  <dt className="text-[#5D6E65]">Host / Counter</dt>
                  <dd className="text-[#0F1F18] mt-0.5">{selected.hostName}</dd>
                </div>
              )}
              <div>
                <dt className="text-[#5D6E65]">Arrival mode</dt>
                <dd className="text-[#0F1F18] mt-0.5">
                  {selected.arrivalMode === 'vehicle'
                    ? `${selected.vehicleType}${selected.vehicleColor ? ` · ${selected.vehicleColor}` : ''}`
                    : 'On foot'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5D6E65]">Vehicle plate</dt>
                <dd className="font-mono tabular-nums font-semibold text-[#0F1F18] mt-0.5">
                  {selected.vehiclePlate || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[#5D6E65]">Checked in</dt>
                <dd className="font-mono tabular-nums text-[#0F1F18] mt-0.5">
                  {formatPassTime(selected.entryTime)}
                </dd>
              </div>
              <div>
                <dt className="text-[#5D6E65]">Checked out</dt>
                <dd className="font-mono tabular-nums text-[#0F1F18] mt-0.5">
                  {selected.exitTime ? formatPassTime(selected.exitTime) : 'Still on campus'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#5D6E65]">Recorded campus visits</dt>
                <dd className="font-mono tabular-nums text-[#0F1F18] mt-0.5">
                  {selected.repeatVisitCount ?? 1} recorded entry{(selected.repeatVisitCount ?? 1) === 1 ? '' : ' entries'}
                </dd>
              </div>
            </dl>

            <div className="mt-auto pt-4 border-t border-[#E5EAE6] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-4 py-2 text-xs font-medium text-[#2E4037] hover:bg-[#EEF3F0] rounded-lg cursor-pointer"
              >
                Close
              </button>
              {selected.status === 'checked_in' && (
                <button
                  type="button"
                  disabled={actionBusyId === selected.id}
                  onClick={() => handleCheckout(selected)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Mark Checked Out
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {scannerOpen && (
        <GuardQrScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={(raw) => {
            const matched = lookupAndInspect(raw);
            setScannerOpen(false);
            return matched;
          }}
        />
      )}
    </div>
  );
}

function GuardQrScannerModal({
  onClose,
  onDetected,
}: {
  onClose: () => void;
  onDetected: (rawValue: string) => boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'scanning' | 'fallback'>('starting');
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [manualScanInput, setManualScanInput] = useState('');

  useEffect(() => {
    let active = true;
    let timerId: number | null = null;

    const stopStream = () => {
      if (timerId !== null) window.clearInterval(timerId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startScanner = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!active) return;
        setCameraStatus('fallback');
        setCameraNotice('Live camera access is unavailable in this browser. Paste or scan a pass QR string below.');
        return;
      }

      const DetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }).BarcodeDetector;

      if (!DetectorCtor) {
        if (!active) return;
        setCameraStatus('fallback');
        setCameraNotice('Browser QR auto-detection is unavailable here; use a handheld scanner or paste the pass QR link below.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setCameraStatus('scanning');
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const detector = new DetectorCtor({ formats: ['qr_code'] });
        timerId = window.setInterval(async () => {
          const video = videoRef.current;
          if (!active || !video || video.readyState < 2) return;
          try {
            const codes = await detector.detect(video);
            const raw = codes.find((c) => typeof c.rawValue === 'string' && c.rawValue.trim())?.rawValue;
            if (raw) {
              stopStream();
              onDetected(raw);
            }
          } catch {
            // Keep polling on transient frame decode errors.
          }
        }, 250);
      } catch {
        if (!active) return;
        setCameraStatus('fallback');
        setCameraNotice('Could not open camera permission. Paste or scan a pass QR URL or pass code below.');
      }
    };

    startScanner();
    return () => {
      active = false;
      stopStream();
    };
  }, [onDetected]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F18]/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
    >
      <div className="bg-white border border-[#D4DDD7] rounded-xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="qr-scanner-title" className="font-display text-base font-semibold text-[#0F1F18]">
              Scan visitor exit pass QR
            </h3>
            <p className="text-xs text-[#54665D] mt-0.5">
              Hold the visitor’s digital pass QR in front of the guard desk camera to pull up their checkout record.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close QR scanner"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#54665D] hover:bg-[#EEF3F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {cameraStatus === 'scanning' ? (
          <div className="rounded-lg border border-[#CED7D1] overflow-hidden bg-[#102019]">
            <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
          </div>
        ) : (
          <div className="rounded-lg border border-[#DDE3DF] bg-[#F8FAF8] p-4 text-xs text-[#4B5D54]">
            {cameraNotice ?? 'Initializing camera scanner…'}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualScanInput.trim()) {
              onDetected(manualScanInput);
            }
          }}
          className="space-y-2.5 pt-1 border-t border-[#E6ECE8]"
        >
          <label htmlFor="scanner-fallback-input" className="block text-xs font-medium text-[#2E4037]">
            Handheld scanner / pass QR link fallback
          </label>
          <div className="flex items-center gap-2">
            <input
              id="scanner-fallback-input"
              type="text"
              value={manualScanInput}
              onChange={(e) => setManualScanInput(e.target.value)}
              placeholder="Paste QR pass URL or AIOU-G1-1041…"
              className="flex-1 min-w-0 h-9 px-3 font-mono text-xs border border-[#CED7D1] rounded-lg"
            />
            <button
              type="submit"
              disabled={!manualScanInput.trim()}
              className="h-9 px-3.5 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-45 cursor-pointer"
            >
              Find Pass
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
