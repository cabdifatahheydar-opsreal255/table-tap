// src/components/ThermalTicketModal.tsx
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Printer, RotateCcw, X } from 'lucide-react';
import type { Order, OrderItem } from '../shared/types';

interface ThermalTicketModalProps {
  order: Order | null;
  printCount: number;
  stationName?: string;
  staffName: string;
  onClose: () => void;
  onSimulateReprint: (order: Order) => void;
}

function formatReceiptTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getTicketTargetMinutes(order: Order): number {
  if (typeof order.targetPrepMinutes === 'number' && order.targetPrepMinutes >= 1) {
    return Math.round(order.targetPrepMinutes);
  }
  const itemPreps = order.items
    .map((item) => item.prepMinutes)
    .filter((m): m is number => typeof m === 'number' && m >= 1);
  return itemPreps.length > 0 ? Math.max(...itemPreps) : 12;
}

function groupTicketItems(items: OrderItem[]) {
  const hasCourseTags = items.some((i) => i.serveCourse);
  if (!hasCourseTags) {
    return [{ key: 'all', heading: 'FIRE ITEMS', items }];
  }
  return [
    {
      key: 'starter',
      heading: 'COURSE 1 — STARTERS TOGETHER',
      items: items.filter((i) => i.serveCourse === 'starter'),
    },
    {
      key: 'main',
      heading: 'COURSE 2 — MAINS TOGETHER',
      items: items.filter((i) => i.serveCourse === 'main'),
    },
    {
      key: 'anytime',
      heading: 'WITH TABLE — ANYTIME',
      items: items.filter((i) => !i.serveCourse),
    },
  ].filter((g) => g.items.length > 0);
}

function buildPlainTextChit(
  order: Order,
  printCount: number,
  staffName: string,
  printedAtIso: string,
): string {
  const sep = '------------------------------------------';
  const eq = '==========================================';
  const targetMins = getTicketTargetMinutes(order);
  const groups = groupTicketItems(order.items);
  const lines: string[] = [
    eq,
    '         TABLETAP · CUISINE BOH           ',
    '          80MM KITCHEN CHIT               ',
    eq,
  ];

  if (printCount > 1) {
    lines.push(`          ** REPRINT #${printCount} **`);
  }
  if (order.isRush) {
    lines.push('      *** RUSH PRIORITY ORDER ***         ');
  }

  lines.push(`TABLE:   ${String(order.tableNumber).padStart(2, '0')}          TICKET: #${order.id.slice(-4).toUpperCase()}`);
  if (order.transferredFrom) {
    lines.push(`MOVE:    TRANSFERRED FROM TABLE ${order.transferredFrom}`);
  }
  lines.push(`FIRED:   ${formatReceiptTime(order.createdAt)}`);
  lines.push(`PRINTED: ${formatReceiptTime(printedAtIso)}`);
  lines.push(`STATION: HOT LINE / PASS (${staffName})`);
  lines.push(`TARGET:  ${targetMins} MIN PREP`);
  lines.push(sep);

  for (const group of groups) {
    lines.push(`[ ${group.heading} ]`);
    for (const item of group.items) {
      const prepStr = typeof item.prepMinutes === 'number' ? ` (${item.prepMinutes}m)` : '';
      lines.push(`${item.quantity}x ${item.name}${prepStr}`);
      if (item.allergens.length > 0) {
        lines.push(`   ! ALLERGENS: ${item.allergens.join(', ').toUpperCase()}`);
      }
      if (item.notes) {
        lines.push(`   * NOTE: ${item.notes}`);
      }
    }
    lines.push(sep);
  }

  lines.push(`ITEMS: ${order.items.reduce((sum, i) => sum + i.quantity, 0)}   STATUS: ${order.status.toUpperCase()}`);
  lines.push('           --- END OF TICKET ---          ');
  lines.push(eq);

  return lines.join('\n');
}

