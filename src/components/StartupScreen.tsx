import {
  ArrowRight,
  GraduationCap,
  Languages,
  Map as MapIcon,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import type { AppLanguage, PublicCampusPayload } from '../types/campus';
import { STARTUP_COPY } from '../utils/i18n';

export type StartupRoleChoice = 'visitor' | 'student' | 'map' | 'admin';

interface StartupScreenProps {
  campus: PublicCampusPayload | null;
  language: AppLanguage;
  onToggleLanguage: () => void;
  onSelectRole: (choice: StartupRoleChoice) => void;
}

export function StartupScreen({
  campus,
  language,
  onToggleLanguage,
  onSelectRole,
}: StartupScreenProps) {
  const copy = STARTUP_COPY[language];
  const isUr = language === 'ur';

  const mappedCount = campus
    ? campus.buildings.filter((b) => !b.isGate).length
    : 13;
  const gateCount = campus
    ? campus.buildings.filter((b) => b.isGate).length
    : 3;
  const shuttleCount = campus ? campus.transport.length : 5;

  return (
    <div
      data-testid="startup-screen"
      dir={isUr ? 'rtl' : 'ltr'}
      className="min-h-screen flex flex-col bg-[#F6F8F6] text-[#102019] relative"
    >
      {/* Fixed very dim AIOU emblem watermark across the background */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 flex items-center justify-center overflow-hidden"
      >
        <img
          src="/assets/aistudio/image_deee92d0.png"
          alt=""
          className="w-[min(65vw,560px)] h-auto opacity-[0.12] brightness-110 contrast-150 select-none mix-blend-multiply"
        />
      </div>

      {/* Clean top institutional strip with AccessMate icon */}
      <header className="relative z-10 border-b border-[#DDE3DF] bg-white/95">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/accessmate_selected_icon_932314db.png"
              alt="AccessMate Icon"
              className="w-9 h-9 rounded-lg bg-[#0F1F18] p-1 object-contain shrink-0"
            />
            <div className="min-w-0 pl-0.5">
              <p className="font-display text-base font-bold tracking-tight text-[#0F1F18] truncate">
                AccessMate
              </p>
              <p className="text-[11px] text-[#54665D] truncate">
                {copy.eyebrow}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="startup-language-toggle"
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
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col justify-center max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Focused intro heading */}
        <section className="max-w-3xl space-y-3">
          <p className="font-mono text-xs tracking-wide uppercase text-[#0B5D3B] font-medium">
            {copy.eyebrow}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#0F1F18] leading-[1.15]">
            {copy.title}
          </h1>
          <p className="text-sm sm:text-base text-[#4A5C53] leading-relaxed max-w-2xl">
            {copy.subtitle}
          </p>
        </section>

        {/* Three primary user pathways: Visitor, Student, Navigate Map */}
        <section
          aria-label="Campus entry options"
          className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch"
        >
          {/* Visitor Option */}
          <button
            type="button"
            data-testid="startup-role-visitor"
            onClick={() => onSelectRole('visitor')}
            className="group text-left bg-white border border-[#D4DDD7] hover:border-[#0B5D3B] rounded-xl p-6 flex flex-col justify-between gap-6 transition-colors min-h-[210px] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0B5D3B]"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-lg bg-[#ECF5F0] text-[#0B5D3B] inline-flex items-center justify-center">
                <QrCode className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-[#0F1F18] group-hover:text-[#0B5D3B] transition-colors">
                  {copy.visitorTitle}
                </h2>
                <p className="text-sm text-[#4B5D54] leading-relaxed">
                  {copy.visitorDesc}
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-[#EDF1EE] flex items-center justify-between text-sm font-semibold text-[#0B5D3B]">
              <span>{copy.visitorCta}</span>
              <ArrowRight
                className={`w-4 h-4 transition-transform group-hover:translate-x-1 ${isUr ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </div>
          </button>

          {/* Student Option */}
          <button
            type="button"
            data-testid="startup-role-student"
            onClick={() => onSelectRole('student')}
            className="group text-left bg-white border border-[#D4DDD7] hover:border-[#0B5D3B] rounded-xl p-6 flex flex-col justify-between gap-6 transition-colors min-h-[210px] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0B5D3B]"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-lg bg-[#ECF5F0] text-[#0B5D3B] inline-flex items-center justify-center">
                <GraduationCap className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-[#0F1F18] group-hover:text-[#0B5D3B] transition-colors">
                  {copy.studentTitle}
                </h2>
                <p className="text-sm text-[#4B5D54] leading-relaxed">
                  {copy.studentDesc}
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-[#EDF1EE] flex items-center justify-between text-sm font-semibold text-[#0B5D3B]">
              <span>{copy.studentCta}</span>
              <ArrowRight
                className={`w-4 h-4 transition-transform group-hover:translate-x-1 ${isUr ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </div>
          </button>

          {/* Navigate Map Option */}
          <button
            type="button"
            data-testid="startup-role-map"
            onClick={() => onSelectRole('map')}
            className="group text-left bg-[#0B5D3B] border border-[#0B5D3B] hover:bg-[#08472D] rounded-xl p-6 flex flex-col justify-between gap-6 transition-colors min-h-[210px] text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F1F18]"
          >
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-lg bg-white/15 text-white inline-flex items-center justify-center">
                <MapIcon className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-white">
                  {copy.mapTitle}
                </h2>
                <p className="text-sm text-[#DCEEE4] leading-relaxed">
                  {copy.mapDesc}
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-white/20 flex items-center justify-between text-sm font-semibold text-white">
              <span>{copy.mapCta}</span>
              <ArrowRight
                className={`w-4 h-4 transition-transform group-hover:translate-x-1 ${isUr ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </div>
          </button>
        </section>

        {/* Dedicated Administrative Login bar anchored directly underneath */}
        <section
          aria-label="Administrative login"
          className="bg-white border border-[#D4DDD7] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-[#EEF2EF] text-[#102019] inline-flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#54665D]">
                {copy.adminEyebrow}
              </p>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                {copy.adminTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#4B5D54] leading-relaxed">
                {copy.adminDesc}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="startup-role-admin"
            onClick={() => onSelectRole('admin')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#0F1F18] bg-[#EEF3F0] hover:bg-[#0F1F18] hover:text-white border border-[#C9D3CD] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            {copy.adminCta}
          </button>
        </section>

        {/* Subtle live campus metric strip */}
        <p className="text-xs font-mono tabular-nums text-[#5D6E65] flex flex-wrap items-center gap-x-5 gap-y-1">
          <span>{mappedCount} mapped AIOU blocks</span>
          <span aria-hidden="true">·</span>
          <span>{gateCount} QR entry/exit gates</span>
          <span aria-hidden="true">·</span>
          <span>{shuttleCount} shuttle routes</span>
        </p>
      </main>
    </div>
  );
}
