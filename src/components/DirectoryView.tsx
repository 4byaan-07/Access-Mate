import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Minus, Navigation, Search } from 'lucide-react';
import type { Building, BuildingCategory, PublicCampusPayload } from '../types/campus';
import { formatPassTime } from '../utils/validation';

interface DirectoryViewProps {
  campus: PublicCampusPayload;
  onRouteToBuilding: (buildingId: string) => void;
  onOpenReportModal: (building?: Building) => void;
  onOpenGateCheckIn: (gateId: string) => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | BuildingCategory; label: string }> = [
  { id: 'all', label: 'All Spaces' },
  { id: 'academic', label: 'Academic' },
  { id: 'student_services', label: 'Student Services' },
  { id: 'administration', label: 'Administration' },
  { id: 'amenity', label: 'Facilities' },
  { id: 'gate', label: 'Gates' },
];

const SEVERITY_STYLE = {
  high: 'text-[#B42318] font-semibold',
  medium: 'text-[#9A5B00] font-medium',
  low: 'text-[#3F5249] font-medium',
};

const REPORT_STATUS_LABEL = {
  open: 'Open',
  in_progress: 'In progress',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

function FeatureCell({ available, label }: { available: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs ${
        available ? 'text-[#156F42] font-medium' : 'text-[#73837B]'
      }`}
    >
      {available ? (
        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className="sr-only">{label}: </span>
      {available ? 'Yes' : 'No'}
    </span>
  );
}

export function DirectoryView({
  campus,
  onRouteToBuilding,
  onOpenReportModal,
  onOpenGateCheckIn,
}: DirectoryViewProps) {
  const [category, setCategory] = useState<'all' | BuildingCategory>('all');
  const [query, setQuery] = useState('');
  const [onlyElevators, setOnlyElevators] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campus.buildings
      .filter((b) => {
        if (category !== 'all' && b.category !== category) return false;
        if (onlyElevators && !b.accessibility.elevator) return false;
        if (!q) return true;
        return (
          b.name.toLowerCase().includes(q) ||
          b.code.toLowerCase().includes(q) ||
          b.departments.some((d) => d.toLowerCase().includes(q)) ||
          b.services.some((s) => s.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [campus.buildings, category, query, onlyElevators]);

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs sm:text-sm text-[#4D6056]">
            {campus.institution.name} · Sector H-8, {campus.institution.city}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1F18]">
            Buildings & accessibility directory
          </h1>
          <p className="text-sm text-[#4B5D54] max-w-2xl">
            Verified faculty blocks, student facilitation counters, and access features including ramp slopes, lifts, restrooms, tactile paths, and Braille signage.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenReportModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0B5D3B] rounded-lg hover:bg-[#08472D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
          Report Barrier
        </button>
      </div>

      {/* Filters bar */}
      <section aria-label="Directory filters" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9EEEB] rounded-lg" role="group" aria-label="Building categories">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={category === tab.id}
              onClick={() => setCategory(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === tab.id
                  ? 'bg-white text-[#0F1F18] shadow-xs'
                  : 'text-[#4B5D54] hover:text-[#0F1F18]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2A3C33] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyElevators}
              onChange={(e) => setOnlyElevators(e.target.checked)}
              className="w-4 h-4 rounded border-[#BFCAC3] accent-[#0B5D3B]"
            />
            Elevator required
          </label>
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-[#5D6E65] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="directory-search" className="sr-only">
              Filter buildings or departments
            </label>
            <input
              id="directory-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search department or service…"
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-[#D3DCD6] rounded-lg text-[#0F1F18] placeholder:text-[#6D7E75] focus:border-[#0B5D3B]"
            />
          </div>
        </div>
      </section>

      {/* Accessibility Matrix Table */}
      <section aria-label="Campus accessibility table" className="surface-panel bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Building & Key Offices</th>
                <th className="py-3 px-4">Hours</th>
                <th className="py-3 px-3">Ramp</th>
                <th className="py-3 px-3">Elevator</th>
                <th className="py-3 px-3">Restroom</th>
                <th className="py-3 px-3">Tactile</th>
                <th className="py-3 px-3">Braille</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF0EC] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-sm text-[#5A6B62]">
                    No buildings match the selected filters.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setCategory('all');
                        setQuery('');
                        setOnlyElevators(false);
                      }}
                      className="font-medium text-[#0B5D3B] underline underline-offset-2 cursor-pointer"
                    >
                      Show all buildings
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F8FAF8] transition-colors align-top">
                    <td className="py-3.5 px-4 font-mono text-xs font-medium text-[#0B5D3B] whitespace-nowrap">
                      {b.code}
                    </td>
                    <td className="py-3.5 px-4 max-w-sm">
                      <p className="font-semibold text-[#0F1F18]">{b.name}</p>
                      <p className="mt-0.5 text-xs text-[#54665D]">
                        {b.departments.slice(0, 3).join(' · ')}
                        {b.departments.length > 3 ? ` · +${b.departments.length - 3} more` : ''}
                      </p>
                      {b.accessibility.notes && (
                        <p className="mt-1 text-xs text-[#63746B]">{b.accessibility.notes}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#3D4F46] whitespace-nowrap">
                      {b.hours}
                      {b.contactExt && (
                        <span className="block text-[#64756C] font-mono tabular-nums mt-0.5">
                          {b.contactExt}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FeatureCell available={b.accessibility.wheelchairRamp} label="Ramp" />
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FeatureCell available={b.accessibility.elevator} label="Elevator" />
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FeatureCell available={b.accessibility.accessibleRestroom} label="Accessible restroom" />
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FeatureCell available={b.accessibility.tactilePaving} label="Tactile paving" />
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <FeatureCell available={b.accessibility.brailleSignage} label="Braille signage" />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {b.isGate && (
                          <button
                            type="button"
                            onClick={() => onOpenGateCheckIn(b.id)}
                            className="text-xs font-medium text-[#374A41] hover:text-[#0B5D3B] cursor-pointer"
                          >
                            QR Pass
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRouteToBuilding(b.id)}
                          aria-label={`Route to ${b.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B5D3B] bg-[#ECF5F0] hover:bg-[#DCECE3] rounded-md cursor-pointer"
                        >
                          <Navigation className="w-3 h-3" aria-hidden="true" />
                          Route
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Public Accessibility Reports & Maintenance Notices */}
      <section aria-labelledby="reports-feed-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 id="reports-feed-heading" className="font-display text-xl font-semibold text-[#0F1F18]">
              Recent accessibility notices
            </h2>
            <p className="text-sm text-[#4F6158]">
              Reported by AIOU students, faculty, and visitors. Confirmed pathway closures reroute Wheelchair navigation automatically.
            </p>
          </div>
          <span className="text-xs text-[#5B6D64] font-mono tabular-nums">
            {campus.reports.length} published {campus.reports.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        <div className="surface-panel bg-white border border-[#D8E0DA] rounded-xl divide-y divide-[#E9EEEB]">
          {campus.reports.length === 0 ? (
            <p className="p-6 text-sm text-[#5A6B62]">
              No active accessibility barriers are reported across AIOU Sector H-8.
            </p>
          ) : (
            campus.reports.map((report) => (
              <article key={report.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 max-w-3xl">
                  <p className="text-xs text-[#5A6B62]">
                    <span className={SEVERITY_STYLE[report.severity]}>
                      {report.severity.charAt(0).toUpperCase() + report.severity.slice(1)} priority
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span>{report.category}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="text-[#102019] font-medium">
                      {REPORT_STATUS_LABEL[report.status]}
                    </span>
                    {report.blocksStepFree && report.status !== 'resolved' && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#B42318] font-medium">Affects step-free routing</span>
                      </>
                    )}
                  </p>
                  <h3 className="text-sm font-semibold text-[#0F1F18]">{report.locationLabel}</h3>
                  <p className="text-sm text-[#41534A] leading-relaxed">{report.description}</p>
                  {report.adminNote && (
                    <p className="text-xs text-[#274B3A] pt-1">
                      Campus response: {report.adminNote}
                    </p>
                  )}
                </div>
                <p className="text-xs font-mono tabular-nums text-[#62726A] whitespace-nowrap shrink-0">
                  {formatPassTime(report.createdAt)} · {report.reporterRole}
                </p>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
