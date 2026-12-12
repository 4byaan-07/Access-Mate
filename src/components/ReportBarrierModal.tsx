import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { REPORT_CATEGORIES } from '../data/aiouSeed';
import type { Building, NavEdge, ReportSeverity } from '../types/campus';
import { ApiError, submitAccessibilityReport } from '../utils/api';

interface ReportBarrierModalProps {
  open: boolean;
  institutionId: string;
  buildings: Building[];
  edges: NavEdge[];
  initialBuilding?: Building | null;
  onClose: () => void;
  onSubmitted: () => Promise<void>;
}

export function ReportBarrierModal({
  open,
  institutionId,
  buildings,
  edges,
  initialBuilding,
  onClose,
  onSubmitted,
}: ReportBarrierModalProps) {
  const [buildingId, setBuildingId] = useState(initialBuilding?.id ?? '');
  const [edgeId, setEdgeId] = useState('');
  const [locationLabel, setLocationLabel] = useState(initialBuilding?.name ?? '');
  const [category, setCategory] = useState<string>(REPORT_CATEGORIES[0]);
  const [severity, setSeverity] = useState<ReportSeverity>('medium');
  const [blocksStepFree, setBlocksStepFree] = useState(false);
  const [reporterRole, setReporterRole] = useState<'Student' | 'Visitor' | 'Faculty' | 'Staff'>('Student');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBuildingId(initialBuilding?.id ?? '');
      setLocationLabel(initialBuilding?.name ?? '');
      setEdgeId('');
      setCategory(REPORT_CATEGORIES[0]);
      setSeverity('medium');
      setBlocksStepFree(false);
      setDescription('');
      setError(null);
    }
  }, [open, initialBuilding]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await submitAccessibilityReport({
        institution_id: institutionId,
        buildingId: buildingId || null,
        edgeId: edgeId || null,
        locationLabel,
        category,
        severity,
        blocksStepFree,
        description,
        reporterRole,
      });
      await onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F18]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="bg-white border border-[#D4DDD7] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="report-modal-title" className="font-display text-lg font-semibold text-[#0F1F18]">
              Report an accessibility barrier
            </h2>
            <p className="mt-0.5 text-xs text-[#54665D]">
              Submitted for Allama Iqbal Open University (Sector H-8) facilities review.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close report form"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#54665D] hover:bg-[#EEF3F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rep-building" className="block text-xs font-medium text-[#2E4037] mb-1">
                Nearest building (optional)
              </label>
              <select
                id="rep-building"
                value={buildingId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBuildingId(id);
                  const found = buildings.find((b) => b.id === id);
                  if (found && !locationLabel.trim()) {
                    setLocationLabel(found.name);
                  }
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="">General walkway</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rep-role" className="block text-xs font-medium text-[#2E4037] mb-1">
                Your role
              </label>
              <select
                id="rep-role"
                value={reporterRole}
                onChange={(e) =>
                  setReporterRole(e.target.value as 'Student' | 'Visitor' | 'Faculty' | 'Staff')
                }
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="Student">Student</option>
                <option value="Visitor">Visitor</option>
                <option value="Faculty">Faculty</option>
                <option value="Staff">Staff</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rep-location" className="block text-xs font-medium text-[#2E4037] mb-1">
              Exact location label
            </label>
            <input
              id="rep-location"
              type="text"
              required
              minLength={3}
              value={locationLabel}
              onChange={(e) => setLocationLabel(e.target.value)}
              placeholder="e.g., Central Library eastern ramp lower landing"
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rep-category" className="block text-xs font-medium text-[#2E4037] mb-1">
                Issue category
              </label>
              <select
                id="rep-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                {REPORT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rep-severity" className="block text-xs font-medium text-[#2E4037] mb-1">
                Severity
              </label>
              <select
                id="rep-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as ReportSeverity)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="low">Low — minor inconvenience</option>
                <option value="medium">Medium — use caution</option>
                <option value="high">High — impassable / out of service</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="rep-edge" className="block text-xs font-medium text-[#2E4037] mb-1">
              Affected walkway segment (optional)
            </label>
            <select
              id="rep-edge"
              value={edgeId}
              onChange={(e) => setEdgeId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
            >
              <option value="">None / inside building</option>
              {edges
                .filter((e) => !e.hasStairs)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.instructionHint} ({e.distanceMeters} m)
                  </option>
                ))}
            </select>
          </div>

          {edgeId && (
            <label className="flex items-start gap-2.5 text-xs text-[#23352C] cursor-pointer">
              <input
                type="checkbox"
                checked={blocksStepFree}
                onChange={(e) => setBlocksStepFree(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#0B5D3B]"
              />
              <span>This barrier currently blocks wheelchair passage on the selected walkway (detours routes automatically).</span>
            </label>
          )}

          <div>
            <label htmlFor="rep-description" className="block text-xs font-medium text-[#2E4037] mb-1">
              Details
            </label>
            <textarea
              id="rep-description"
              required
              minLength={8}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the obstruction, broken surface, elevator outage, or suggested workaround…"
              className="w-full p-3 text-sm border border-[#CED7D1] rounded-lg resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#2E4037] hover:bg-[#EEF3F0] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Submitting…' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
