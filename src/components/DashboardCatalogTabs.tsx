import { useState } from 'react';
import { Pencil, Plus, ShieldAlert, Trash2, UserCheck, X } from 'lucide-react';
import type {
  AccessibilityReport,
  AdminUser,
  Building,
  BuildingCategory,
  DashboardOverviewPayload,
  EscortRequest,
  EscortStatus,
  Institution,
  ReportStatus,
  StaffAccountPublic,
  StaffRole,
  TransportKind,
  TransportRoute,
  TransportStatus,
  WatchlistMatchType,
  WatchlistRulePublic,
  WatchlistSeverity,
} from '../types/campus';
import {
  ApiError,
  createAdminInstitutionDraft,
  createAdminStaff,
  createAdminWatchlistRule,
  deleteAdminWatchlistRule,
  patchAdminEscortRequest,
  patchAdminReport,
  patchAdminStaffStatus,
  patchAdminWatchlistRule,
  removeAdminBuilding,
  removeAdminInstitutionDraft,
  removeAdminTransport,
  saveAdminBuilding,
  saveAdminTransport,
} from '../utils/api';
import { formatPassTime, slugifyInstitutionName } from '../utils/validation';

const PARTITION_TABLES = [
  { key: 'buildings', label: 'Buildings & Departments', description: 'Map footprints, floors, operating hours, offices, and accessibility flags.' },
  { key: 'gates', label: 'Gate QR Checkpoints', description: 'Entrance standees and deep-linked visitor registration gates.' },
  { key: 'navNodes', label: 'Navigation Nodes & Edges', description: 'Walkway coordinates, surface types, ramp grades, steps, and shade flags.' },
  { key: 'transportRoutes', label: 'Transport & Shuttles', description: 'Internal loops, transit feeder links, timings, and lift equipment.' },
  { key: 'reports', label: 'Accessibility Reports', description: 'User-submitted barriers, elevator outages, and moderation logs.' },
  { key: 'gateEntries', label: 'Digital Gate Register', description: 'Visitor passes, masked CNICs, private ID photos, and vehicle plates.' },
] as const;

interface BuildingsTabProps {
  institutionId: string;
  authToken: string;
  buildings: Building[];
  editorOpen: boolean;
  editingBuilding: Building | null;
  onStartEdit: (building: Building) => void;
  onCloseEditor: () => void;
  onMutated: () => Promise<void>;
}

