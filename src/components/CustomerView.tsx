// src/components/CustomerView.tsx
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Check,
  ChefHat,
  Clock,
  Flame,
  Minus,
  Plus,
  Receipt,
  ShoppingBag,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import { DishVisual } from './DishVisual';
import { ChefSpecialsBanner } from './ChefSpecialsBanner';
import { AiWaiterSheet } from './AiWaiterSheet';
import { CartAndUpsellSheet, type CartEntry } from './CartAndUpsellSheet';
import { BillSplitModal } from './BillSplitModal';
import { formatEuro, getCopy } from '../utils/i18n';
import type {
  AppLang,
  Dish,
  DishCategory,
  Order,
  OrderStatus,
  ServeCourse,
  TableInfo,
} from '../shared/types';

interface CustomerViewProps {
  tableNumber: number;
  table: TableInfo | undefined;
  menu: Dish[];
  specialStock: Record<string, number>;
  tableOrders: Order[];
  hasActiveAlert: boolean;
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  onBackToHub: () => void;
  onPlaceOrder: (
    tableNumber: number,
    items: Array<{
      dishId: string;
      quantity: number;
      notes?: string;
      serveCourse?: ServeCourse;
    }>,
    isDrinkAddon?: boolean,
  ) => Promise<{ ok: true; order: Order } | { ok: false; error: string }>;
  onCallWaiter: (
    tableNumber: number,
    reason?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
}

const CATEGORY_IDS: Array<'all' | DishCategory> = ['all', 'entrees', 'plats', 'desserts', 'drinks'];
const DIETARY_FILTERS = ['All', 'Gluten-Free', 'Vegetarian', 'Dairy-Free'] as const;

function getOrderStepIndex(status: OrderStatus): number {
  switch (status) {
    case 'received':
    case 'accepted':
      return 0;
    case 'cooking':
      return 1;
    case 'ready':
      return 2;
    case 'served':
      return 3;
  }
}

export function CustomerView({
  tableNumber,
  table,
  menu,
  specialStock,
  tableOrders,
  hasActiveAlert,
  lang,
  onChangeLang,
  onBackToHub,
  onPlaceOrder,
  onCallWaiter,
}: CustomerViewProps) {
  const copy = getCopy(lang);
  const [selectedCategory, setSelectedCategory] = useState<'all' | DishCategory>('all');
  const [dietaryFilter, setDietaryFilter] = useState<(typeof DIETARY_FILTERS)[number]>('All');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [sheetMode, setSheetMode] = useState<'closed' | 'cart' | 'upsell'>('closed');
  const [aiOpen, setAiOpen] = useState(false);
  const [billSplitOpen, setBillSplitOpen] = useState(false);
  const [detailDish, setDetailDish] = useState<Dish | null>(null);
  const [detailNote, setDetailNote] = useState('');
  const [callingWaiter, setCallingWaiter] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cartBounceTick, setCartBounceTick] = useState(0);

  const quickDrinks = useMemo(() => menu.filter((d) => d.isQuickDrink), [menu]);
  const dailySpecials = useMemo(() => menu.filter((d) => d.isDailySpecial), [menu]);

  const filteredDishes = useMemo(() => {
    return menu.filter((dish) => {
      if (selectedCategory !== 'all' && dish.category !== selectedCategory) return false;
      if (dietaryFilter !== 'All' && !dish.dietaryTags.includes(dietaryFilter)) return false;
      return true;
    });
  }, [menu, selectedCategory, dietaryFilter]);

  const activeOrders = useMemo(
    () => tableOrders.filter((o) => o.status !== 'served'),
    [tableOrders],
  );
  const recentOrders = useMemo(() => tableOrders.slice(0, 3), [tableOrders]);

