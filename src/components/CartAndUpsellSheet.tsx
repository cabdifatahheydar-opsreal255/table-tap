// src/components/CartAndUpsellSheet.tsx
import { useState } from 'react';
import { Check, Loader2, Minus, Plus, Send, UtensilsCrossed, Wine, X } from 'lucide-react';
import { formatEuro, getCopy } from '../utils/i18n';
import type { AppLang, Dish, ServeCourse } from '../shared/types';

export interface CartEntry {
  dish: Dish;
  quantity: number;
  notes?: string;
  serveCourse?: ServeCourse;
}

interface CartAndUpsellSheetProps {
  mode: 'closed' | 'cart' | 'upsell';
  tableNumber: number;
  lang: AppLang;
  cart: CartEntry[];
  specialStock?: Record<string, number>;
  quickDrinks: Dish[];
  onClose: () => void;
  onUpdateQty: (dishId: string, delta: number) => void;
  onUpdateServeCourse: (dishId: string, course: ServeCourse | undefined) => void;
  onSendToKitchen: () => Promise<{ ok: boolean; error?: string }>;
  onQuickAddDrink: (dish: Dish) => Promise<{ ok: boolean; error?: string }>;
}

export function CartAndUpsellSheet({
  mode,
  tableNumber,
  lang,
  cart,
  specialStock,
  quickDrinks,
  onClose,
  onUpdateQty,
  onUpdateServeCourse,
  onSendToKitchen,
  onQuickAddDrink,
}: CartAndUpsellSheetProps) {
  const copy = getCopy(lang);
  const [submitting, setSubmitting] = useState(false);
  const [addingDrinkId, setAddingDrinkId] = useState<string | null>(null);
  const [addedDrinkIds, setAddedDrinkIds] = useState<string[]>([]);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  if (mode === 'closed') return null;

  const subtotal = cart.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
  const starterEntries = cart.filter((item) => item.serveCourse === 'starter');
  const mainEntries = cart.filter((item) => item.serveCourse === 'main');
  const hasCourseTags = starterEntries.length > 0 || mainEntries.length > 0;

  async function handleSubmitOrder() {
    if (submitting || cart.length === 0) return;
    setError(null);
    setSubmitting(true);
    setAddedDrinkIds([]);
    const result = await onSendToKitchen();
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? 'Could not send order to kitchen.');
    }
  }

  async function handleAddQuickDrink(drink: Dish) {
    if (addingDrinkId) return;
    setError(null);
    setAddingDrinkId(drink.id);
    const result = await onQuickAddDrink(drink);
    setAddingDrinkId(null);
    if (!result.ok) {
      setError(result.error ?? 'Could not add drink.');
      return;
    }
    setAddedDrinkIds((prev) => [...prev, drink.id]);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'cart' ? copy.cartTitle : copy.oneMoreDrink}
    >
      <div className="flex max-h-[88vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl bg-[#0F172A] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {mode === 'cart' ? (
          <>
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F8FAFC]">
                  Table {tableNumber} · {copy.cartTitle}
                </h2>
                <p className="text-xs text-[#94A3B8]">{copy.cartSub}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close order review"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {cart.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#94A3B8]">{copy.cartEmpty}</div>
              ) : (
                <>
                  <div className="divide-y divide-white/[0.06]">
                    {cart.map((entry) => {
                      const hasLimit =
                        specialStock &&
                        Object.prototype.hasOwnProperty.call(specialStock, entry.dish.id);
                      const available = hasLimit ? specialStock[entry.dish.id] : null;
                      const exceedsStock = available !== null && entry.quantity > available;
                      const atMax = available !== null && entry.quantity >= available;

                      return (
                        <div key={entry.dish.id} className="py-4 first:pt-1 space-y-3">
                          <div className="flex items-center justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-[#F8FAFC] truncate">
                                {entry.dish.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[#94A3B8] font-mono-tabular">
                                {formatEuro(entry.dish.price, false)} {copy.each} ·{' '}
                                {entry.dish.prep_time}
                                {available !== null ? ` · ${copy.leftShort(available)}` : ''}
                              </p>
                              {exceedsStock && (
                                <p className="mt-1 text-xs font-medium text-red-300">
                                  {copy.maxStockToast(entry.dish.name, available)}
                                </p>
                              )}
                              {entry.notes && (
                                <p className="mt-1 text-xs text-[#D4AF37]/90">
                                  Note: {entry.notes}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onUpdateQty(entry.dish.id, -1)}
                                aria-label={`Remove one ${entry.dish.name}`}
                                className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#162036] border border-white/10 text-[#F8FAFC] hover:border-[#D4AF37]/50"
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <span className="w-6 text-center text-sm font-mono-tabular font-semibold text-[#F8FAFC]">
                                {entry.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={atMax}
                                onClick={() => onUpdateQty(entry.dish.id, 1)}
                                aria-label={`Add one ${entry.dish.name}`}
                                className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#162036] border border-white/10 text-[#F8FAFC] hover:border-[#D4AF37]/50 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* Course Pacing Selector: Starter / Main / Anytime */}
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs text-[#94A3B8] shrink-0">
                              {copy.serveAsLabel}
                            </span>
                            <div
                              role="group"
                              aria-label={`${copy.serveAsLabel} ${entry.dish.name}`}
                              className="inline-flex items-center rounded-xl bg-[#0B1120] border border-white/[0.08] p-1 gap-1"
                            >
                              <button
                                type="button"
                                aria-pressed={entry.serveCourse === 'starter'}
                                onClick={() =>
                                  onUpdateServeCourse(
                                    entry.dish.id,
                                    entry.serveCourse === 'starter' ? undefined : 'starter',
                                  )
                                }
                                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  entry.serveCourse === 'starter'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/45'
                                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                                }`}
                              >
                                {copy.courseStarter}
                              </button>
                              <button
                                type="button"
                                aria-pressed={entry.serveCourse === 'main'}
                                onClick={() =>
                                  onUpdateServeCourse(
                                    entry.dish.id,
                                    entry.serveCourse === 'main' ? undefined : 'main',
                                  )
                                }
                                className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                                  entry.serveCourse === 'main'
                                    ? 'bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/50'
                                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                                }`}
                              >
                                {copy.courseMain}
                              </button>
                              <button
                                type="button"
                                aria-pressed={!entry.serveCourse}
                                onClick={() => onUpdateServeCourse(entry.dish.id, undefined)}
                                className={`h-8 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                  !entry.serveCourse
                                    ? 'bg-white/10 text-[#F8FAFC]'
                                    : 'text-[#64748B] hover:text-[#CBD5E1]'
                                }`}
                              >
                                {copy.courseAnytime}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Kitchen Course Pacing Summary */}
                  {hasCourseTags && (
                    <div className="rounded-xl bg-[#131C31] border border-white/[0.08] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
                          <UtensilsCrossed className="h-3.5 w-3.5 text-[#D4AF37]" />
                          <span>{copy.coursePacingTitle}</span>
                        </span>
                        <span className="text-[11px] text-[#94A3B8]">{copy.coursePacingSub}</span>
                      </div>

                      {starterEntries.length > 0 && (
                        <div className="border-t border-white/[0.06] pt-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                            {copy.serveTogetherStarters}
                          </p>
                          <p className="mt-0.5 text-xs text-[#CBD5E1]">
                            {starterEntries
                              .map((e) => `${e.quantity}x ${e.dish.name}`)
                              .join(', ')}
                          </p>
                        </div>
                      )}

                      {mainEntries.length > 0 && (
                        <div className="border-t border-white/[0.06] pt-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#D4AF37]">
                            {copy.serveTogetherMains}
                          </p>
                          <p className="mt-0.5 text-xs text-[#CBD5E1]">
                            {mainEntries.map((e) => `${e.quantity}x ${e.dish.name}`).join(', ')}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="border-t border-white/[0.08] bg-[#0B1120] p-5 space-y-4">
              {error && (
                <div className="rounded-xl bg-red-950/60 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#94A3B8]">{copy.subtotalEstimate}</span>
                <span className="font-mono-tabular text-lg font-semibold text-[#F8FAFC]">
                  {formatEuro(subtotal)}
                </span>
              </div>
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => void handleSubmitOrder()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-6 text-sm font-semibold text-[#0B1120] hover:bg-[#E5C158] active:scale-[0.99] disabled:opacity-40 transition-all"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{copy.sendingToKitchen}</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>{copy.sendToKitchen}</span>
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Check className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-emerald-400">{copy.orderReceivedStaff}</p>
                  <h2 className="font-display text-2xl font-semibold text-[#F8FAFC] leading-tight">
                    {copy.oneMoreDrink}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drink prompt"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              <p className="text-sm text-[#94A3B8]">
                {copy.oneMoreDrinkSub} {tableNumber}.
              </p>

              {error && (
                <div className="rounded-xl bg-red-950/60 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}

              <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#131C31] border border-white/[0.08]">
                {quickDrinks.map((drink) => {
                  const isAdding = addingDrinkId === drink.id;
                  const wasAdded = addedDrinkIds.includes(drink.id);
                  const showThumb = Boolean(drink.imageUrl) && !failedThumbIds[drink.id];
                  return (
                    <div
                      key={drink.id}
                      className="flex items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0B1120]">
                          {showThumb ? (
                            <img
                              src={drink.imageUrl}
                              alt={drink.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              onError={() =>
                                setFailedThumbIds((prev) => ({ ...prev, [drink.id]: true }))
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Wine className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#F8FAFC] truncate">
                            {drink.name}
                          </p>
                          <p className="mt-1 text-xs text-[#94A3B8] truncate">
                            <span className="font-mono-tabular text-[#E2E8F0]">
                              {formatEuro(drink.price, false)}
                            </span>
                            {' · '}
                            {drink.prep_time}
                            {drink.pairing !== 'Any course'
                              ? ` · ${copy.pairsWith} ${drink.pairing}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isAdding}
                        onClick={() => void handleAddQuickDrink(drink)}
                        className={`flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                          wasAdded
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-[#D4AF37] text-[#0B1120] hover:bg-[#E5C158]'
                        }`}
                      >
                        {isAdding ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : wasAdded ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>{copy.added}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            <span>{copy.quickAdd}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/[0.08] bg-[#0B1120] p-4">
              <button
                type="button"
                onClick={onClose}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#162036] border border-white/10 text-sm font-medium text-[#F8FAFC] hover:bg-[#1E2B47] transition-colors"
              >
                {addedDrinkIds.length > 0 ? copy.doneTrackOrder : copy.noThanksTrack}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