export function DashboardBuildingsTab({
  institutionId,
  authToken,
  buildings,
  editorOpen,
  editingBuilding,
  onStartEdit,
  onCloseEditor,
  onMutated,
}: BuildingsTabProps) {
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDelete = async (building: Building) => {
    setError(null);
    setBusyId(building.id);
    try {
      await removeAdminBuilding(institutionId, building.id, authToken);
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete building.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
          {error}
        </p>
      )}

      <div className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Building Name</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-3 text-right">Floors</th>
                <th className="py-2.5 px-4">Accessibility</th>
                <th className="py-2.5 px-4 font-mono">Map (X, Y)</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] text-xs">
              {buildings
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((b) => (
                  <tr key={b.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-4 font-mono font-medium text-[#0B5D3B]">{b.code}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#0F1F18]">{b.name}</p>
                      <p className="text-[11px] text-[#5D6E65]">{b.hours}</p>
                    </td>
                    <td className="py-3 px-4 text-[#374A41] capitalize">
                      {b.category.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F1F18]">
                      {b.floors}
                    </td>
                    <td className="py-3 px-4 text-[#374A41]">
                      {[
                        b.accessibility.wheelchairRamp ? 'Ramp' : null,
                        b.accessibility.elevator ? 'Elevator' : null,
                        b.accessibility.accessibleRestroom ? 'Restroom' : null,
                        b.accessibility.tactilePaving ? 'Tactile' : null,
                        b.accessibility.brailleSignage ? 'Braille' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Limited'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5A6B62]">
                      {b.mapX}, {b.mapY}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onStartEdit(b)}
                          aria-label={`Edit ${b.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-md cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          Edit
                        </button>
                        {b.id !== 'aiou-gate-1' && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => handleDelete(b)}
                            aria-label={`Delete ${b.name}`}
                            className="inline-flex items-center gap-1 px-2 py-1.5 font-medium text-[#B42318] hover:bg-[#FEF2F2] rounded-md disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {editorOpen && (
        <BuildingEditorModal
          institutionId={institutionId}
          authToken={authToken}
          initial={editingBuilding}
          onClose={onCloseEditor}
          onSaved={onMutated}
        />
      )}
    </div>
  );
}

function BuildingEditorModal({
  institutionId,
  authToken,
  initial,
  onClose,
  onSaved,
}: {
  institutionId: string;
  authToken: string;
  initial: Building | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [code, setCode] = useState(initial?.code ?? '');
  const [shortLabel, setShortLabel] = useState(initial?.shortLabel ?? '');
  const [category, setCategory] = useState<BuildingCategory>(initial?.category ?? 'academic');
  const [floors, setFloors] = useState(String(initial?.floors ?? 2));
  const [hours, setHours] = useState(initial?.hours ?? '08:00 – 16:00 (Monday – Friday)');
  const [contactExt, setContactExt] = useState(initial?.contactExt ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [departments, setDepartments] = useState(initial?.departments.join(', ') ?? '');
  const [mapX, setMapX] = useState(String(initial?.mapX ?? 340));
  const [mapY, setMapY] = useState(String(initial?.mapY ?? 492));
  const [wheelchairRamp, setWheelchairRamp] = useState(initial?.accessibility.wheelchairRamp ?? true);
  const [rampGrade, setRampGrade] = useState(initial?.accessibility.rampGrade ?? '1:12 paved ramp');
  const [elevator, setElevator] = useState(initial?.accessibility.elevator ?? false);
  const [accessibleRestroom, setAccessibleRestroom] = useState(initial?.accessibility.accessibleRestroom ?? true);
  const [tactilePaving, setTactilePaving] = useState(initial?.accessibility.tactilePaving ?? true);
  const [brailleSignage, setBrailleSignage] = useState(initial?.accessibility.brailleSignage ?? false);
  const [accessibleParking, setAccessibleParking] = useState(initial?.accessibility.accessibleParking ?? false);
  const [audioGuidance, setAudioGuidance] = useState(initial?.accessibility.audioGuidance ?? false);
  const [notes, setNotes] = useState(initial?.accessibility.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await saveAdminBuilding(
        institutionId,
        {
          name,
          code,
          shortLabel: shortLabel || name,
          category,
          floors: Number(floors) || 1,
          hours,
          contactExt,
          description,
          departments: departments
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean),
          mapX: Number(mapX) || 555,
          mapY: Number(mapY) || 265,
          accessibility: {
            wheelchairRamp,
            rampGrade,
            elevator,
            accessibleRestroom,
            tactilePaving,
            brailleSignage,
            accessibleParking,
            audioGuidance,
            notes,
          },
        },
        authToken,
        initial?.id,
      );
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save building.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F18]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bldg-editor-title"
    >
      <div className="bg-white border border-[#D4DDD7] rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="bldg-editor-title" className="font-display text-lg font-semibold text-[#0F1F18]">
              {initial ? `Edit ${initial.name}` : 'Add campus building'}
            </h3>
            <p className="text-xs text-[#54665D] mt-0.5">
              Saved under tenant <span className="font-mono">{institutionId}</span> and connected automatically to the campus walkway graph.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close building editor"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#54665D] hover:bg-[#EEF3F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="be-name" className="block text-xs font-medium text-[#2E4037] mb-1">
                Building name
              </label>
              <input
                id="be-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Block 7 — Accessibility Resource Lab"
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="be-code" className="block text-xs font-medium text-[#2E4037] mb-1">
                Short code
              </label>
              <input
                id="be-code"
                type="text"
                required
                maxLength={8}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ARL"
                className="w-full h-10 px-3 font-mono uppercase text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="be-short" className="block text-xs font-medium text-[#2E4037] mb-1">
                Map label
              </label>
              <input
                id="be-short"
                type="text"
                maxLength={24}
                value={shortLabel}
                onChange={(e) => setShortLabel(e.target.value)}
                placeholder="Resource Lab"
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="be-category" className="block text-xs font-medium text-[#2E4037] mb-1">
                Category
              </label>
              <select
                id="be-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as BuildingCategory)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="academic">Academic</option>
                <option value="student_services">Student Services</option>
                <option value="administration">Administration</option>
                <option value="amenity">Campus Facility</option>
                <option value="gate">Entry Gate</option>
              </select>
            </div>
            <div>
              <label htmlFor="be-floors" className="block text-xs font-medium text-[#2E4037] mb-1">
                Floors
              </label>
              <input
                id="be-floors"
                type="number"
                min={1}
                max={15}
                value={floors}
                onChange={(e) => setFloors(e.target.value)}
                className="w-full h-10 px-3 font-mono text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="be-hours" className="block text-xs font-medium text-[#2E4037] mb-1">
                Operating hours
              </label>
              <input
                id="be-hours"
                type="text"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="be-ext" className="block text-xs font-medium text-[#2E4037] mb-1">
                Contact extension
              </label>
              <input
                id="be-ext"
                type="text"
                value={contactExt}
                onChange={(e) => setContactExt(e.target.value)}
                placeholder="Ext. 490"
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label htmlFor="be-depts" className="block text-xs font-medium text-[#2E4037] mb-1">
              Departments / offices (comma-separated)
            </label>
            <input
              id="be-depts"
              type="text"
              value={departments}
              onChange={(e) => setDepartments(e.target.value)}
              placeholder="Assistive Devices Desk, Captioning Studio"
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="be-desc" className="block text-xs font-medium text-[#2E4037] mb-1">
              Summary
            </label>
            <textarea
              id="be-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-2.5 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="be-x" className="block text-xs font-medium text-[#2E4037] mb-1">
                Map X (95–1025)
              </label>
              <input
                id="be-x"
                type="number"
                min={95}
                max={1025}
                value={mapX}
                onChange={(e) => setMapX(e.target.value)}
                className="w-full h-10 px-3 font-mono text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="be-y" className="block text-xs font-medium text-[#2E4037] mb-1">
                Map Y (105–635)
              </label>
              <input
                id="be-y"
                type="number"
                min={105}
                max={635}
                value={mapY}
                onChange={(e) => setMapY(e.target.value)}
                className="w-full h-10 px-3 font-mono text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="be-ramp-grade" className="block text-xs font-medium text-[#2E4037] mb-1">
                Ramp grade
              </label>
              <input
                id="be-ramp-grade"
                type="text"
                value={rampGrade}
                onChange={(e) => setRampGrade(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <fieldset className="space-y-2 pt-1">
            <legend className="text-xs font-semibold text-[#0F1F18]">Accessibility capabilities</legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-[#23352C]">
              {[
                { label: 'Wheelchair ramp', checked: wheelchairRamp, set: setWheelchairRamp },
                { label: 'Elevator / lift', checked: elevator, set: setElevator },
                { label: 'Accessible restroom', checked: accessibleRestroom, set: setAccessibleRestroom },
                { label: 'Tactile paving', checked: tactilePaving, set: setTactilePaving },
                { label: 'Braille signage', checked: brailleSignage, set: setBrailleSignage },
                { label: 'Accessible parking', checked: accessibleParking, set: setAccessibleParking },
                { label: 'Audio guidance', checked: audioGuidance, set: setAudioGuidance },
              ].map((item) => (
                <label key={item.label} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.set(e.target.checked)}
                    className="w-4 h-4 accent-[#0B5D3B]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="be-notes" className="block text-xs font-medium text-[#2E4037] mb-1">
              Accessibility entrance note
            </label>
            <input
              id="be-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Building'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DashboardReportsTab({
  institutionId,
  authToken,
  reports,
  onMutated,
}: {
  institutionId: string;
  authToken: string;
  reports: AccessibilityReport[];
  onMutated: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const handleUpdate = async (
    report: AccessibilityReport,
    patch: Partial<Pick<AccessibilityReport, 'status' | 'adminNote' | 'blocksStepFree'>>,
  ) => {
    setBusyId(report.id);
    try {
      await patchAdminReport(institutionId, report.id, patch, authToken);
      await onMutated();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white border border-[#D8E0DA] rounded-xl divide-y divide-[#E8EDE9]">
      {reports.length === 0 ? (
        <p className="p-6 text-sm text-[#5A6B62]">No accessibility reports logged for this institution.</p>
      ) : (
        reports.map((report) => {
          const draftNote = noteDrafts[report.id] ?? report.adminNote;
          return (
            <div key={report.id} className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#5A6B62]">
                    <span className="font-mono">{report.id}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="capitalize font-medium text-[#0F1F18]">{report.severity} priority</span>
                    <span aria-hidden="true"> · </span>
                    <span>{report.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatPassTime(report.createdAt)}</span>
                  </p>
                  <h3 className="text-sm font-semibold text-[#0F1F18]">{report.locationLabel}</h3>
                  <p className="text-xs sm:text-sm text-[#3E5047]">{report.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor={`rep-status-${report.id}`} className="sr-only">
                    Status for {report.locationLabel}
                  </label>
                  <select
                    id={`rep-status-${report.id}`}
                    disabled={busyId === report.id}
                    value={report.status}
                    onChange={(e) =>
                      handleUpdate(report, { status: e.target.value as ReportStatus })
                    }
                    className="h-9 px-2.5 text-xs bg-[#F8FAF8] border border-[#CED7D1] rounded-lg font-medium text-[#0F1F18]"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  type="text"
                  aria-label={`Staff response note for ${report.locationLabel}`}
                  value={draftNote}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                  }
                  placeholder="Add a campus facilities response note…"
                  className="flex-1 h-9 px-3 text-xs border border-[#CED7D1] rounded-lg"
                />
                {report.edgeId && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#2E4037] whitespace-nowrap cursor-pointer">
                    <input
                      type="checkbox"
                      checked={report.blocksStepFree}
                      onChange={(e) =>
                        handleUpdate(report, { blocksStepFree: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#0B5D3B]"
                    />
                    Detour ramp route
                  </label>
                )}
                <button
                  type="button"
                  disabled={busyId === report.id || draftNote === report.adminNote}
                  onClick={() => handleUpdate(report, { adminNote: draftNote })}
                  className="px-3 py-2 text-xs font-medium text-[#0B5D3B] bg-[#ECF5F0] hover:bg-[#DCECE3] rounded-lg disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  Save Note
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

export function DashboardTransportTab({
  institutionId,
  authToken,
  routes,
  buildings,
  editorOpen,
  editingRoute,
  onStartEdit,
  onCloseEditor,
  onMutated,
}: {
  institutionId: string;
  authToken: string;
  routes: TransportRoute[];
  buildings: Building[];
  editorOpen: boolean;
  editingRoute: TransportRoute | null;
  onStartEdit: (route: TransportRoute) => void;
  onCloseEditor: () => void;
  onMutated: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDelete = async (route: TransportRoute) => {
    setBusyId(route.id);
    try {
      await removeAdminTransport(institutionId, route.id, authToken);
      await onMutated();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Route Name & Boarding</th>
                <th className="py-2.5 px-4">Frequency</th>
                <th className="py-2.5 px-4">Wheelchair Ramp</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] text-xs">
              {routes.map((route) => (
                <tr key={route.id} className="hover:bg-[#F8FAF8]">
                  <td className="py-3 px-4 font-mono font-medium text-[#0B5D3B]">{route.code}</td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#0F1F18]">{route.name}</p>
                    <p className="text-[11px] text-[#5D6E65]">{route.boardingLabel}</p>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-[#23352C]">{route.frequency}</td>
                  <td className="py-3 px-4 text-[#23352C]">
                    {route.wheelchairLift ? 'Equipped' : 'Standard coach'}
                  </td>
                  <td className="py-3 px-4 capitalize font-medium text-[#0F1F18]">
                    {route.status}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartEdit(route)}
                        aria-label={`Edit route ${route.code}`}
                        className="px-2.5 py-1.5 font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-md cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyId === route.id}
                        onClick={() => handleDelete(route)}
                        aria-label={`Delete route ${route.code}`}
                        className="p-1.5 text-[#B42318] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editorOpen && (
        <TransportEditorModal
          institutionId={institutionId}
          authToken={authToken}
          buildings={buildings}
          initial={editingRoute}
          onClose={onCloseEditor}
          onSaved={onMutated}
        />
      )}
    </div>
  );
}

function TransportEditorModal({
  institutionId,
  authToken,
  buildings,
  initial,
  onClose,
  onSaved,
}: {
  institutionId: string;
  authToken: string;
  buildings: Building[];
  initial: TransportRoute | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [kind, setKind] = useState<TransportKind>(initial?.kind ?? 'internal_shuttle');
  const [frequency, setFrequency] = useState(initial?.frequency ?? 'Every 20 min');
  const [hours, setHours] = useState(initial?.hours ?? '08:00 – 16:30 (Mon – Fri)');
  const [boardingBuildingId, setBoardingBuildingId] = useState(initial?.boardingBuildingId ?? 'aiou-gate-1');
  const [boardingLabel, setBoardingLabel] = useState(initial?.boardingLabel ?? 'Gate 1 Shuttle Stop');
  const [stops, setStops] = useState(initial?.stops.join(', ') ?? '');
  const [wheelchairLift, setWheelchairLift] = useState(initial?.wheelchairLift ?? true);
  const [accessibilityNote, setAccessibilityNote] = useState(initial?.accessibilityNote ?? '');
  const [status, setStatus] = useState<TransportStatus>(initial?.status ?? 'operating');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveAdminTransport(
        institutionId,
        {
          code,
          name,
          kind,
          frequency,
          hours,
          boardingBuildingId,
          boardingLabel,
          stops: stops
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          wheelchairLift,
          accessibilityNote,
          status,
        },
        authToken,
        initial?.id,
      );
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F18]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tr-editor-title"
    >
      <div className="bg-white border border-[#D4DDD7] rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <h3 id="tr-editor-title" className="font-display text-lg font-semibold text-[#0F1F18]">
            {initial ? `Edit route ${initial.code}` : 'Add transport route'}
          </h3>
          <button
            type="button"
            aria-label="Close transport editor"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#54665D] hover:bg-[#EEF3F0] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="te-code" className="block text-xs font-medium text-[#2E4037] mb-1">
                Code
              </label>
              <input
                id="te-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="S2"
                className="w-full h-10 px-3 font-mono text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="te-name" className="block text-xs font-medium text-[#2E4037] mb-1">
                Route name
              </label>
              <input
                id="te-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="North Row Express Cart"
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="te-kind" className="block text-xs font-medium text-[#2E4037] mb-1">
                Type
              </label>
              <select
                id="te-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as TransportKind)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="internal_shuttle">Internal Shuttle</option>
                <option value="metro_connector">Metro Feeder</option>
                <option value="city_point">City Point Bus</option>
              </select>
            </div>
            <div>
              <label htmlFor="te-status" className="block text-xs font-medium text-[#2E4037] mb-1">
                Status
              </label>
              <select
                id="te-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TransportStatus)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="operating">Operating</option>
                <option value="limited">Limited</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="te-freq" className="block text-xs font-medium text-[#2E4037] mb-1">
                Frequency
              </label>
              <input
                id="te-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="te-hours" className="block text-xs font-medium text-[#2E4037] mb-1">
                Hours
              </label>
              <input
                id="te-hours"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="te-bldg" className="block text-xs font-medium text-[#2E4037] mb-1">
                Boarding landmark
              </label>
              <select
                id="te-bldg"
                value={boardingBuildingId}
                onChange={(e) => setBoardingBuildingId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="te-blabel" className="block text-xs font-medium text-[#2E4037] mb-1">
                Boarding bay label
              </label>
              <input
                id="te-blabel"
                value={boardingLabel}
                onChange={(e) => setBoardingLabel(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label htmlFor="te-stops" className="block text-xs font-medium text-[#2E4037] mb-1">
              Stops (comma-separated)
            </label>
            <input
              id="te-stops"
              value={stops}
              onChange={(e) => setStops(e.target.value)}
              placeholder="Gate 1, Facilitation Center, Central Library"
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#23352C] cursor-pointer">
            <input
              type="checkbox"
              checked={wheelchairLift}
              onChange={(e) => setWheelchairLift(e.target.checked)}
              className="w-4 h-4 accent-[#0B5D3B]"
            />
            Low-floor or wheelchair ramp / lift equipped
          </label>

          <div>
            <label htmlFor="te-note" className="block text-xs font-medium text-[#2E4037] mb-1">
              Accessibility note
            </label>
            <input
              id="te-note"
              value={accessibilityNote}
              onChange={(e) => setAccessibilityNote(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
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
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Route'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DashboardInstitutionsTab({
  authToken,
  institutions,
  overview,
  draftModalOpen,
  onCloseDraftModal,
  onMutated,
}: {
  authToken: string;
  institutions: Institution[];
  overview: DashboardOverviewPayload | null;
  draftModalOpen: boolean;
  onCloseDraftModal: () => void;
  onMutated: () => Promise<void>;
}) {
  const active = institutions.find((i) => i.status === 'active_pilot');
  const drafts = institutions.filter((i) => i.status === 'draft_unconfigured');

  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [slug, setSlug] = useState('');
  const [location, setLocation] = useState('');
  const [city, setCity] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await createAdminInstitutionDraft(
        {
          id: slug || slugifyInstitutionName(`${name}-${city}`),
          name,
          shortName,
          location,
          city,
          country: 'Pakistan',
        },
        authToken,
      );
      setName('');
      setShortName('');
      setSlug('');
      setLocation('');
      setCity('');
      await onMutated();
      onCloseDraftModal();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create draft tenant.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDraft = async (id: string) => {
    await removeAdminInstitutionDraft(id, authToken);
    await onMutated();
  };

  return (
    <div className="space-y-6">
      {active && (
        <section className="bg-white border border-[#D8E0DA] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#156F42] font-semibold">
                Active pilot · Default institution · <span className="font-mono">{active.id}</span>
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-[#0F1F18]">{active.name}</h2>
              <p className="text-sm text-[#4D6056]">
                {active.location}, {active.city}, {active.country} · Timezone {active.timezone}
              </p>
            </div>
            <p className="font-mono text-xs text-[#54665D] tabular-nums">
              Map frame: {active.mapViewBox.width} × {active.mapViewBox.height}
            </p>
          </div>
          <p className="text-sm text-[#3E5047] leading-relaxed">{active.notes}</p>
        </section>
      )}

      {/* Multi-university partitioning schema verification */}
      <section className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EAE6]">
          <h3 className="font-display text-base font-semibold text-[#0F1F18]">
            Tenant data isolation by institution_id
          </h3>
          <p className="text-xs text-[#54665D] mt-0.5">
            Every collection filters strictly by <span className="font-mono">institution_id</span> so AIOU Sector H-8 records remain completely isolated when future universities are onboarded.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-2.5 px-5">Partitioned Dataset</th>
                <th className="py-2.5 px-4">Scope Key</th>
                <th className="py-2.5 px-4">Purpose</th>
                <th className="py-2.5 px-5 text-right">AIOU Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] text-xs">
              {PARTITION_TABLES.map((row) => (
                <tr key={row.key}>
                  <td className="py-3 px-5 font-semibold text-[#0F1F18]">{row.label}</td>
                  <td className="py-3 px-4 font-mono text-[#0B5D3B]">institution_id</td>
                  <td className="py-3 px-4 text-[#4B5D54]">{row.description}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-[#0F1F18]">
                    {row.key === 'navNodes' && overview
                      ? `${overview.collectionCounts.navNodes} / ${overview.collectionCounts.navEdges}`
                      : overview
                        ? overview.collectionCounts[row.key]
                        : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Future onboarding drafts — strictly empty by default */}
      <section className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EAE6]">
          <h3 className="font-display text-base font-semibold text-[#0F1F18]">
            Future campus expansion drafts
          </h3>
          <p className="text-xs text-[#54665D] mt-0.5">
            Unconfigured drafts stay hidden from the public campus navigator and cannot share or mix records with AIOU.
          </p>
        </div>
        {drafts.length === 0 ? (
          <p className="p-5 text-sm text-[#54665D]">
            No other universities are configured at this stage. Allama Iqbal Open University (AIOU), Sector H-8, Islamabad is the sole live campus for pilot development and launch.
          </p>
        ) : (
          <ul className="divide-y divide-[#EDF1EE]">
            {drafts.map((draft) => (
              <li key={draft.id} className="p-4 sm:px-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[#9A5B00] font-medium">
                    Unconfigured draft · Hidden from public · <span className="font-mono">{draft.id}</span>
                  </p>
                  <p className="text-sm font-semibold text-[#0F1F18] mt-0.5">{draft.name}</p>
                  <p className="text-xs text-[#54665D]">
                    {draft.location ? `${draft.location}, ` : ''}
                    {draft.city}, {draft.country} · 0 published records
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteDraft(draft.id)}
                  className="text-xs font-medium text-[#B42318] hover:underline underline-offset-2 cursor-pointer"
                >
                  Remove draft
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {draftModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F18]/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="draft-inst-title"
        >
          <div className="bg-white border border-[#D4DDD7] rounded-xl w-full max-w-md p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 id="draft-inst-title" className="font-display text-lg font-semibold text-[#0F1F18]">
                  Reserve future tenant draft
                </h3>
                <p className="text-xs text-[#54665D] mt-0.5">
                  Creates an empty, hidden <span className="font-mono">institution_id</span> placeholder without publishing live campus data.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close tenant draft modal"
                onClick={onCloseDraftModal}
                className="p-1.5 rounded-md text-[#54665D] hover:bg-[#EEF3F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateDraft} className="mt-4 space-y-3">
              {error && (
                <p role="alert" className="p-2.5 rounded-lg bg-[#FEF2F2] text-xs text-[#8A1C14]">
                  {error}
                </p>
              )}
              <div>
                <label htmlFor="di-name" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Institution name
                </label>
                <input
                  id="di-name"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slug) setSlug(slugifyInstitutionName(e.target.value));
                  }}
                  placeholder="University name"
                  className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="di-short" className="block text-xs font-medium text-[#2E4037] mb-1">
                    Short label
                  </label>
                  <input
                    id="di-short"
                    required
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder="Acronym"
                    className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="di-city" className="block text-xs font-medium text-[#2E4037] mb-1">
                    City
                  </label>
                  <input
                    id="di-city"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="di-loc" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Campus address (optional)
                </label>
                <input
                  id="di-loc"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="di-slug" className="block text-xs font-medium text-[#2E4037] mb-1">
                  Partition slug (institution_id)
                </label>
                <input
                  id="di-slug"
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                  placeholder="campus-name-city"
                  className="w-full h-10 px-3 font-mono text-sm border border-[#CED7D1] rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseDraftModal}
                  className="px-4 py-2 text-sm font-medium text-[#2E4037] hover:bg-[#EEF3F0] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Reserving…' : 'Create Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const ASSISTANCE_LABELS: Record<EscortRequest['assistanceType'], string> = {
  wheelchair_shuttle: 'Wheelchair Shuttle Van',
  visual_guide: 'Visual Guide Escort',
  medical_priority: 'Urgent / Medical Priority',
};

export function DashboardEscortsTab({
  institutionId,
  authToken,
  requests,
  onMutated,
}: {
  institutionId: string;
  authToken: string;
  requests: EscortRequest[];
  onMutated: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'dispatched' | 'completed'>('all');
  const [unitDrafts, setUnitDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible = requests.filter((r) => (filter === 'all' ? true : r.status === filter));

  const handleAction = async (req: EscortRequest, status: EscortStatus) => {
    setError(null);
    setBusyId(req.id);
    try {
      await patchAdminEscortRequest(
        institutionId,
        req.id,
        {
          status,
          assignedUnit: (unitDrafts[req.id] ?? req.assignedUnit) || 'Shuttle S1',
          staffNote: noteDrafts[req.id] ?? req.staffNote,
        },
        authToken,
      );
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update escort request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-0.5 bg-[#E9EEEB] rounded-lg" role="group" aria-label="Filter escort requests">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'dispatched', label: 'Dispatched' },
              { id: 'completed', label: 'Completed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                filter === tab.id ? 'bg-white text-[#0F1F18] shadow-xs' : 'text-[#4B5D54]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-[#54665D] font-mono tabular-nums">
          {requests.filter((r) => r.status === 'pending').length} awaiting dispatch
        </p>
      </div>

      <div className="bg-white border border-[#D8E0DA] rounded-xl divide-y divide-[#E8EDE9]">
        {visible.length === 0 ? (
          <p className="p-6 text-sm text-[#5A6B62]">No wheelchair or escort requests match this filter.</p>
        ) : (
          visible.map((req) => {
            const unitValue = unitDrafts[req.id] ?? req.assignedUnit;
            const noteValue = noteDrafts[req.id] ?? req.staffNote;
            return (
              <div key={req.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs text-[#54665D]">
                      <span className="font-mono font-semibold text-[#0B5D3B]">{req.ticketCode}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-medium text-[#0F1F18]">{ASSISTANCE_LABELS[req.assistanceType]}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{formatPassTime(req.createdAt)}</span>
                    </p>
                    <h3 className="text-sm font-semibold text-[#0F1F18]">
                      {req.requesterName}{' '}
                      <span className="font-mono font-normal text-xs text-[#54665D]">({req.phone})</span>
                    </h3>
                    <p className="text-xs text-[#2E4037]">
                      Pickup: <span className="font-medium">{req.pickupLabel}</span> → Destination:{' '}
                      <span className="font-medium">{req.destinationName}</span>
                    </p>
                    {req.notes && <p className="text-xs text-[#54665D]">{req.notes}</p>}
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded text-xs font-semibold capitalize shrink-0 w-fit ${
                      req.status === 'pending'
                        ? 'bg-[#FDF6E9] text-[#9A5B00] border border-[#E7CE9C]'
                        : req.status === 'dispatched'
                          ? 'bg-[#ECF5F0] text-[#0B5D3B] border border-[#B8D7C6]'
                          : req.status === 'completed'
                            ? 'bg-[#EEF2EF] text-[#374A41] border border-[#D4DDD7]'
                            : 'bg-[#FEF2F2] text-[#8A1C14] border border-[#F2C6C2]'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr_auto] gap-2.5 items-center">
                  <input
                    type="text"
                    aria-label={`Assigned unit for ${req.ticketCode}`}
                    value={unitValue}
                    onChange={(e) => setUnitDrafts((p) => ({ ...p, [req.id]: e.target.value }))}
                    placeholder="Unit (e.g., Shuttle S1)"
                    className="h-9 px-3 text-xs border border-[#CED7D1] rounded-lg"
                  />
                  <input
                    type="text"
                    aria-label={`Dispatch note for ${req.ticketCode}`}
                    value={noteValue}
                    onChange={(e) => setNoteDrafts((p) => ({ ...p, [req.id]: e.target.value }))}
                    placeholder="Dispatch remark or ETA…"
                    className="h-9 px-3 text-xs border border-[#CED7D1] rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    {req.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => handleAction(req, 'dispatched')}
                        className="px-3 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        Dispatch Unit
                      </button>
                    )}
                    {(req.status === 'pending' || req.status === 'dispatched') && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleAction(req, 'completed')}
                          className="px-3 py-2 text-xs font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => handleAction(req, 'cancelled')}
                          className="px-2.5 py-2 text-xs font-medium text-[#B42318] hover:bg-[#FEF2F2] rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function DashboardWatchlistTab({
  institutionId,
  authToken,
  rules,
  isAdmin,
  onMutated,
}: {
  institutionId: string;
  authToken: string;
  rules: WatchlistRulePublic[];
  isAdmin: boolean;
  onMutated: () => Promise<void>;
}) {
  const [matchType, setMatchType] = useState<WatchlistMatchType>('plate');
  const [pattern, setPattern] = useState('');
  const [severity, setSeverity] = useState<WatchlistSeverity>('advisory');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await createAdminWatchlistRule(
        institutionId,
        { matchType, pattern, severity, reason },
        authToken,
      );
      setPattern('');
      setReason('');
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add watchlist rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rule: WatchlistRulePublic) => {
    setBusyId(rule.id);
    setError(null);
    try {
      await patchAdminWatchlistRule(institutionId, rule.id, !rule.active, authToken);
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update rule.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rule: WatchlistRulePublic) => {
    setBusyId(rule.id);
    setError(null);
    try {
      await deleteAdminWatchlistRule(institutionId, rule.id, authToken);
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove rule.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {!isAdmin && (
        <div className="p-3.5 rounded-xl bg-[#FAFBF9] border border-[#D8E0DA] text-xs text-[#4B5D54] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#0B5D3B] shrink-0" aria-hidden="true" />
          <span>
            Gate Operator view — Watchlist entries are read-only. Contact a Campus Administrator to add or remove gate rules.
          </span>
        </div>
      )}

      {error && (
        <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
          {error}
        </p>
      )}

      {isAdmin && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-[#D8E0DA] rounded-xl p-5 space-y-3.5"
        >
          <div>
            <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
              Add security watchlist flag
            </h2>
            <p className="text-xs text-[#54665D] mt-0.5">
              Flags matching vehicle plates or masked CNIC/passport records privately for gate staff without alerting public visitors.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="wl-type" className="block text-xs font-medium text-[#2E4037] mb-1">
                Match field
              </label>
              <select
                id="wl-type"
                value={matchType}
                onChange={(e) => setMatchType(e.target.value as WatchlistMatchType)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="plate">Vehicle Plate</option>
                <option value="document">CNIC / Passport</option>
              </select>
            </div>
            <div>
              <label htmlFor="wl-pattern" className="block text-xs font-medium text-[#2E4037] mb-1">
                Identifier
              </label>
              <input
                id="wl-pattern"
                required
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder={matchType === 'plate' ? 'ICT-9999' : '61101-1234567-1'}
                className="w-full h-10 px-3 font-mono text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="wl-severity" className="block text-xs font-medium text-[#2E4037] mb-1">
                Alert level
              </label>
              <select
                id="wl-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as WatchlistSeverity)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
              >
                <option value="advisory">Advisory (Verify at gate)</option>
                <option value="restrict">Restrict (Supervisor hold)</option>
              </select>
            </div>
            <div>
              <label htmlFor="wl-reason" className="block text-xs font-medium text-[#2E4037] mb-1">
                Security reason
              </label>
              <input
                id="wl-reason"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Expired vendor pass"
                className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              {saving ? 'Adding…' : 'Add Watchlist Rule'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-2.5 px-4">Identifier</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Reason & Added By</th>
                <th className="py-2.5 px-4">State</th>
                {isAdmin && <th className="py-2.5 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] text-xs">
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="py-8 px-4 text-center text-[#5A6B62]">
                    No watchlist entries configured for {institutionId}.
                  </td>
                </tr>
              ) : (
                rules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F1F18]">{rule.patternDisplay}</td>
                    <td className="py-3 px-4 text-[#374A41]">
                      {rule.matchType === 'plate' ? 'Vehicle Plate' : 'ID Document'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold uppercase ${
                          rule.severity === 'restrict'
                            ? 'bg-[#FEF2F2] text-[#8A1C14] border border-[#F2C6C2]'
                            : 'bg-[#FFFBEB] text-[#78350F] border border-[#F3D792]'
                        }`}
                      >
                        {rule.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#0F1F18] font-medium">{rule.reason}</p>
                      <p className="text-[11px] text-[#5D6E65]">
                        By {rule.createdBy} · {formatPassTime(rule.createdAt)}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-medium text-[#0F1F18]">
                      {rule.active ? 'Active' : 'Paused'}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === rule.id}
                            onClick={() => handleToggle(rule)}
                            className="px-2.5 py-1.5 font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-md cursor-pointer"
                          >
                            {rule.active ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rule.id}
                            onClick={() => handleDelete(rule)}
                            aria-label={`Delete watchlist rule ${rule.patternDisplay}`}
                            className="p-1.5 text-[#B42318] hover:bg-[#FEF2F2] rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function DashboardStaffTab({
  authToken,
  currentUser,
  staff,
  onMutated,
}: {
  authToken: string;
  currentUser: AdminUser;
  staff: StaffAccountPublic[];
  onMutated: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('Gate Operator');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await createAdminStaff({ name, email, role, password }, authToken);
      setName('');
      setEmail('');
      setPassword('');
      setRole('Gate Operator');
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffAccountPublic) => {
    setBusyId(member.id);
    setError(null);
    try {
      await patchAdminStaffStatus(member.id, !member.active, authToken);
      await onMutated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update staff status.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <p role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#F2C6C2] text-xs text-[#8A1C14]">
          {error}
        </p>
      )}

      <form onSubmit={handleCreate} className="bg-white border border-[#D8E0DA] rounded-xl p-5 space-y-3.5">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#0F1F18]">
            Create gate operator or campus administrator
          </h2>
          <p className="text-xs text-[#54665D] mt-0.5">
            Gate Operators can verify passes, inspect visitor IDs, export gate logs, and dispatch escorts, while campus building, transport, watchlist rules, and staff settings stay restricted to Campus Administrators.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="st-name" className="block text-xs font-medium text-[#2E4037] mb-1">
              Full name
            </label>
            <input
              id="st-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Subedar Kamran"
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="st-email" className="block text-xs font-medium text-[#2E4037] mb-1">
              Staff email
            </label>
            <input
              id="st-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@aiou.edu.pk"
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="st-role" className="block text-xs font-medium text-[#2E4037] mb-1">
              Role
            </label>
            <select
              id="st-role"
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full h-10 px-3 text-sm bg-white border border-[#CED7D1] rounded-lg"
            >
              <option value="Gate Operator">Gate Operator</option>
              <option value="Campus Administrator">Campus Administrator</option>
            </select>
          </div>
          <div>
            <label htmlFor="st-pass" className="block text-xs font-medium text-[#2E4037] mb-1">
              Password (8+ chars)
            </label>
            <input
              id="st-pass"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#CED7D1] rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B5D3B] hover:bg-[#08472D] rounded-lg disabled:opacity-50 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            {saving ? 'Creating…' : 'Create Staff Account'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-2.5 px-4">Name</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE] text-xs">
              {staff.map((member) => {
                const isSelf = member.id === currentUser.id;
                return (
                  <tr key={member.id} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-4 font-semibold text-[#0F1F18]">
                      {member.name}
                      {isSelf && <span className="ml-1.5 text-[11px] font-normal text-[#0B5D3B]">(You)</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#374A41]">{member.email}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-medium text-[11px] ${
                          member.role === 'Campus Administrator'
                            ? 'bg-[#ECF5F0] text-[#0B5D3B] border border-[#B8D7C6]'
                            : 'bg-[#EEF2EF] text-[#374A41] border border-[#D4DDD7]'
                        }`}
                      >
                        {member.role}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium">
                      <span className={member.active ? 'text-[#156F42]' : 'text-[#8A1C14]'}>
                        {member.active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === member.id || isSelf}
                        onClick={() => handleToggleActive(member)}
                        className="px-2.5 py-1.5 font-medium text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-md disabled:opacity-40 cursor-pointer"
                      >
                        {member.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
