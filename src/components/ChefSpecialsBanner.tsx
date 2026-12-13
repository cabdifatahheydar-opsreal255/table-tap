// src/components/ChefSpecialsBanner.tsx
import { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react';
import { DishVisual } from './DishVisual';
import { formatEuro, getCopy } from '../utils/i18n';
import type { AppLang, Dish } from '../shared/types';

interface ChefSpecialsBannerProps {
  specials: Dish[];
  specialStock: Record<string, number>;
  lang: AppLang;
  isClosed: boolean;
  getQtyInCart: (dishId: string) => number;
  onSelectDish: (dish: Dish) => void;
  onAddToCart: (dish: Dish) => void;
  onUpdateCartQty: (dishId: string, delta: number) => void;
}

export function ChefSpecialsBanner({
  specials,
  specialStock,
  lang,
  isClosed,
  getQtyInCart,
  onSelectDish,
  onAddToCart,
  onUpdateCartQty,
}: ChefSpecialsBannerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const copy = getCopy(lang);

  if (specials.length === 0) return null;

  function scrollRail(direction: 'left' | 'right') {
    const el = scrollRef.current;
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const offset = direction === 'left' ? -320 : 320;
    el.scrollBy({
      left: offset,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  }

  return (
    <section
      aria-label={copy.specialsTitle}
      className="space-y-4 rounded-2xl bg-[#11192C]/80 border border-[#D4AF37]/20 p-4 sm:p-5"
    >
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4AF37]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{copy.specialsKicker}</span>
          </p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            {copy.specialsTitle}
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">{copy.specialsSub}</p>
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => scrollRail('left')}
            aria-label={copy.scrollLeftLabel}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#131C31] border border-white/10 text-[#CBD5E1] hover:border-[#D4AF37]/50 hover:text-[#F8FAFC] transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollRail('right')}
            aria-label={copy.scrollRightLabel}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#131C31] border border-white/10 text-[#CBD5E1] hover:border-[#D4AF37]/50 hover:text-[#F8FAFC] transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scroll-pl-1"
      >
        {specials.map((dish) => {
          const remaining = specialStock[dish.id] ?? dish.initialSpecialStock ?? 0;
          const isSoldOut = remaining <= 0;
          const isLowStock = remaining > 0 && remaining <= 3;
          const qty = getQtyInCart(dish.id);
          const atMaxCart = qty >= remaining;
          const tagline =
            lang === 'fr' && dish.specialTaglineFr
              ? dish.specialTaglineFr
              : dish.specialTagline ?? dish.accentNote;

          const statusTextClass = isSoldOut
            ? 'text-red-300'
            : isLowStock
              ? 'text-amber-300'
              : 'text-emerald-300';

          const statusDotClass = isSoldOut
            ? 'bg-red-500'
            : isLowStock
              ? 'bg-amber-400'
              : 'bg-emerald-400';

          return (
            <article
              key={dish.id}
              className={`group flex w-[272px] sm:w-[300px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-[#131C31] transition-colors ${
                isSoldOut
                  ? 'border-white/[0.08] opacity-80'
                  : isLowStock
                    ? 'border-amber-400/35 hover:border-amber-400/60'
                    : 'border-[#D4AF37]/25 hover:border-[#D4AF37]/55'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectDish(dish)}
                className="relative text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
              >
                <div className={isSoldOut ? 'grayscale opacity-55' : ''}>
                  <DishVisual dish={dish} aspectClass="aspect-[4/3]" />
                </div>
                {isSoldOut && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#0B1120]/55">
                    <span className="border border-red-400/70 bg-[#0B1120]/90 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-red-200">
                      {copy.soldOut}
                    </span>
                  </div>
                )}
              </button>

              {/* Live Availability Counter Strip */}
              <div
                aria-live="polite"
                className="flex items-center justify-between gap-2 border-y border-white/[0.06] bg-[#0B1120]/70 px-4 py-2 text-xs"
              >
                <span className={`inline-flex items-center gap-1.5 font-semibold ${statusTextClass}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} aria-hidden="true" />
                  <span>
                    {isSoldOut ? copy.soldOut : isLowStock ? copy.lowStock : copy.inStock}
                  </span>
                </span>
                <span className={`font-mono-tabular font-semibold ${statusTextClass}`}>
                  {isSoldOut ? '0' : copy.portionsLeft(remaining)}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4 space-y-3.5">
                <div className="space-y-1.5">
                  {tagline && (
                    <p className="text-[11px] font-medium tracking-wide text-[#D4AF37]">
                      {tagline}
                    </p>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectDish(dish)}
                      className="text-left font-display text-xl font-semibold leading-snug text-[#F8FAFC] hover:text-[#D4AF37] transition-colors line-clamp-2"
                    >
                      {dish.name}
                    </button>
                    <span className="font-mono-tabular text-base font-semibold text-[#D4AF37] shrink-0 pt-0.5">
                      {formatEuro(dish.price, false)}
                    </span>
                  </div>
                  <p className="inline-flex items-center gap-1 text-xs text-[#94A3B8] font-mono-tabular">
                    <Clock className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                    <span>{dish.prep_time}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onSelectDish(dish)}
                    className="text-xs font-medium text-[#CBD5E1] hover:text-[#D4AF37] transition-colors whitespace-nowrap"
                  >
                    {copy.ingredientsPairing}
                  </button>

                  {isSoldOut ? (
                    <button
                      type="button"
                      disabled
                      className="flex h-11 items-center justify-center rounded-xl bg-white/[0.06] border border-white/10 px-4 text-xs font-semibold text-[#94A3B8] cursor-not-allowed whitespace-nowrap"
                    >
                      {copy.soldOut}
                    </button>
                  ) : qty === 0 ? (
                    <button
                      type="button"
                      disabled={isClosed}
                      onClick={() => onAddToCart(dish)}
                      className="flex h-11 items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] active:scale-[0.98] disabled:opacity-40 transition-all whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{copy.add}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateCartQty(dish.id, -1)}
                        aria-label={`Decrease quantity of ${dish.name}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1A2540] border border-white/10 text-[#F8FAFC] hover:border-[#D4AF37]/50"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-6 text-center font-mono-tabular text-sm font-semibold text-[#F8FAFC]">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={atMaxCart}
                        onClick={() => onUpdateCartQty(dish.id, 1)}
                        aria-label={`Increase quantity of ${dish.name}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#D4AF37] text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
