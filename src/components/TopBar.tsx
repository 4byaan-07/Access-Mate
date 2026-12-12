import { useState, type ReactNode } from 'react';
import {
  Building2,
  Bus,
  Compass,
  LayoutDashboard,
  Menu,
  QrCode,
  X,
} from 'lucide-react';
import type { AppView } from '../types/campus';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onQuickGateScan: () => void;
  onOpenStartup?: () => void;
}

interface NavItemConfig {
  id: AppView;
  label: string;
  renderPrefixIcon: (className: string) => ReactNode;
  renderMorphShape: () => ReactNode;
}

/**
 * Custom Google Maps-inspired pointer pin shape for the Navigate button hover morph.
 */
function GooglePinShape() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.25C7.996 2.25 4.75 5.496 4.75 9.5C4.75 14.54 11.12 20.92 11.46 21.25C11.76 21.54 12.24 21.54 12.54 21.25C12.88 20.92 19.25 14.54 19.25 9.5C19.25 5.496 16.004 2.25 12 2.25Z"
        fill="#EA4335"
        stroke="#0F1F18"
        strokeWidth="1.2"
      />
      <circle cx="12" cy="9.5" r="2.75" fill="#FFFFFF" />
    </svg>
  );
}

function DirectoryShape() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4"
        width="16"
        height="16"
        rx="2.5"
        fill="#ECF5F0"
        stroke="#0B5D3B"
        strokeWidth="1.75"
      />
      <path
        d="M8.5 8.5H11M13 8.5H15.5M8.5 12H11M13 12H15.5M10.5 20V15.5H13.5V20"
        stroke="#0B5D3B"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShuttleShape() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4.5"
        width="16"
        height="12.5"
        rx="3"
        fill="#0B5D3B"
      />
      <rect x="6" y="7" width="12" height="4.5" rx="1" fill="#FFFFFF" />
      <circle cx="8" cy="14.2" r="1.15" fill="#FFFFFF" />
      <circle cx="16" cy="14.2" r="1.15" fill="#FFFFFF" />
      <path
        d="M7 17V19.5M17 17V19.5"
        stroke="#0F1F18"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GateQrShape() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="none"
      aria-hidden="true"
    >
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" stroke="#0B5D3B" strokeWidth="1.8" fill="#ECF5F0" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" stroke="#0B5D3B" strokeWidth="1.8" fill="#ECF5F0" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" stroke="#0B5D3B" strokeWidth="1.8" fill="#ECF5F0" />
      <rect x="6.4" y="6.4" width="1.7" height="1.7" fill="#0B5D3B" />
      <rect x="15.9" y="6.4" width="1.7" height="1.7" fill="#0B5D3B" />
      <rect x="6.4" y="15.9" width="1.7" height="1.7" fill="#0B5D3B" />
      <path d="M14 14H16.5V16.5H14V14ZM17.5 17.5H20V20H17.5V17.5ZM14 19H16" stroke="#0B5D3B" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function DashboardShape() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6"
      fill="none"
      aria-hidden="true"
    >
      <rect x="3.5" y="4" width="7.5" height="9" rx="1.5" fill="#0B5D3B" />
      <rect x="13" y="4" width="7.5" height="5.5" rx="1.5" fill="#ECF5F0" stroke="#0B5D3B" strokeWidth="1.6" />
      <rect x="13" y="11.5" width="7.5" height="8.5" rx="1.5" fill="#0B5D3B" />
      <rect x="3.5" y="15" width="7.5" height="5" rx="1.5" fill="#ECF5F0" stroke="#0B5D3B" strokeWidth="1.6" />
    </svg>
  );
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'navigate',
    label: 'Navigate',
    renderPrefixIcon: (cls) => <Compass className={cls} aria-hidden="true" />,
    renderMorphShape: () => <GooglePinShape />,
  },
  {
    id: 'directory',
    label: 'Directory',
    renderPrefixIcon: (cls) => <Building2 className={cls} aria-hidden="true" />,
    renderMorphShape: () => <DirectoryShape />,
  },
  {
    id: 'transport',
    label: 'Transport',
    renderPrefixIcon: (cls) => <Bus className={cls} aria-hidden="true" />,
    renderMorphShape: () => <ShuttleShape />,
  },
  {
    id: 'gate-pass',
    label: 'Gate Pass',
    renderPrefixIcon: (cls) => <QrCode className={cls} aria-hidden="true" />,
    renderMorphShape: () => <GateQrShape />,
  },
  {
    id: 'dashboard',
    label: 'Dashboard',
    renderPrefixIcon: (cls) => <LayoutDashboard className={cls} aria-hidden="true" />,
    renderMorphShape: () => <DashboardShape />,
  },
];

export function TopBar({
  activeView,
  onNavigate,
  onQuickGateScan,
  onOpenStartup,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSelect = (view: AppView) => {
    setMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#DDE3DF] no-print">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-6">
        {/* Zone 1: AccessMate Emblem + Brand wordmark */}
        <button
          type="button"
          data-testid="topbar-brand-btn"
          onClick={() => {
            setMenuOpen(false);
            if (onOpenStartup) {
              onOpenStartup();
            } else {
              handleSelect('navigate');
            }
          }}
          className="inline-flex items-center gap-2.5 text-left text-[#0F1F18] hover:text-[#0B5D3B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <img
            src="/assets/aistudio/accessmate_selected_icon_932314db.png"
            alt="AccessMate Icon"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#0F1F18] p-1 object-contain shrink-0"
          />
          <span className="leading-tight">
            <span className="block font-display text-base sm:text-lg font-bold tracking-tight">
              AccessMate
            </span>
            <span className="hidden sm:block text-[10px] font-mono uppercase tracking-wider text-[#54665D]">
              AIOU H-8
            </span>
          </span>
        </button>

        {/* Zone 2: Morphing navigation items with leading icons & hover shape reveal */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-3 lg:gap-5">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-btn-${item.id}`}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleSelect(item.id)}
                className={`group relative inline-flex items-center justify-center px-2.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'text-[#0B5D3B]'
                    : 'text-[#44564D] hover:text-[#0F1F18]'
                }`}
              >
                {/* Normal state: Leading icon + text label (maintains constant outer button width) */}
                <span className="inline-flex items-center gap-1.5 transition-[opacity,transform] duration-200 ease-out group-hover:opacity-0 group-hover:scale-75 group-focus-visible:opacity-0 group-focus-visible:scale-75">
                  {item.renderPrefixIcon('w-4 h-4 shrink-0')}
                  <span>{item.label}</span>
                </span>

                {/* Hover / focus state: Centered symbolic morph shape (e.g., Google Maps pointer on Navigate) */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 scale-50 transition-[opacity,transform] duration-200 ease-out group-hover:opacity-100 group-hover:scale-100 group-focus-visible:opacity-100 group-focus-visible:scale-100"
                >
                  {item.renderMorphShape()}
                </span>

                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 -bottom-[1px] h-[2px] bg-[#0B5D3B]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action (+ mobile menu toggle below md) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onQuickGateScan();
            }}
            className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#0B5D3B] rounded-lg hover:bg-[#08472D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Scan Gate QR
          </button>
          <button
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#0F1F18] hover:bg-[#EEF3F0] transition-colors shrink-0 cursor-pointer"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#DDE3DF] bg-white px-4 py-2"
        >
          <div className="flex flex-col divide-y divide-[#EDF1EE]">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center gap-2.5 text-left py-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive ? 'text-[#0B5D3B] font-semibold' : 'text-[#2E3F37]'
                  }`}
                >
                  {item.renderPrefixIcon('w-4 h-4 shrink-0')}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
