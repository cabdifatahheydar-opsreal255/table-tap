// src/components/TableTransferModal.tsx
import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Loader2, X } from 'lucide-react';
import type { AssistanceAlert, Order, TableInfo } from '../shared/types';

interface TableTransferModalProps {
  isOpen: boolean;
  initialSourceTable: number | null;
  tables: TableInfo[];
  orders: Order[];
  alerts: AssistanceAlert[];
  onClose: () => void;
  onConfirmTransfer: (
    fromTableNumber: number,
    toTableNumber: number,
  ) => Promise<
    | { ok: true; movedOrdersCount: number; movedAlertsCount: number }
    | { ok: false; error: string }
  >;
}

export function TableTransferModal({
  isOpen,
  initialSourceTable,
  tables,
  orders,
  alerts,
  onClose,
  onConfirmTransfer,
}: TableTransferModalProps) {
  const activeTables = useMemo(
    () => tables.filter((t) => t.isOpen && t.status !== 'idle'),
    [tables],
  );
  const idleDestinations = useMemo(
    () => tables.filter((t) => t.isOpen && t.status === 'idle'),
    [tables],
  );

  const [sourceTable, setSourceTable] = useState<number | null>(initialSourceTable);
  const [destTable, setDestTable] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    const preferredSource =
      initialSourceTable && activeTables.some((t) => t.number === initialSourceTable)
        ? initialSourceTable
        : (activeTables[0]?.number ?? null);
    setSourceTable(preferredSource);
    const firstDest = idleDestinations.find((t) => t.number !== preferredSource)?.number ?? null;
    setDestTable(firstDest);
  }, [isOpen, initialSourceTable, activeTables, idleDestinations]);

  if (!isOpen) return null;

  const sourceOrders = orders.filter(
    (o) => o.tableNumber === sourceTable && o.status !== 'served',
  );
  const sourceAlerts = alerts.filter(
    (a) => a.tableNumber === sourceTable && a.dismissedAt === null,
  );

  async function handleConfirm() {
    if (submitting || sourceTable === null || destTable === null) return;
    setError(null);
    setSubmitting(true);
    const res = await onConfirmTransfer(sourceTable, destTable);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Transfer Active Table"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0F172A] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#D4AF37]">
              <ArrowRightLeft className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#F8FAFC] leading-tight">
                Transfer Table
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Move all active orders and alerts to an idle table
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close table transfer modal"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {activeTables.length === 0 ? (
            <div className="rounded-xl bg-[#162036] border border-white/[0.08] p-6 text-center text-sm text-[#94A3B8]">
              There are currently no active tables with open orders or alerts to transfer.
            </div>
          ) : (
            <>
              {/* Source Table Selector */}
              <div className="space-y-2">
                <label
                  htmlFor="transfer-source-select"
                  className="block text-xs font-semibold text-[#CBD5E1]"
                >
                  From Active Table
                </label>
                <select
                  id="transfer-source-select"
                  value={sourceTable ?? ''}
                  onChange={(e) => setSourceTable(Number(e.target.value))}
                  className="h-11 w-full rounded-xl bg-[#162036] border border-white/10 px-3.5 text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
                >
                  {activeTables.map((t) => (
                    <option key={t.id} value={t.number}>
                      Table {t.number} ({t.seats} seats · {t.status})
                    </option>
                  ))}
                </select>
                {sourceTable !== null && (
                  <p className="text-xs text-[#94A3B8] font-mono-tabular">
                    Will move {sourceOrders.length}{' '}
                    {sourceOrders.length === 1 ? 'active order' : 'active orders'}
                    {sourceAlerts.length > 0
                      ? ` and ${sourceAlerts.length} assistance ${
                          sourceAlerts.length === 1 ? 'alert' : 'alerts'
                        }`
                      : ''}
                    .
                  </p>
                )}
              </div>

              {/* Destination Idle Table Grid */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#CBD5E1]">
                  To Open Idle Table
                </p>
                {idleDestinations.length === 0 ? (
                  <div className="rounded-xl bg-amber-950/40 border border-amber-500/30 p-4 text-xs text-amber-200">
                    No open idle tables are available. Close a finished table or add a new table in
                    Table QR Manager first.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-52 overflow-y-auto pr-1">
                    {idleDestinations.map((table) => {
                      const selected = destTable === table.number;
                      return (
                        <button
                          key={table.id}
                          type="button"
                          onClick={() => setDestTable(table.number)}
                          className={`rounded-xl border p-3 text-left transition-colors ${
                            selected
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                              : 'border-white/10 bg-[#162036] hover:border-white/25'
                          }`}
                        >
                          <p className="font-mono-tabular text-sm font-semibold text-[#F8FAFC]">
                            Table {table.number}
                          </p>
                          <p className="text-[11px] text-emerald-400 mt-0.5 font-mono-tabular">
                            {table.seats} seats · Idle
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl bg-red-950/60 border border-red-500/35 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}
        </div>

        <div className="border-t border-white/[0.08] bg-[#0B1120] px-5 py-4 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-[#162036] border border-white/10 px-4 text-xs font-semibold text-[#F8FAFC] hover:bg-[#1E2B47] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || sourceTable === null || destTable === null}
            onClick={() => void handleConfirm()}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#D4AF37] px-5 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Transferring...</span>
              </>
            ) : (
              <>
                <ArrowRightLeft className="h-4 w-4" />
                <span>
                  {sourceTable && destTable
                    ? `Transfer Table ${sourceTable} → Table ${destTable}`
                    : 'Confirm Transfer'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
