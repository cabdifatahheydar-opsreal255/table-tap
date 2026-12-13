// src/components/BillSplitModal.tsx
import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Minus,
  Plus,
  Receipt,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatEuro, getCopy } from '../utils/i18n';
import type { AppLang, Order } from '../shared/types';
import type { CartEntry } from './CartAndUpsellSheet';

interface BillSplitModalProps {
  isOpen: boolean;
  tableNumber: number;
  lang: AppLang;
  tableOrders: Order[];
  cart: CartEntry[];
  onClose: () => void;
}

interface BillUnit {
  unitId: string;
  name: string;
  price: number;
  sourceLabel: string;
}

interface DinerProfile {
  id: string;
  name: string;
}

const TIP_PRESETS = [10, 15, 18, 20] as const;
const DEFAULT_TVA_RATE = 10; // Standard French restaurant TVA (10%)

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function BillSplitModal({
  isOpen,
  tableNumber,
  lang,
  tableOrders,
  cart,
  onClose,
}: BillSplitModalProps) {
  const copy = getCopy(lang);
  const [splitMode, setSplitMode] = useState<'even' | 'item'>('even');
  const [evenDiners, setEvenDiners] = useState<number>(2);
  const [tipPercent, setTipPercent] = useState<number>(15);
  const [customTipInput, setCustomTipInput] = useState<string>('');
  const [useCustomTip, setUseCustomTip] = useState<boolean>(false);
  const [taxRate, setTaxRate] = useState<number>(DEFAULT_TVA_RATE);
  const [diners, setDiners] = useState<DinerProfile[]>([
    { id: 'diner_1', name: 'Convive 1' },
    { id: 'diner_2', name: 'Convive 2' },
  ]);
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const { units, usingCartPreview } = useMemo(() => {
    const list: BillUnit[] = [];
    const activePlaced = tableOrders;

    if (activePlaced.length > 0) {
      activePlaced.forEach((order) => {
        order.items.forEach((item, itemIdx) => {
          for (let q = 0; q < item.quantity; q += 1) {
            list.push({
              unitId: `${order.id}_${item.dishId}_${itemIdx}_${q}`,
              name: item.quantity > 1 ? `${item.name} (#${q + 1})` : item.name,
              price: item.price,
              sourceLabel: order.status === 'served' ? 'Served' : 'Ordered',
            });
          }
        });
      });
      return { units: list, usingCartPreview: false };
    }

    cart.forEach((entry, entryIdx) => {
      for (let q = 0; q < entry.quantity; q += 1) {
        list.push({
          unitId: `cart_${entry.dish.id}_${entryIdx}_${q}`,
          name: entry.quantity > 1 ? `${entry.dish.name} (#${q + 1})` : entry.dish.name,
          price: entry.dish.price,
          sourceLabel: 'In cart',
        });
      }
    });
    return { units: list, usingCartPreview: true };
  }, [tableOrders, cart]);

  useEffect(() => {
    const validDinerIds = new Set(diners.map((d) => d.id));
    setAssignments((prev) => {
      const next: Record<string, string[]> = {};
      for (const unit of units) {
        const existing = prev[unit.unitId];
        if (existing) {
          next[unit.unitId] = existing.filter((id) => validDinerIds.has(id));
        }
      }
      return next;
    });
  }, [diners, units]);

  const effectiveTipPercent = useMemo(() => {
    if (!useCustomTip) return tipPercent;
    const parsed = Number(customTipInput);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(100, parsed);
  }, [useCustomTip, tipPercent, customTipInput]);

  const subtotal = useMemo(
    () => roundCurrency(units.reduce((sum, u) => sum + u.price, 0)),
    [units],
  );
  const taxAmount = useMemo(() => roundCurrency(subtotal * (taxRate / 100)), [subtotal, taxRate]);
  const tipAmount = useMemo(
    () => roundCurrency(subtotal * (effectiveTipPercent / 100)),
    [subtotal, effectiveTipPercent],
  );
  const grandTotal = useMemo(
    () => roundCurrency(subtotal + taxAmount + tipAmount),
    [subtotal, taxAmount, tipAmount],
  );
  const evenPerPerson = useMemo(
    () => (evenDiners > 0 ? roundCurrency(grandTotal / evenDiners) : grandTotal),
    [grandTotal, evenDiners],
  );

  const itemSplitBreakdown = useMemo(() => {
    const dinerSubtotals: Record<string, number> = {};
    const dinerItems: Record<string, string[]> = {};
    diners.forEach((d) => {
      dinerSubtotals[d.id] = 0;
      dinerItems[d.id] = [];
    });

    const unassignedUnits: BillUnit[] = [];

    units.forEach((unit) => {
      const assigned = assignments[unit.unitId] ?? [];
      if (assigned.length === 0) {
        unassignedUnits.push(unit);
        return;
      }
      const share = unit.price / assigned.length;
      assigned.forEach((dinerId) => {
        if (dinerId in dinerSubtotals) {
          dinerSubtotals[dinerId] += share;
          dinerItems[dinerId].push(
            assigned.length > 1 ? `${unit.name} (1/${assigned.length})` : unit.name,
          );
        }
      });
    });

    const rows = diners.map((diner) => {
      const dSub = roundCurrency(dinerSubtotals[diner.id] ?? 0);
      const proportion = subtotal > 0 ? (dinerSubtotals[diner.id] ?? 0) / subtotal : 0;
      const dTax = roundCurrency(taxAmount * proportion);
      const dTip = roundCurrency(tipAmount * proportion);
      const dTotal = roundCurrency(dSub + dTax + dTip);
      return {
        diner,
        subtotal: dSub,
        tax: dTax,
        tip: dTip,
        total: dTotal,
        items: dinerItems[diner.id] ?? [],
      };
    });

    return {
      rows,
      unassignedUnits,
    };
  }, [diners, units, assignments, subtotal, taxAmount, tipAmount]);

  if (!isOpen) return null;

  function toggleUnitForDiner(unitId: string, dinerId: string) {
    setAssignments((prev) => {
      const current = prev[unitId] ?? [];
      const exists = current.includes(dinerId);
      return {
        ...prev,
        [unitId]: exists ? current.filter((id) => id !== dinerId) : [...current, dinerId],
      };
    });
  }

  function assignRemainingEvenly() {
    const allIds = diners.map((d) => d.id);
    setAssignments((prev) => {
      const next = { ...prev };
      units.forEach((unit) => {
        if (!next[unit.unitId] || next[unit.unitId].length === 0) {
          next[unit.unitId] = allIds;
        }
      });
      return next;
    });
  }

  function addDiner() {
    if (diners.length >= 10) return;
    const nextIdx = diners.length + 1;
    const prefix = lang === 'fr' ? 'Convive' : 'Diner';
    setDiners((prev) => [
      ...prev,
      { id: `diner_${Date.now()}_${nextIdx}`, name: `${prefix} ${nextIdx}` },
    ]);
  }

  function removeDiner(id: string) {
    if (diners.length <= 2) return;
    setDiners((prev) => prev.filter((d) => d.id !== id));
  }

  function renameDiner(id: string, name: string) {
    setDiners((prev) =>
      prev.map((d) => (d.id === id ? { ...d, name: name.slice(0, 24) } : d)),
    );
  }

  function buildShareableSummary(): string {
    const lines: string[] = [
      `TableTap — Table ${tableNumber} (${copy.billTitle})${usingCartPreview ? ` — ${copy.billCartEstimate}` : ''}`,
      `${copy.subtotal}: ${formatEuro(subtotal)} | ${copy.tva} (${taxRate}%): ${formatEuro(taxAmount)} | ${copy.tip} (${effectiveTipPercent}%): ${formatEuro(tipAmount)}`,
      `${copy.grandTotal}: ${formatEuro(grandTotal)}`,
      '',
    ];

    if (splitMode === 'even') {
      lines.push(`${copy.splitEvenly} (${evenDiners}):`);
      lines.push(`${copy.eachPersonPays}: ${formatEuro(evenPerPerson)}`);
    } else {
      lines.push(`${copy.splitByItem}:`);
      itemSplitBreakdown.rows.forEach((row) => {
        const label = row.diner.name.trim() || 'Diner';
        const itemSummary = row.items.length > 0 ? ` — ${row.items.join(', ')}` : '';
        lines.push(
          `${label}: ${formatEuro(row.total)} (${copy.subtotal} ${formatEuro(row.subtotal)}, ${copy.tva} ${formatEuro(row.tax)}, ${copy.tip} ${formatEuro(row.tip)})${itemSummary}`,
        );
      });
      if (itemSplitBreakdown.unassignedUnits.length > 0) {
        const unassignedTotal = itemSplitBreakdown.unassignedUnits.reduce((s, u) => s + u.price, 0);
        lines.push(
          `${itemSplitBreakdown.unassignedUnits.length} ${copy.unassigned}: ${formatEuro(unassignedTotal)}`,
        );
      }
    }

    return lines.join('\n');
  }

  async function handleCopySummary() {
    setCopyError(null);
    const summaryText = buildShareableSummary();
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2600);
    } catch {
      setCopyError('Clipboard access unavailable in this browser.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={copy.billTitle}
    >
      <div className="flex max-h-[90vh] w-full sm:max-w-2xl flex-col rounded-t-3xl sm:rounded-2xl bg-[#0F172A] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#D4AF37]">
              <Receipt className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-semibold text-[#F8FAFC] leading-tight">
                {copy.billTitle}
              </h2>
              <p className="text-xs text-[#94A3B8] truncate">
                Table {tableNumber} ·{' '}
                {usingCartPreview
                  ? copy.billCartEstimate
                  : `${units.length} ${
                      units.length === 1 ? copy.billItemOrdered : copy.billItemsOrdered
                    }`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bill split calculator"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {units.length === 0 ? (
            <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-10 text-center space-y-2">
              <Receipt className="h-6 w-6 text-[#64748B] mx-auto" />
              <p className="text-sm font-medium text-[#E2E8F0]">{copy.billNoDishesTitle}</p>
              <p className="text-xs text-[#94A3B8]">{copy.billNoDishesSub}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B1120] p-1 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setSplitMode('even')}
                  className={`flex h-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    splitMode === 'even'
                      ? 'bg-[#D4AF37] text-[#0B1120]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span>{copy.splitEvenly}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSplitMode('item')}
                  className={`flex h-11 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    splitMode === 'item'
                      ? 'bg-[#D4AF37] text-[#0B1120]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  <Receipt className="h-4 w-4" />
                  <span>{copy.splitByItem}</span>
                </button>
              </div>

              <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[#F8FAFC]">{copy.tipPercent}</span>
                  <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                    <label htmlFor="bill-tax-rate">{copy.tvaLabel}</label>
                    <input
                      id="bill-tax-rate"
                      type="number"
                      min={0}
                      max={25}
                      step={0.5}
                      value={taxRate}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTaxRate(Number.isFinite(val) ? Math.max(0, Math.min(25, val)) : 0);
                      }}
                      className="h-9 w-20 rounded-lg bg-[#0B1120] border border-white/10 px-2.5 text-right font-mono-tabular text-xs text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {TIP_PRESETS.map((preset) => {
                    const active = !useCustomTip && tipPercent === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setUseCustomTip(false);
                          setTipPercent(preset);
                        }}
                        className={`h-11 rounded-xl font-mono-tabular text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#D4AF37] text-[#0B1120]'
                            : 'bg-[#0B1120] text-[#CBD5E1] border border-white/10 hover:border-white/25'
                        }`}
                      >
                        {preset}%
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomTip(true);
                      if (!customTipInput) setCustomTipInput(String(tipPercent));
                    }}
                    className={`h-11 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      useCustomTip
                        ? 'bg-[#D4AF37] text-[#0B1120]'
                        : 'bg-[#0B1120] text-[#CBD5E1] border border-white/10 hover:border-white/25'
                    }`}
                  >
                    {copy.custom}
                  </button>
                </div>

                {useCustomTip && (
                  <div className="flex items-center gap-3">
                    <label htmlFor="custom-tip-input" className="text-xs text-[#94A3B8]">
                      {copy.customTipLabel}
                    </label>
                    <input
                      id="custom-tip-input"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={customTipInput}
                      onChange={(e) => setCustomTipInput(e.target.value)}
                      placeholder="15"
                      className="h-10 w-24 rounded-xl bg-[#0B1120] border border-white/10 px-3 font-mono-tabular text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-4 gap-3 pt-3 border-t border-white/[0.06] text-xs">
                  <div>
                    <p className="text-[#94A3B8]">{copy.subtotal}</p>
                    <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[#F8FAFC]">
                      {formatEuro(subtotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#94A3B8]">
                      {copy.tva} ({taxRate}%)
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[#F8FAFC]">
                      {formatEuro(taxAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#94A3B8]">
                      {copy.tip} ({effectiveTipPercent}%)
                    </p>
                    <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                      {formatEuro(tipAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#94A3B8]">{copy.grandTotal}</p>
                    <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[#F8FAFC]">
                      {formatEuro(grandTotal)}
                    </p>
                  </div>
                </div>
              </div>

              {splitMode === 'even' ? (
                <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-5 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#F8FAFC]">{copy.numberOfDiners}</p>
                      <p className="text-xs text-[#94A3B8]">{copy.dividesEqually}</p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setEvenDiners((n) => Math.max(1, n - 1))}
                        aria-label="Decrease number of diners"
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1120] border border-white/10 text-[#F8FAFC] hover:border-[#D4AF37]/50"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-8 text-center font-mono-tabular text-lg font-semibold text-[#F8FAFC]">
                        {evenDiners}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEvenDiners((n) => Math.min(12, n + 1))}
                        aria-label="Increase number of diners"
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#D4AF37] text-[#0B1120] hover:bg-[#E5C158]"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between pt-4 border-t border-white/[0.08]">
                    <div>
                      <p className="text-xs text-[#94A3B8]">{copy.eachPersonPays}</p>
                      <p className="text-xs text-[#64748B] mt-0.5 font-mono-tabular">
                        {formatEuro(roundCurrency(taxAmount / evenDiners))} {copy.tva} +{' '}
                        {formatEuro(roundCurrency(tipAmount / evenDiners))} {copy.tip}
                      </p>
                    </div>
                    <p className="font-mono-tabular text-3xl font-semibold text-[#D4AF37]">
                      {formatEuro(evenPerPerson)}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#F8FAFC]">
                        {copy.dinersAtTable} ({diners.length})
                      </p>
                      <button
                        type="button"
                        disabled={diners.length >= 10}
                        onClick={addDiner}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#131C31] border border-white/10 px-3 text-xs font-medium text-[#D4AF37] hover:border-[#D4AF37]/50 disabled:opacity-40 whitespace-nowrap"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>{copy.addDiner}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {diners.map((diner) => (
                        <div
                          key={diner.id}
                          className="flex items-center gap-1.5 rounded-xl bg-[#131C31] border border-white/10 px-2.5 py-1.5"
                        >
                          <input
                            type="text"
                            value={diner.name}
                            onChange={(e) => renameDiner(diner.id, e.target.value)}
                            aria-label={`Name for ${diner.name}`}
                            className="w-full min-w-0 bg-transparent text-xs font-medium text-[#F8FAFC] focus:outline-none"
                          />
                          {diners.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeDiner(diner.id)}
                              aria-label={`Remove ${diner.name}`}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#94A3B8] hover:text-red-300"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#F8FAFC]">{copy.tapToAssign}</p>
                      {itemSplitBreakdown.unassignedUnits.length > 0 && (
                        <button
                          type="button"
                          onClick={assignRemainingEvenly}
                          className="text-xs font-medium text-[#D4AF37] hover:underline whitespace-nowrap"
                        >
                          {copy.splitRemainingEvenly}
                        </button>
                      )}
                    </div>

                    <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#131C31] border border-white/[0.08]">
                      {units.map((unit) => {
                        const assignedIds = assignments[unit.unitId] ?? [];
                        return (
                          <div key={unit.unitId} className="p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-3 text-sm">
                              <span className="font-medium text-[#F8FAFC] truncate">
                                {unit.name}
                              </span>
                              <span className="font-mono-tabular text-xs font-semibold text-[#D4AF37] shrink-0">
                                {formatEuro(unit.price)}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {diners.map((diner) => {
                                const selected = assignedIds.includes(diner.id);
                                return (
                                  <button
                                    key={diner.id}
                                    type="button"
                                    onClick={() => toggleUnitForDiner(unit.unitId, diner.id)}
                                    className={`h-9 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                                      selected
                                        ? 'bg-[#D4AF37] text-[#0B1120] font-semibold'
                                        : 'bg-[#0B1120] text-[#94A3B8] border border-white/10 hover:text-[#F8FAFC]'
                                    }`}
                                  >
                                    {diner.name || 'Diner'}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#F8FAFC]">{copy.perDinerTotals}</span>
                      {itemSplitBreakdown.unassignedUnits.length > 0 ? (
                        <span className="text-amber-300 font-mono-tabular">
                          {itemSplitBreakdown.unassignedUnits.length} {copy.unassigned}
                        </span>
                      ) : (
                        <span className="text-emerald-400">{copy.allAssigned}</span>
                      )}
                    </div>

                    <div className="divide-y divide-white/[0.06] rounded-2xl bg-[#131C31] border border-white/[0.08]">
                      {itemSplitBreakdown.rows.map((row) => (
                        <div
                          key={row.diner.id}
                          className="flex items-center justify-between gap-4 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                              {row.diner.name || 'Diner'}
                            </p>
                            <p className="text-xs text-[#94A3B8] font-mono-tabular">
                              {copy.subtotal} {formatEuro(row.subtotal)} · {copy.tva}{' '}
                              {formatEuro(row.tax)} · {copy.tip} {formatEuro(row.tip)}
                            </p>
                          </div>
                          <p className="font-mono-tabular text-base font-semibold text-[#D4AF37] shrink-0">
                            {formatEuro(row.total)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="border-t border-white/[0.08] bg-[#0B1120] p-4 space-y-2">
          {copyError && <p className="text-xs text-red-300 text-center">{copyError}</p>}
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={units.length === 0}
              onClick={() => void handleCopySummary()}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 text-sm font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              {copiedSummary ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>{copy.summaryCopied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>{copy.copySummary}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-12 items-center justify-center rounded-xl bg-[#131C31] border border-white/10 px-5 text-sm font-medium text-[#F8FAFC] hover:bg-[#1A2540] transition-colors whitespace-nowrap"
            >
              {copy.done}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
