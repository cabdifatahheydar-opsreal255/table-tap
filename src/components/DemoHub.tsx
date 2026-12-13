// src/components/DemoHub.tsx
import { useState } from 'react';
import {
  ArrowRight,
  ChefHat,
  Copy,
  Check,
  LayoutGrid,
  QrCode,
  Sparkles,
} from 'lucide-react';
import { HERO_IMAGE_URL } from '../shared/menuData';
import { getCopy } from '../utils/i18n';
import { QrCodeCard } from './QrCodeCard';
import type { AppLang, TableInfo, TableStatus } from '../shared/types';

interface DemoHubProps {
  tables: TableInfo[];
  activeOrderCount: number;
  activeAlertCount: number;
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  onNavigate: (path: string) => void;
}

const TABLE_STATUS_TEXT: Record<TableStatus, { en: string; fr: string; color: string }> = {
  idle: { en: 'Idle', fr: 'Libre', color: 'text-emerald-400' },
  ordering: { en: 'Ordering', fr: 'En cours', color: 'text-amber-300' },
  assistance: { en: 'Calling Waiter', fr: 'Appel serveur', color: 'text-red-400' },
  ready: { en: 'Food Ready', fr: 'Plat prêt', color: 'text-blue-400' },
};

export function DemoHub({
  tables,
  activeOrderCount,
  activeAlertCount,
  lang,
  onChangeLang,
  onNavigate,
}: DemoHubProps) {
  const copy = getCopy(lang);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [copiedTable, setCopiedTable] = useState<number | null>(null);

  async function copyTableLink(tableNumber: number) {
    try {
      const url = `${window.location.origin}/table/${tableNumber}`;
      await navigator.clipboard.writeText(url);
      setCopiedTable(tableNumber);
      window.setTimeout(() => setCopiedTable(null), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 border-b border-white/[0.08] bg-[#0B1120]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-2xl font-semibold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            TableTap
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#94A3B8]">
            <a
              href="#qr-simulator"
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'fr' ? 'Simulateur QR' : 'QR Simulator'}
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/staff')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'fr' ? 'Espace Équipe' : 'Staff Dashboard'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/kitchen')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'fr' ? 'Écran Cuisine' : 'Kitchen Display'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/table/1')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'fr' ? 'La Carte' : 'Guest Menu'}
            </button>
          </nav>

          <button
            type="button"
            onClick={() => onNavigate('/table/1')}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] transition-colors whitespace-nowrap shrink-0"
          >
            <span>{copy.scanTable1}</span>
          </button>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-4 sm:px-6 py-10 space-y-16">
        {/* Editorial Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8 py-2">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-medium text-[#D4AF37]">{copy.heroKicker}</p>
                <div
                  className="inline-flex h-9 items-center rounded-xl bg-[#131C31] border border-white/10 p-0.5"
                  role="group"
                  aria-label="Language"
                >
                  {(['en', 'fr'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onChangeLang(code)}
                      className={`h-8 rounded-lg px-2.5 text-xs font-semibold uppercase transition-colors ${
                        lang === code
                          ? 'bg-[#D4AF37] text-[#0B1120]'
                          : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-tight text-[#F8FAFC]">
                {copy.heroTitle}
              </h1>
              <p className="text-base text-[#94A3B8] leading-relaxed max-w-xl">
                {copy.heroDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/table/1')}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#D4AF37] px-6 text-sm font-semibold text-[#0B1120] hover:bg-[#E5C158] transition-colors whitespace-nowrap"
              >
                <QrCode className="h-4 w-4" />
                <span>{copy.launchTable1}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/staff')}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#131C31] border border-white/12 px-5 text-sm font-medium text-[#F8FAFC] hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap"
              >
                <LayoutGrid className="h-4 w-4 text-[#D4AF37]" />
                <span>{copy.openStaff}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] overflow-hidden rounded-2xl border border-white/10 bg-[#131C31]">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE_URL}
                  alt="TableTap Coastal French Bistro candlelit dining room"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center p-10 bg-gradient-to-br from-[#131C31] to-[#0B1120]">
                  <span className="font-display text-3xl text-[#D4AF37]">TableTap Bistrot</span>
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1120]/85 via-[#0B1120]/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="font-display text-2xl font-semibold text-[#F8FAFC]">
                    {copy.customerTagline}
                  </p>
                  <p className="text-xs text-[#CBD5E1]">{copy.hubTip}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Operations Role Switcher Strip */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <Sparkles className="h-5 w-5 text-[#D4AF37]" />
              <h2 className="font-display text-2xl font-semibold text-[#F8FAFC]">
                {lang === 'fr' ? 'Application Client' : 'Customer Web App'}
              </h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                {lang === 'fr'
                  ? 'Carte côtière française illustrée en euros, Serveur IA, partage d’addition (TVA 10 %) et suivi de commande.'
                  : 'Photographed Coastal French menu in Euros, menu-grounded AI waiter, 10% TVA bill splitting, and live order tracker.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/table/1')}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#D4AF37] hover:underline self-start"
            >
              <span>{lang === 'fr' ? 'Aperçu Client (Table 1)' : 'Preview as Table 1 Guest'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <LayoutGrid className="h-5 w-5 text-[#D4AF37]" />
              <h2 className="font-display text-2xl font-semibold text-[#F8FAFC]">
                {lang === 'fr' ? 'Espace Équipe' : 'Staff Dashboard'}
              </h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                {lang === 'fr'
                  ? 'Plan de salle en temps réel, transfert de table, envoi urgent en cuisine, alertes serveur et QR codes.'
                  : 'Whole-room floor map, atomic table transfer, rush dispatch, flashing waiter alerts, and per-table QR codes.'}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('/staff')}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#D4AF37] hover:underline"
              >
                <span>{lang === 'fr' ? 'Ouvrir l’Espace Équipe' : 'Enter Staff Portal'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <span className="text-xs font-mono-tabular text-[#94A3B8]">
                {activeOrderCount} {lang === 'fr' ? 'cmd' : 'orders'} · {activeAlertCount}{' '}
                {lang === 'fr' ? 'appels' : 'calls'}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-2">
              <ChefHat className="h-5 w-5 text-[#D4AF37]" />
              <h2 className="font-display text-2xl font-semibold text-[#F8FAFC]">
                {lang === 'fr' ? 'Écran Cuisine (KDS)' : 'Kitchen Display (KDS)'}
              </h2>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                {lang === 'fr'
                  ? 'Bons par table avec carillon sonore doux sur commande urgente, minuteur en direct et suivi Prêt à Servir.'
                  : 'Table tickets with soft synthesized rush chimes, live timers, transfer badges, and Cooking → Ready controls.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/kitchen')}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#D4AF37] hover:underline self-start"
            >
              <span>{lang === 'fr' ? 'Ouvrir l’Écran Cuisine' : 'Open Kitchen Display'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Simulated Table QR Code Wall */}
        <section id="qr-simulator" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F8FAFC]">
                {copy.hubQrTitle}
              </h2>
              <p className="mt-1 text-sm text-[#94A3B8]">{copy.hubQrSub}</p>
            </div>
            <p className="text-xs font-mono-tabular text-[#94A3B8]">
              {tables.length} {copy.tablesConfigured}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {tables.map((table) => {
              const statusInfo = TABLE_STATUS_TEXT[table.status];
              const tableUrl = `${window.location.origin}/table/${table.number}`;
              return (
                <div
                  key={table.id}
                  className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-5 flex flex-col items-center text-center space-y-4 hover:border-[#D4AF37]/40 transition-colors"
                >
                  <div className="w-full flex items-baseline justify-between">
                    <span className="font-mono-tabular text-lg font-semibold text-[#F8FAFC]">
                      Table {table.number}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        table.isOpen ? statusInfo.color : 'text-[#64748B]'
                      }`}
                    >
                      {table.isOpen
                        ? statusInfo[lang]
                        : lang === 'fr'
                          ? 'Fermée'
                          : 'Closed'}
                    </span>
                  </div>

                  <QrCodeCard url={tableUrl} tableNumber={table.number} size={144} />

                  <p className="text-xs text-[#94A3B8] font-mono-tabular">
                    {table.seats} {copy.guests} · /table/{table.number}
                  </p>

                  <div className="w-full flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/table/${table.number}`)}
                      className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] transition-colors whitespace-nowrap"
                    >
                      <span>
                        {copy.scanTable} {table.number}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyTableLink(table.number)}
                      aria-label={`Copy link for Table ${table.number}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B1120] border border-white/10 text-[#CBD5E1] hover:border-white/25"
                    >
                      {copiedTable === table.number ? (
                        <Check className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] py-8 mt-12">
        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <span>{copy.footerLeft}</span>
          <span>{copy.footerRight}</span>
        </div>
      </footer>
    </div>
  );
}