  const cartItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);

  function getAvailableStock(dishId: string): number | null {
    if (Object.prototype.hasOwnProperty.call(specialStock, dishId)) {
      return specialStock[dishId];
    }
    return null;
  }

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3200);
  }

  function addToCart(dish: Dish, notes?: string): boolean {
    const available = getAvailableStock(dish.id);
    const existingQty = cart.find((item) => item.dish.id === dish.id)?.quantity ?? 0;

    if (available !== null && existingQty + 1 > available) {
      showToast(copy.maxStockToast(dish.name, available));
      return false;
    }

    const defaultCourse: ServeCourse | undefined =
      dish.category === 'entrees'
        ? 'starter'
        : dish.category === 'plats'
          ? 'main'
          : undefined;

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.dish.id === dish.id);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = {
          ...next[idx],
          quantity: next[idx].quantity + 1,
          notes: notes?.trim() || next[idx].notes,
        };
        return next;
      }
      return [
        ...prev,
        {
          dish,
          quantity: 1,
          notes: notes?.trim() || undefined,
          ...(defaultCourse ? { serveCourse: defaultCourse } : {}),
        },
      ];
    });
    setCartBounceTick((t) => t + 1);
    return true;
  }

  function updateCartQty(dishId: string, delta: number) {
    if (delta > 0) {
      const available = getAvailableStock(dishId);
      const existing = cart.find((item) => item.dish.id === dishId);
      if (available !== null && existing && existing.quantity + delta > available) {
        showToast(copy.maxStockToast(existing.dish.name, available));
        return;
      }
      setCartBounceTick((t) => t + 1);
    }
    setCart((prev) =>
      prev
        .map((item) =>
          item.dish.id === dishId ? { ...item, quantity: item.quantity + delta } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function updateCartServeCourse(dishId: string, course: ServeCourse | undefined) {
    setCart((prev) =>
      prev.map((item) =>
        item.dish.id === dishId ? { ...item, serveCourse: course } : item,
      ),
    );
  }

  function getQtyInCart(dishId: string): number {
    return cart.find((item) => item.dish.id === dishId)?.quantity ?? 0;
  }

  function getDishDesc(dish: Dish): string {
    return lang === 'fr' && dish.descriptionFr ? dish.descriptionFr : dish.description;
  }

  async function handleCallWaiter() {
    if (callingWaiter) return;
    setCallingWaiter(true);
    const res = await onCallWaiter(tableNumber, `Table ${tableNumber} requested a waiter`);
    setCallingWaiter(false);
    if (res.ok) {
      showToast(copy.waiterOnWayTitle);
    } else {
      showToast(res.error ?? 'Could not alert staff.');
    }
  }

  async function handleSendToKitchen(): Promise<{ ok: boolean; error?: string }> {
    const payload = cart.map((entry) => ({
      dishId: entry.dish.id,
      quantity: entry.quantity,
      notes: entry.notes,
      ...(entry.serveCourse ? { serveCourse: entry.serveCourse } : {}),
    }));
    const res = await onPlaceOrder(tableNumber, payload, false);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setCart([]);
    setSheetMode('upsell');
    showToast(lang === 'fr' ? 'Commande envoyée en cuisine.' : 'Order sent to kitchen.');
    return { ok: true };
  }

  async function handleQuickAddDrink(drink: Dish): Promise<{ ok: boolean; error?: string }> {
    const res = await onPlaceOrder(
      tableNumber,
      [{ dishId: drink.id, quantity: 1, notes: 'Quick drink add-on' }],
      true,
    );
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    showToast(
      lang === 'fr'
        ? `${drink.name} ajouté à la Table ${tableNumber}.`
        : `${drink.name} added to Table ${tableNumber}.`,
    );
    return { ok: true };
  }

  const isClosed = table ? !table.isOpen : false;

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC] pb-28">
      {/* Compact 3-zone top bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-white/[0.08] bg-[#0B1120]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToHub}
              aria-label="Back to TableTap Hub"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <span className="font-display text-2xl font-semibold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0">
              TableTap
            </span>
          </div>

          <div className="text-xs font-mono-tabular text-[#D4AF37] whitespace-nowrap shrink-0">
            Table {tableNumber}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSheetMode('cart')}
              aria-label={
                cartItemCount > 0
                  ? `${copy.orderCount} (${cartItemCount})`
                  : copy.orderEmpty
              }
              className="relative flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#162036] border border-white/10 px-3 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="h-4 w-4 text-[#D4AF37]" />
              <span className="hidden sm:inline">{copy.orderCount}</span>
              <span
                key={`nav-cart-badge-${cartBounceTick}`}
                className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1.5 font-mono-tabular text-[11px] font-bold ${
                  cartItemCount > 0
                    ? 'bg-[#D4AF37] text-[#0B1120]'
                    : 'bg-white/10 text-[#94A3B8]'
                } ${cartBounceTick > 0 ? 'animate-cart-bounce' : ''}`}
              >
                {cartItemCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleCallWaiter()}
              disabled={callingWaiter || isClosed}
              aria-label={hasActiveAlert ? copy.waiterCalled : copy.callWaiter}
              className={`flex h-10 shrink-0 items-center gap-2 rounded-xl px-3 sm:px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                hasActiveAlert
                  ? 'bg-red-500/20 text-red-200 border border-red-500/40'
                  : 'bg-[#162036] text-[#F8FAFC] border border-white/10 hover:border-[#D4AF37]/50'
              }`}
            >
              <BellRing className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span className="hidden sm:inline">
                {hasActiveAlert ? copy.waiterCalled : copy.callWaiter}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 space-y-8">
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <p className="text-xs text-[#D4AF37] font-medium">
                Table {tableNumber} · {copy.bistroBadge}
              </p>
              <h1 className="mt-1 font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F8FAFC]">
                {copy.customerTagline}
              </h1>
            </div>
            <div className="flex flex-col sm:items-end gap-3">
              <p className="text-sm text-[#94A3B8] max-w-md sm:text-right">
                {copy.customerSubtitle}
              </p>
              <div className="flex items-center gap-2.5 self-start sm:self-end">
                {/* EN / FR Language Switcher */}
                <div
                  className="inline-flex h-11 items-center rounded-xl bg-[#131C31] border border-white/12 p-1"
                  role="group"
                  aria-label="Language"
                >
                  {(['en', 'fr'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onChangeLang(code)}
                      className={`h-9 rounded-lg px-3 text-xs font-semibold uppercase transition-colors ${
                        lang === code
                          ? 'bg-[#D4AF37] text-[#0B1120]'
                          : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setBillSplitOpen(true)}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#131C31] border border-white/12 px-4 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4AF37]/60 hover:text-[#D4AF37] transition-colors whitespace-nowrap"
                >
                  <Receipt className="h-4 w-4 text-[#D4AF37]" />
                  <span>{copy.splitBillTip}</span>
                </button>
              </div>
            </div>
          </div>

          {isClosed && (
            <div className="rounded-2xl bg-amber-950/40 border border-amber-500/30 p-4 text-sm text-amber-200">
              Table {tableNumber} {copy.tableClosedPrefix}
            </div>
          )}

          {hasActiveAlert && (
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#162036] border border-[#D4AF37]/40 px-5 py-4">
              <div className="flex items-center gap-3">
                <BellRing className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-[#F8FAFC]">{copy.waiterOnWayTitle}</p>
                  <p className="text-xs text-[#94A3B8]">
                    {copy.waiterOnWaySub} {tableNumber}.
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono-tabular text-[#D4AF37] whitespace-nowrap">
                {lang === 'fr' ? 'Prévenu' : 'Notified'}
              </span>
            </div>
          )}

          {recentOrders.length > 0 && (
            <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ChefHat className="h-4 w-4 text-[#D4AF37]" />
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">
                    {copy.liveOrderStatus} · Table {tableNumber}
                  </h2>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#94A3B8] font-mono-tabular">
                    {activeOrders.length > 0
                      ? `${activeOrders.length} ${copy.activeCount}`
                      : copy.allServed}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBillSplitOpen(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1120] border border-white/10 px-3 text-xs font-medium text-[#D4AF37] hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>{copy.splitCheck}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {recentOrders.map((order) => {
                  const stepIdx = getOrderStepIndex(order.status);
                  return (
                    <div
                      key={order.id}
                      className="pt-3 border-t border-white/[0.06] first:pt-0 first:border-t-0 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#E2E8F0] font-medium">
                          {order.items
                            .map((i) => {
                              const tag =
                                i.serveCourse === 'starter'
                                  ? ` [${copy.courseStarter}]`
                                  : i.serveCourse === 'main'
                                    ? ` [${copy.courseMain}]`
                                    : '';
                              return `${i.quantity}x ${i.name}${tag}`;
                            })
                            .join(', ')}
                        </span>
                        <span className="font-mono-tabular text-[#94A3B8]">
                          {formatEuro(order.total)}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {copy.stages.map((label, idx) => {
                          const completed = idx <= stepIdx;
                          const isCurrent = idx === stepIdx;
                          return (
                            <div key={label} className="space-y-1.5">
                              <div
                                className={`h-1.5 rounded-full transition-colors ${
                                  completed ? 'bg-[#D4AF37]' : 'bg-white/10'
                                }`}
                              />
                              <p
                                className={`text-[11px] font-medium ${
                                  isCurrent
                                    ? 'text-[#D4AF37]'
                                    : completed
                                      ? 'text-[#E2E8F0]'
                                      : 'text-[#64748B]'
                                }`}
                              >
                                {label}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Chef's Daily Specials Horizontal Scroll Banner */}
        <ChefSpecialsBanner
          specials={dailySpecials}
          specialStock={specialStock}
          lang={lang}
          isClosed={isClosed}
          getQtyInCart={getQtyInCart}
          onSelectDish={(dish) => {
            setDetailDish(dish);
            setDetailNote('');
          }}
          onAddToCart={(dish) => {
            addToCart(dish);
          }}
          onUpdateCartQty={updateCartQty}
        />

        {/* Course & Dietary Filter Controls */}
        <section className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORY_IDS.map((catId) => {
              const active = selectedCategory === catId;
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setSelectedCategory(catId)}
                  className={`h-11 shrink-0 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#D4AF37] text-[#0B1120]'
                      : 'bg-[#131C31] text-[#CBD5E1] border border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  {copy.categories[catId]}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="text-xs text-[#64748B] shrink-0 mr-1">{copy.dietaryLabel}</span>
            {DIETARY_FILTERS.map((tag) => {
              const active = dietaryFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setDietaryFilter(tag)}
                  className={`h-9 shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white/12 text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/5'
                  }`}
                >
                  {copy.dietaryFilters[tag]}
                </button>
              );
            })}
          </div>
        </section>

        {/* Visual Menu Grid */}
        <section aria-label="Bistro Menu">
          {filteredDishes.length === 0 ? (
            <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-10 text-center space-y-3">
              <Utensils className="h-6 w-6 text-[#94A3B8] mx-auto" />
              <p className="text-sm text-[#CBD5E1]">{copy.noMatchingDishes}</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setDietaryFilter('All');
                }}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120]"
              >
                {copy.showFullMenu}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredDishes.map((dish) => {
                const qty = getQtyInCart(dish.id);
                const available = getAvailableStock(dish.id);
                const isSoldOut = available !== null && available <= 0;
                const isLowStock = available !== null && available > 0 && available <= 3;
                const atMaxCart = available !== null && qty >= available;

                return (
                  <article
                    key={dish.id}
                    className={`group flex flex-col overflow-hidden rounded-2xl bg-[#131C31] border transition-colors ${
                      isSoldOut
                        ? 'border-white/[0.06] opacity-80'
                        : 'border-white/[0.08] hover:border-white/15'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setDetailDish(dish);
                        setDetailNote('');
                      }}
                      className="relative text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
                    >
                      <div className={isSoldOut ? 'grayscale opacity-55' : ''}>
                        <DishVisual dish={dish} />
                      </div>
                      {isSoldOut && (
                        <div className="absolute inset-0 flex items-center justify-center bg-[#0B1120]/55">
                          <span className="border border-red-400/70 bg-[#0B1120]/90 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-widest text-red-200">
                            {copy.soldOut}
                          </span>
                        </div>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setDetailDish(dish);
                              setDetailNote('');
                            }}
                            className="text-left font-display text-2xl font-semibold leading-snug text-[#F8FAFC] hover:text-[#D4AF37] transition-colors"
                          >
                            {dish.name}
                          </button>
                          <span className="font-mono-tabular text-base font-semibold text-[#D4AF37] shrink-0 pt-1">
                            {formatEuro(dish.price, false)}
                          </span>
                        </div>

                        <p className="text-sm text-[#94A3B8] leading-relaxed line-clamp-2">
                          {getDishDesc(dish)}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-[#94A3B8]">
                          <span className="font-mono-tabular">{dish.prep_time}</span>
                          {available !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-mono-tabular font-semibold ${
                                  isSoldOut
                                    ? 'text-red-300'
                                    : isLowStock
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }`}
                              >
                                {isSoldOut ? copy.soldOut : copy.leftShort(available)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {dish.allergens.length > 0
                              ? `${copy.containsPrefix} ${dish.allergens.join(', ')}`
                              : copy.noAllergens}
                          </span>
                          {dish.spice_level > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-amber-300">
                                <Flame className="h-3 w-3" />
                                {dish.spice_level === 1 ? copy.mildHeat : copy.spicy}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.06]">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailDish(dish);
                            setDetailNote('');
                          }}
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
                            onClick={() => addToCart(dish)}
                            className="flex h-11 items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] active:scale-[0.98] disabled:opacity-40 transition-all whitespace-nowrap"
                          >
                            <Plus className="h-4 w-4" />
                            <span>{copy.add}</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateCartQty(dish.id, -1)}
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
                              onClick={() => updateCartQty(dish.id, 1)}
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
          )}
        </section>
      </main>

      {/* Compact Sticky Bottom Thumb-Zone Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-white/[0.08] bg-[#0B1120]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="flex h-12 flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-[#131C31] border border-white/12 px-5 text-sm font-medium text-[#F8FAFC] hover:border-[#D4AF37]/60 transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-[#D4AF37]" />
            <span>{copy.askAiWaiter}</span>
          </button>

          <button
            type="button"
            onClick={() => setSheetMode('cart')}
            disabled={cartItemCount === 0}
            className="flex h-12 flex-1 sm:min-w-[240px] sm:flex-initial items-center justify-between gap-3 rounded-xl bg-[#D4AF37] px-5 text-sm font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:bg-[#1A2540] disabled:text-[#64748B] transition-colors whitespace-nowrap"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              <span>{cartItemCount > 0 ? copy.orderCount : copy.orderEmpty}</span>
              {cartItemCount > 0 && (
                <span
                  key={`bar-cart-badge-${cartBounceTick}`}
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-[#0B1120] px-1.5 font-mono-tabular text-xs font-bold text-[#D4AF37] ${
                    cartBounceTick > 0 ? 'animate-cart-bounce' : ''
                  }`}
                >
                  {cartItemCount}
                </span>
              )}
            </span>
            <span className="font-mono-tabular">{formatEuro(cartTotal)}</span>
          </button>
        </div>
      </div>

      {/* Dish Detail Modal */}
      {detailDish && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={detailDish.name}
        >
          <div className="flex max-h-[88vh] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl bg-[#0F172A] border border-white/10 overflow-hidden shadow-2xl">
            <div className="relative">
              <DishVisual dish={detailDish} aspectClass="aspect-[16/10]" />
              <button
                type="button"
                onClick={() => setDetailDish(null)}
                aria-label="Close dish details"
                className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1120]/80 text-[#F8FAFC] hover:bg-[#0B1120]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#F8FAFC] leading-tight">
                    {detailDish.name}
                  </h2>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    <span className="inline-flex items-center gap-1 font-mono-tabular">
                      <Clock className="h-3 w-3" /> {detailDish.prep_time}
                    </span>
                    {' · '}
                    {copy.pairsWith} {detailDish.pairing}
                  </p>
                </div>
                <span className="font-mono-tabular text-xl font-semibold text-[#D4AF37]">
                  {formatEuro(detailDish.price, false)}
                </span>
              </div>

              <p className="text-sm text-[#CBD5E1] leading-relaxed">{getDishDesc(detailDish)}</p>

              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-white/[0.08] text-xs">
                <div>
                  <p className="font-semibold text-[#F8FAFC] mb-1">{copy.ingredientsTitle}</p>
                  <p className="text-[#94A3B8] leading-relaxed">
                    {detailDish.ingredients.join(', ')}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#F8FAFC] mb-1">{copy.allergensTitle}</p>
                  <p className="text-[#94A3B8] leading-relaxed">
                    {detailDish.allergens.length > 0
                      ? `${copy.containsPrefix}: ${detailDish.allergens.join(', ')}`
                      : copy.noAllergens}
                    {detailDish.dietaryTags.length > 0
                      ? ` · ${detailDish.dietaryTags.join(', ')}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dish-note-input"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  {copy.kitchenNoteLabel}
                </label>
                <input
                  id="dish-note-input"
                  type="text"
                  value={detailNote}
                  onChange={(e) => setDetailNote(e.target.value)}
                  maxLength={120}
                  placeholder={copy.kitchenNotePlaceholder}
                  className="h-11 w-full rounded-xl bg-[#131C31] border border-white/10 px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-white/[0.08] bg-[#0B1120] p-4 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setDetailDish(null);
                  setAiOpen(true);
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#131C31] border border-white/10 px-4 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4AF37]/50 whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4 text-[#D4AF37]" />
                <span>{copy.askAiShort}</span>
              </button>
              <button
                type="button"
                disabled={
                  isClosed ||
                  (getAvailableStock(detailDish.id) !== null &&
                    (getAvailableStock(detailDish.id) ?? 0) <= 0)
                }
                onClick={() => {
                  const ok = addToCart(detailDish, detailNote);
                  if (ok) {
                    showToast(
                      lang === 'fr'
                        ? `${detailDish.name} ajouté.`
                        : `${detailDish.name} added to order.`,
                    );
                    setDetailDish(null);
                  }
                }}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 text-sm font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:bg-white/[0.08] disabled:text-[#94A3B8] disabled:cursor-not-allowed"
              >
                {getAvailableStock(detailDish.id) !== null &&
                (getAvailableStock(detailDish.id) ?? 0) <= 0 ? (
                  <span>{copy.soldOut}</span>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>
                      {copy.addToOrder} · {formatEuro(detailDish.price, false)}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <AiWaiterSheet
        isOpen={aiOpen}
        tableNumber={tableNumber}
        lang={lang}
        onClose={() => setAiOpen(false)}
        onCallWaiter={() => void handleCallWaiter()}
      />

      <CartAndUpsellSheet
        mode={sheetMode}
        tableNumber={tableNumber}
        lang={lang}
        cart={cart}
        specialStock={specialStock}
        quickDrinks={quickDrinks}
        onClose={() => setSheetMode('closed')}
        onUpdateQty={updateCartQty}
        onUpdateServeCourse={updateCartServeCourse}
        onSendToKitchen={handleSendToKitchen}
        onQuickAddDrink={handleQuickAddDrink}
      />

      <BillSplitModal
        isOpen={billSplitOpen}
        tableNumber={tableNumber}
        lang={lang}
        tableOrders={tableOrders}
        cart={cart}
        onClose={() => setBillSplitOpen(false)}
      />

      {toast && (
        <div className="fixed left-1/2 bottom-20 z-40 -translate-x-1/2 flex items-center gap-2 rounded-xl bg-[#131C31] border border-[#D4AF37]/40 px-4 py-2.5 text-xs font-medium text-[#F8FAFC] shadow-xl whitespace-nowrap">
          <Check className="h-4 w-4 text-[#D4AF37]" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
