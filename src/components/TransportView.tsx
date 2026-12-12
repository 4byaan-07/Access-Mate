import { useMemo, useState } from 'react';
import { Accessibility, Navigation } from 'lucide-react';
import type { PublicCampusPayload, TransportKind } from '../types/campus';

interface TransportViewProps {
  campus: PublicCampusPayload;
  onShowBoardingStop: (buildingId: string) => void;
}

const KIND_LABEL: Record<TransportKind, string> = {
  internal_shuttle: 'Internal loop',
  metro_connector: 'Metro feeder',
  city_point: 'City point bus',
};

const STATUS_STYLE = {
  operating: 'text-[#156F42] font-medium',
  limited: 'text-[#9A5B00] font-medium',
  suspended: 'text-[#B42318] font-medium',
};

const PARKING_ZONES = [
  {
    zone: 'Gate 1 Accessible Drop-Off Bay',
    buildingId: 'aiou-gate-1',
    bays: 6,
    surface: 'Flush interlocking pavers with 1:16 curb cut',
    distance: '18 m to Main Gate Shuttle Stop (S1)',
  },
  {
    zone: 'Student Facilitation Priority Parking',
    buildingId: 'aiou-facilitation',
    bays: 4,
    surface: 'Wide marked asphalt bays beside south ramp',
    distance: '22 m to One-Window Priority Counter 1',
  },
  {
    zone: 'Central Library North-East Bays',
    buildingId: 'aiou-central-library',
    bays: 4,
    surface: 'Level concrete adjacent to eastern ramp plaza',
    distance: '28 m to Library ground glass entrance',
  },
  {
    zone: 'Medical Center Emergency & Clinic Bay',
    buildingId: 'aiou-medical',
    bays: 3,
    surface: 'Covered level driveway apron',
    distance: '10 m to automatic clinic doors',
  },
];

export function TransportView({ campus, onShowBoardingStop }: TransportViewProps) {
  const [filter, setFilter] = useState<'all' | 'lift' | 'internal'>('all');

  const routes = useMemo(() => {
    return campus.transport.filter((t) => {
      if (filter === 'lift') return t.wheelchairLift;
      if (filter === 'internal') return t.kind === 'internal_shuttle';
      return true;
    });
  }, [campus.transport, filter]);

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs sm:text-sm text-[#4D6056]">
            {campus.institution.name} · Sector H-8, {campus.institution.city}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1F18]">
            Campus shuttles & accessible transport
          </h1>
          <p className="text-sm text-[#4B5D54] max-w-2xl">
            Internal electric loop carts, Potohar / H-8 Metro Bus feeder connectors, Islamabad–Rawalpindi university points, and priority accessible drop-off bays.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#E9EEEB] rounded-lg w-fit" role="group" aria-label="Filter transport routes">
          {(
            [
              { id: 'all', label: 'All Routes' },
              { id: 'lift', label: 'Wheelchair Ramp' },
              { id: 'internal', label: 'Internal Loop' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === item.id
                  ? 'bg-white text-[#0F1F18] shadow-xs'
                  : 'text-[#4B5D54] hover:text-[#0F1F18]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Routes list */}
      <section aria-label="Shuttle and bus schedules" className="surface-panel bg-white border border-[#D8E0DA] rounded-xl divide-y divide-[#E8EDE9]">
        {routes.length === 0 ? (
          <p className="p-6 text-sm text-[#5A6B62]">
            No transport routes match this filter.
          </p>
        ) : (
          routes.map((route) => (
            <article key={route.id} className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
              <div className="space-y-2 max-w-3xl">
                <p className="text-xs text-[#5A6B62]">
                  <span className="font-mono font-medium text-[#0B5D3B]">{route.code}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{KIND_LABEL[route.kind]}</span>
                  <span aria-hidden="true"> · </span>
                  <span className={STATUS_STYLE[route.status]}>
                    {route.status.charAt(0).toUpperCase() + route.status.slice(1)}
                  </span>
                  {route.wheelchairLift && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="inline-flex items-center gap-1 text-[#0E5A8A] font-medium">
                        <Accessibility className="w-3.5 h-3.5" aria-hidden="true" />
                        Ramp / lift equipped
                      </span>
                    </>
                  )}
                </p>

                <h2 className="font-display text-lg font-semibold text-[#0F1F18]">{route.name}</h2>

                <p className="text-sm text-[#2E4037]">
                  <span className="text-[#5B6D64]">Stops: </span>
                  {route.stops.join(' → ')}
                </p>

                <p className="text-xs text-[#4F6158] leading-relaxed">{route.accessibilityNote}</p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 shrink-0 lg:min-w-[230px]">
                <div className="lg:text-right text-xs space-y-1">
                  <p className="font-mono tabular-nums font-medium text-[#0F1F18]">{route.frequency}</p>
                  <p className="text-[#5A6B62]">{route.hours}</p>
                  <p className="text-[#4B5D54]">{route.boardingLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onShowBoardingStop(route.boardingBuildingId)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5D3B] bg-[#ECF5F0] hover:bg-[#DCECE3] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                  Route to Boarding Stop
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {/* Accessible Parking & Drop-Off Zones */}
      <section aria-labelledby="parking-heading" className="space-y-4">
        <div>
          <h2 id="parking-heading" className="font-display text-xl font-semibold text-[#0F1F18]">
            Accessible parking & drop-off bays
          </h2>
          <p className="text-sm text-[#4F6158]">
            Visitors arriving by vehicle should register their vehicle number plate when scanning the entrance Gate QR code.
          </p>
        </div>

        <div className="surface-panel bg-white border border-[#D8E0DA] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#E2E8E4] bg-[#F7F9F7] text-xs font-semibold text-[#475950]">
                  <th className="py-3 px-4">Parking Zone</th>
                  <th className="py-3 px-4 text-right">Bays</th>
                  <th className="py-3 px-4">Surface & Curb Spec</th>
                  <th className="py-3 px-4">Nearest Access Point</th>
                  <th className="py-3 px-4 text-right">Map</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBF0EC] text-sm">
                {PARKING_ZONES.map((zone) => (
                  <tr key={zone.zone} className="hover:bg-[#F8FAF8]">
                    <td className="py-3 px-4 font-medium text-[#0F1F18]">{zone.zone}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F1F18]">{zone.bays}</td>
                    <td className="py-3 px-4 text-xs text-[#45574E]">{zone.surface}</td>
                    <td className="py-3 px-4 text-xs text-[#45574E]">{zone.distance}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onShowBoardingStop(zone.buildingId)}
                        className="text-xs font-medium text-[#0B5D3B] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        Route here
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