export function ThermalTicketModal({
  order,
  printCount,
  stationName = 'HOT LINE / PASS',
  staffName,
  onClose,
  onSimulateReprint,
}: ThermalTicketModalProps) {
  const [feeding, setFeeding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [printedAtIso, setPrintedAtIso] = useState<string>(() => new Date().toISOString());

  useEffect(() => {
    if (!order) return;
    setPrintedAtIso(new Date().toISOString());
    setCopied(false);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setFeeding(false);
      return;
    }

    setFeeding(true);
    const timer = window.setTimeout(() => setFeeding(false), 480);
    return () => window.clearTimeout(timer);
  }, [order, printCount]);

  useEffect(() => {
    if (!order) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  const groups = useMemo(() => (order ? groupTicketItems(order.items) : []), [order]);

  if (!order) return null;

  const targetMins = getTicketTargetMinutes(order);
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);

  async function handleCopyPlainText() {
    if (!order) return;
    try {
      const text = buildPlainTextChit(order, printCount, staffName, printedAtIso);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  function handleBrowserPrint() {
    window.print();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Thermal kitchen ticket for Table ${order.tableNumber}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-2xl bg-[#0F172A] border border-white/12 shadow-2xl overflow-hidden print:max-h-none print:max-w-none print:rounded-none print:border-0 print:bg-white print:shadow-none">
        {/* Modal Header (Hidden on Print) */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#D4AF37]">
              <Printer className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-[#F8FAFC] leading-tight">
                BOH Thermal Ticket
              </h2>
              <p className="text-xs text-[#94A3B8] font-mono-tabular">
                80mm Epson Chit · {feeding ? 'Feeding paper...' : 'Ready to tear'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close thermal ticket preview"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printer Slot & Simulated 80mm Thermal Paper */}
        <div className="flex-1 overflow-y-auto px-5 py-5 bg-[#0B1120] print:overflow-visible print:bg-white print:p-0">
          {/* Dark Printer Feed Slot Lip */}
          <div className="mx-auto max-w-[336px] print:hidden">
            <div className="h-3 rounded-t-lg bg-[#1E293B] border-x border-t border-white/10 flex items-center justify-center">
              <div className="h-1 w-4/5 rounded-full bg-black/80" />
            </div>
          </div>

          {/* 80mm Thermal Paper Sheet */}
          <div
            className={`mx-auto max-w-[324px] bg-[#FAF7F0] text-[#111827] font-mono-tabular shadow-xl transition-all duration-500 ease-out origin-top print:mx-0 print:max-w-[80mm] print:shadow-none print:bg-white ${
              feeding ? '-translate-y-4 opacity-40 scale-y-95' : 'translate-y-0 opacity-100 scale-y-100'
            }`}
          >
            <div className="px-5 pt-5 pb-6 space-y-3 text-xs leading-relaxed">
              {/* Bistro Header */}
              <div className="text-center space-y-0.5 pb-2 border-b-2 border-dashed border-neutral-800">
                <p className="text-sm font-extrabold tracking-widest uppercase">
                  TABLETAP · CUISINE
                </p>
                <p className="text-[11px] font-semibold tracking-wider text-neutral-700">
                  {stationName}
                </p>
                {printCount > 1 && (
                  <p className="pt-1 text-xs font-extrabold tracking-widest text-neutral-950">
                    ** REPRINT #{printCount} **
                  </p>
                )}
              </div>

              {/* Rush Banner */}
              {order.isRush && (
                <div className="bg-neutral-950 text-[#FAF7F0] text-center py-1.5 px-2 text-xs font-extrabold tracking-widest uppercase">
                  *** RUSH PRIORITY ***
                </div>
              )}

              {/* Table & Ticket Metadata */}
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-dashed border-neutral-500">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-neutral-600">Table</p>
                  <p className="text-2xl font-black tracking-tight leading-none">
                    TABLE {order.tableNumber}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-600">Ticket</p>
                  <p className="text-sm font-bold">#{order.id.slice(-4).toUpperCase()}</p>
                </div>
              </div>

              {order.transferredFrom && (
                <div className="border border-neutral-900 px-2.5 py-1 text-center text-[11px] font-bold uppercase tracking-wide">
                  Moved from Table {order.transferredFrom}
                </div>
              )}

              <div className="space-y-0.5 text-[11px] text-neutral-700 pb-2 border-b border-dashed border-neutral-500">
                <div className="flex justify-between gap-2">
                  <span>FIRED:</span>
                  <span className="font-semibold text-neutral-900">
                    {formatReceiptTime(order.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>PRINTED:</span>
                  <span className="font-semibold text-neutral-900">
                    {formatReceiptTime(printedAtIso)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>TARGET PREP:</span>
                  <span className="font-bold text-neutral-950">{targetMins} MIN</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>DISPATCHED BY:</span>
                  <span className="font-semibold text-neutral-900 truncate max-w-[160px]">
                    {staffName}
                  </span>
                </div>
              </div>

              {/* Course-Grouped Ticket Line Items */}
              <div className="space-y-3.5 py-1">
                {groups.map((group) => (
                  <div key={group.key} className="space-y-2">
                    <p className="text-[11px] font-extrabold tracking-wider uppercase border-b border-neutral-900 pb-0.5">
                      {group.heading}
                    </p>
                    <ul className="space-y-2.5">
                      {group.items.map((item, idx) => (
                        <li key={`${group.key}_${item.dishId}_${idx}`} className="space-y-0.5">
                          <div className="flex items-start justify-between gap-2 text-[13px] font-bold text-neutral-950">
                            <span>
                              {item.quantity}x {item.name}
                            </span>
                            {typeof item.prepMinutes === 'number' && (
                              <span className="shrink-0 text-[11px] font-semibold text-neutral-700">
                                {item.prepMinutes}m
                              </span>
                            )}
                          </div>
                          {item.allergens.length > 0 && (
                            <p className="pl-3 text-[11px] font-bold uppercase text-neutral-900">
                              ! ALLERGENS: {item.allergens.join(', ')}
                            </p>
                          )}
                          {item.notes && (
                            <p className="pl-3 text-[11px] font-bold text-neutral-900">
                              * NOTE: {item.notes}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {/* Footer */}
              <div className="pt-2.5 border-t-2 border-dashed border-neutral-800 space-y-1 text-center">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase">
                  <span>TOTAL ITEMS: {totalQty}</span>
                  <span>STATUS: {order.status}</span>
                </div>
                <p className="pt-1.5 text-[11px] font-semibold tracking-widest uppercase text-neutral-600">
                  --- END OF KITCHEN CHIT ---
                </p>
              </div>
            </div>

            {/* Perforated Tear Edge */}
            <div
              className="h-2.5 w-full bg-[repeating-linear-gradient(-45deg,#FAF7F0_0px,#FAF7F0_5px,#0B1120_5px,#0B1120_10px)] print:hidden"
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Action Footer (Hidden on Print) */}
        <div className="border-t border-white/[0.08] bg-[#0B1120] p-4 flex flex-wrap items-center gap-2.5 print:hidden">
          <button
            type="button"
            onClick={() => onSimulateReprint(order)}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#131C31] border border-white/12 px-3.5 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Re-Feed</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyPlainText()}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#131C31] border border-white/12 px-3.5 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Text</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleBrowserPrint}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] transition-colors whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>Print Chit</span>
          </button>
        </div>
      </div>
    </div>
  );
}
