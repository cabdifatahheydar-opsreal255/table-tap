// src/components/StaffDashboard.tsx
import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Ban,
  BellRing,
  Check,
  ChefHat,
  Copy,
  ExternalLink,
  LayoutGrid,
  LogOut,
  Minus,
  Plus,
  QrCode,
  Sparkles,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import { QrCodeCard } from './QrCodeCard';
import { TableTransferModal } from './TableTransferModal';
import { formatEuro } from '../utils/i18n';
import type {
  AssistanceAlert,
  Dish,
  Order,
  OrderStatus,
  StaffSessionInfo,
  TableInfo,
  TableStatus,
} from '../shared/types';

interface StaffDashboardProps {
  session: StaffSessionInfo;
  staffToken: string;
  tables: TableInfo[];
  orders: Order[];
  alerts: AssistanceAlert[];
  menu: Dish[];
  specialStock: Record<string, number>;
  isConnected: boolean;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    staffToken: string,
    isRush?: boolean,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onSetOrderRush: (
    orderId: string,
    isRush: boolean,
    staffToken: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onTransferTable: (
    fromTableNumber: number,
    toTableNumber: number,
    staffToken: string,
  ) => Promise<
    | { ok: true; movedOrdersCount: number; movedAlertsCount: number }
    | { ok: false; error: string }
  >;
  onDismissAlert: (
    alertId: string,
    staffToken: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onToggleTableOpen: (
    tableNumber: number,
    isOpen: boolean,
    staffToken: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCreateTable: (
    seats: number,
    staffToken: string,
  ) => Promise<{ ok: true; table: TableInfo } | { ok: false; error: string }>;
  onUpdateSpecialStock: (
    dishId: string,
    remaining: number,
    staffToken: string,
  ) => Promise<{ ok: true; remaining: number } | { ok: false; error: string }>;
}

const STATUS_META: Record<
  TableStatus,
  { label: string; border: string; bg: string; text: string; bar: string }
> = {
  idle: {
    label: 'Idle',
    border: 'border-emerald-500/35',
    bg: 'bg-emerald-950/25',
    text: 'text-emerald-400',
    bar: 'bg-emerald-500',
  },
  ordering: {
    label: 'Ordering',
    border: 'border-amber-500/45',
    bg: 'bg-amber-950/25',
    text: 'text-amber-300',
    bar: 'bg-amber-500',
  },
  assistance: {
    label: 'Needs Assistance',
    border: 'border-red-500/70',
    bg: 'bg-red-950/40',
    text: 'text-red-300',
    bar: 'bg-red-500',
  },
  ready: {
    label: 'Food Ready',
    border: 'border-blue-500/55',
    bg: 'bg-blue-950/35',
    text: 'text-blue-300',
    bar: 'bg-blue-500',
  },
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function StaffDashboard({
  session,
  staffToken,
  tables,
  orders,
  alerts,
  menu,
  specialStock,
  isConnected,
  onNavigate,
  onLogout,
  onUpdateOrderStatus,
  onSetOrderRush,
  onTransferTable,
  onDismissAlert,
  onToggleTableOpen,
  onCreateTable,
  onUpdateSpecialStock,
}: StaffDashboardProps) {
  const [activeTab, setActiveTab] = useState<'floor' | 'specials' | 'tables'>('floor');
  const [selectedTableFilter, setSelectedTableFilter] = useState<number | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState<boolean>(false);
  const [transferSourceTable, setTransferSourceTable] = useState<number | null>(null);
  const [newTableSeats, setNewTableSeats] = useState<number>(4);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedTable, setCopiedTable] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const dailySpecials = useMemo(() => menu.filter((d) => d.isDailySpecial), [menu]);

  const activeOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (o.status === 'served') return false;
        if (selectedTableFilter !== null && o.tableNumber !== selectedTableFilter) return false;
        return true;
      }),
    [orders, selectedTableFilter],
  );

  const counts = useMemo(() => {
    return {
      idle: tables.filter((t) => t.isOpen && t.status === 'idle').length,
      ordering: tables.filter((t) => t.isOpen && t.status === 'ordering').length,
      assistance: tables.filter((t) => t.isOpen && t.status === 'assistance').length,
      ready: tables.filter((t) => t.isOpen && t.status === 'ready').length,
    };
  }, [tables]);

  function notify(msg: string) {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((cur) => (cur === msg ? null : cur));
    }, 3000);
  }

  async function handleOrderAction(orderId: string, nextStatus: OrderStatus, isRush?: boolean) {
    setBusyId(orderId);
    const res = await onUpdateOrderStatus(orderId, nextStatus, staffToken, isRush);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error);
    } else if (nextStatus === 'accepted') {
      notify(
        isRush
          ? 'Rush order accepted and chimed on Kitchen Display.'
          : 'Order accepted and dispatched to Kitchen Display.',
      );
    } else if (nextStatus === 'served') {
      notify('Order marked as served.');
    }
  }

  async function handleToggleRush(order: Order) {
    setBusyId(order.id);
    const nextRush = !order.isRush;
    const res = await onSetOrderRush(order.id, nextRush, staffToken);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error);
    } else {
      notify(
        nextRush
          ? `Table ${order.tableNumber} ticket elevated to Rush on KDS.`
          : `Rush flag cleared on Table ${order.tableNumber}.`,
      );
    }
  }

  async function handleConfirmTransfer(fromTable: number, toTable: number) {
    const res = await onTransferTable(fromTable, toTable, staffToken);
    if (res.ok) {
      setSelectedTableFilter((cur) => (cur === fromTable ? toTable : cur));
      notify(
        `Transferred Table ${fromTable} to Table ${toTable} (${res.movedOrdersCount} ${
          res.movedOrdersCount === 1 ? 'order' : 'orders'
        } moved).`,
      );
    }
    return res;
  }

  const selectedTableObj = useMemo(
    () => (selectedTableFilter !== null ? tables.find((t) => t.number === selectedTableFilter) ?? null : null),
    [tables, selectedTableFilter],
  );
  const hasAnyActiveTable = useMemo(
    () => tables.some((t) => t.isOpen && t.status !== 'idle'),
    [tables],
  );

  async function handleDismissAlert(alertId: string, tableNum: number) {
    setBusyId(alertId);
    const res = await onDismissAlert(alertId, staffToken);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error);
    } else {
      notify(`Dismissed assistance call for Table ${tableNum}.`);
    }
  }

  async function handleToggleTable(table: TableInfo) {
    setBusyId(table.id);
    const res = await onToggleTableOpen(table.number, !table.isOpen, staffToken);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error);
    } else {
      notify(table.isOpen ? `Table ${table.number} closed and reset.` : `Table ${table.number} opened.`);
    }
  }

  async function handleAddTable() {
    setBusyId('create_table');
    const res = await onCreateTable(newTableSeats, staffToken);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error);
    } else {
      notify(`Table ${res.table.number} added with unique QR code.`);
    }
  }

  async function handleSetSpecialStock(dish: Dish, nextCount: number) {
    const clamped = Math.max(0, Math.min(50, Math.floor(nextCount)));
    setBusyId(`stock_${dish.id}`);
    const res = await onUpdateSpecialStock(dish.id, clamped, staffToken);
    setBusyId(null);
    if (!res.ok) {
      notify(res.error);
    } else if (res.remaining === 0) {
      notify(`${dish.name} marked Sold Out (86) across all tables.`);
    } else {
      notify(`${dish.name} updated to ${res.remaining} left live.`);
    }
  }

  function getTableUrl(tableNum: number): string {
    return `${window.location.origin}/table/${tableNum}`;
  }

  async function handleCopyQrLink(tableNum: number) {
    try {
      await navigator.clipboard.writeText(getTableUrl(tableNum));
      setCopiedTable(tableNum);
      window.setTimeout(() => setCopiedTable(null), 2000);
    } catch {
      notify('Could not copy link to clipboard.');
    }
  }

  return (
    <div className="min-h-screen bg-[#0F172A] text-[#F8FAFC]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-white/[0.08] bg-[#0B1120]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-8 px-6">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-display text-2xl font-semibold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            TableTap
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#94A3B8]">
            <button
              type="button"
              onClick={() => setActiveTab('floor')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'floor' ? 'text-[#F8FAFC]' : 'hover:text-[#F8FAFC]'
              }`}
            >
              Floor &amp; Orders
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('specials')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'specials' ? 'text-[#F8FAFC]' : 'hover:text-[#F8FAFC]'
              }`}
            >
              Daily Specials
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tables')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tables' ? 'text-[#F8FAFC]' : 'hover:text-[#F8FAFC]'
              }`}
            >
              Tables &amp; QR
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/kitchen')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              Kitchen Display
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              QR Hub
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#162036] border border-white/10 px-4 text-xs font-semibold text-[#F8FAFC] hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        {/* Workspace Context Row & Mobile Tab Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#F8FAFC]">
              Staff Dashboard
            </h1>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Signed in as {session.staffName} ({session.role}) ·{' '}
              <span className={isConnected ? 'text-emerald-400' : 'text-amber-400'}>
                {isConnected ? 'Live sync active' : 'Reconnecting...'}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto">
            <div className="inline-flex rounded-xl bg-[#0B1120] p-1 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setActiveTab('floor')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'floor'
                    ? 'bg-[#1E293B] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Floor &amp; Feed</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('specials')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'specials'
                    ? 'bg-[#1E293B] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>Daily Specials</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tables')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'tables'
                    ? 'bg-[#1E293B] text-[#F8FAFC]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>Table QR Manager</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/kitchen')}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] transition-colors whitespace-nowrap shrink-0"
            >
              <ChefHat className="h-4 w-4" />
              <span>Open KDS</span>
            </button>
          </div>
        </div>

        {/* Flashing Assistance Alerts Banner */}
        {alerts.length > 0 && (
          <section aria-live="assertive" className="space-y-2.5">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-red-950/75 border border-red-500/70 px-5 py-4 shadow-lg"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-500/25 text-red-200 animate-pulse">
                    <BellRing className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[#F8FAFC]">
                      Table {alert.tableNumber} is calling
                    </p>
                    <p className="text-xs text-red-200/80 font-mono-tabular">
                      {alert.reason} · Called at {formatTime(alert.createdAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId === alert.id}
                  onClick={() => void handleDismissAlert(alert.id, alert.tableNumber)}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-red-500 px-5 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Check className="h-4 w-4" />
                  <span>Dismiss Call</span>
                </button>
              </div>
            ))}
          </section>
        )}

        {/* Room Status Summary Strip (4-column KPI strip) */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-[#162036] border border-white/[0.08] px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#94A3B8]">Idle Tables</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-400">
                {counts.idle}
              </p>
            </div>
            <span className="text-xs font-medium text-emerald-400">Green</span>
          </div>
          <div className="rounded-xl bg-[#162036] border border-white/[0.08] px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#94A3B8]">Ordering / Active</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-amber-300">
                {counts.ordering}
              </p>
            </div>
            <span className="text-xs font-medium text-amber-300">Yellow</span>
          </div>
          <div className="rounded-xl bg-[#162036] border border-white/[0.08] px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#94A3B8]">Needs Assistance</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-red-400">
                {counts.assistance}
              </p>
            </div>
            <span className="text-xs font-medium text-red-400">Red</span>
          </div>
          <div className="rounded-xl bg-[#162036] border border-white/[0.08] px-4 py-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-[#94A3B8]">Food Ready</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-blue-400">
                {counts.ready}
              </p>
            </div>
            <span className="text-xs font-medium text-blue-400">Blue</span>
          </div>
        </section>

        {activeTab === 'floor' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Whole-Room Visual Table Grid */}
            <section className="xl:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#F8FAFC]">Whole-Room View</h2>
                <div className="flex items-center gap-3">
                  {selectedTableFilter !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedTableFilter(null)}
                      className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Clear filter</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!hasAnyActiveTable}
                    onClick={() => {
                      const initial =
                        selectedTableObj && selectedTableObj.status !== 'idle'
                          ? selectedTableObj.number
                          : null;
                      setTransferSourceTable(initial);
                      setTransferModalOpen(true);
                    }}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#162036] border border-[#D4AF37]/40 px-3.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>
                      {selectedTableObj && selectedTableObj.status !== 'idle'
                        ? `Transfer Table ${selectedTableObj.number}`
                        : 'Transfer Table'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {tables.map((table) => {
                  const meta = STATUS_META[table.status];
                  const tableActiveOrders = orders.filter(
                    (o) => o.tableNumber === table.number && o.status !== 'served',
                  );
                  const isSelected = selectedTableFilter === table.number;

                  return (
                    <button
                      key={table.id}
                      type="button"
                      onClick={() =>
                        setSelectedTableFilter((cur) => (cur === table.number ? null : table.number))
                      }
                      className={`text-left rounded-2xl border p-4 transition-all flex flex-col justify-between min-h-[144px] ${
                        !table.isOpen
                          ? 'border-white/10 bg-[#0B1120] opacity-60'
                          : `${meta.border} ${meta.bg}`
                      } ${isSelected ? 'ring-2 ring-[#D4AF37]' : 'hover:border-white/30'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono-tabular text-xl font-semibold text-[#F8FAFC]">
                            Table {table.number}
                          </p>
                          <p className="text-xs text-[#94A3B8] font-mono-tabular">
                            {table.seats} seats
                          </p>
                        </div>
                        <span
                          className={`h-2.5 w-2.5 rounded-full mt-1.5 ${
                            !table.isOpen ? 'bg-slate-600' : meta.bar
                          } ${table.isOpen && table.status === 'assistance' ? 'animate-pulse' : ''}`}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="pt-4 space-y-1">
                        <p
                          className={`text-xs font-semibold ${
                            !table.isOpen ? 'text-[#94A3B8]' : meta.text
                          }`}
                        >
                          {!table.isOpen ? 'Closed' : meta.label}
                        </p>
                        <p className="text-[11px] text-[#94A3B8] font-mono-tabular">
                          {tableActiveOrders.length > 0
                            ? `${tableActiveOrders.length} active ${
                                tableActiveOrders.length === 1 ? 'order' : 'orders'
                              }`
                            : 'No open tickets'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Live Order Feed */}
            <section className="xl:col-span-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Live Order Feed
                  {selectedTableFilter !== null ? ` · Table ${selectedTableFilter}` : ''}
                </h2>
                <span className="text-xs font-mono-tabular text-[#94A3B8]">
                  {activeOrders.length} active
                </span>
              </div>

              {activeOrders.length === 0 ? (
                <div className="rounded-2xl bg-[#162036] border border-white/[0.08] p-8 text-center space-y-2">
                  <UtensilsCrossed className="h-6 w-6 text-[#64748B] mx-auto" />
                  <p className="text-sm text-[#CBD5E1]">No active orders right now.</p>
                  <p className="text-xs text-[#94A3B8]">
                    New guest orders from any table QR code will stream here instantly.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeOrders.map((order) => (
                    <article
                      key={order.id}
                      className="rounded-2xl bg-[#162036] border border-white/[0.08] p-4 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-tabular text-base font-semibold text-[#F8FAFC]">
                              Table {order.tableNumber}
                            </span>
                            {order.isRush && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-red-300">
                                <Zap className="h-3 w-3" />
                                RUSH
                              </span>
                            )}
                            <span className="text-xs text-[#94A3B8]">·</span>
                            <span className="text-xs font-medium text-[#D4AF37] capitalize">
                              {order.status === 'received'
                                ? 'New Order'
                                : order.status === 'accepted'
                                  ? 'Queued in Kitchen'
                                  : order.status === 'cooking'
                                    ? 'Cooking'
                                    : 'Ready to Serve'}
                            </span>
                          </div>
                          <p className="text-xs text-[#94A3B8] font-mono-tabular mt-0.5">
                            {formatTime(order.createdAt)} · {formatEuro(order.total)}
                            {order.isDrinkAddon ? ' · Drink add-on' : ''}
                            {order.transferredFrom
                              ? ` · From Table ${order.transferredFrom}`
                              : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onNavigate(`/table/${order.tableNumber}`)}
                          className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>Guest view</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>

                      <ul className="divide-y divide-white/[0.06] border-y border-white/[0.06] py-1">
                        {order.items.map((item, idx) => (
                          <li
                            key={`${order.id}_${item.dishId}_${idx}`}
                            className="py-2 flex items-start justify-between gap-3 text-sm"
                          >
                            <div className="min-w-0">
                              <span className="font-mono-tabular font-semibold text-[#D4AF37] mr-2">
                                {item.quantity}x
                              </span>
                              <span className="text-[#F8FAFC]">{item.name}</span>
                              {item.serveCourse && (
                                <span
                                  className={`ml-2 text-[11px] font-semibold uppercase tracking-wide ${
                                    item.serveCourse === 'starter'
                                      ? 'text-emerald-300'
                                      : 'text-[#D4AF37]'
                                  }`}
                                >
                                  · {item.serveCourse === 'starter' ? 'Starter' : 'Main'}
                                </span>
                              )}
                              {item.notes && (
                                <p className="text-xs text-amber-300 mt-0.5">Note: {item.notes}</p>
                              )}
                            </div>
                            <span className="font-mono-tabular text-xs text-[#94A3B8] shrink-0">
                              {formatEuro(item.price * item.quantity)}
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="flex items-center justify-end gap-2">
                        {order.status === 'received' && (
                          <div className="flex w-full items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => void handleOrderAction(order.id, 'accepted', false)}
                              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-3 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              <ChefHat className="h-4 w-4" />
                              <span>Accept &amp; Send</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => void handleOrderAction(order.id, 'accepted', true)}
                              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-red-600/90 px-3.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              <Zap className="h-3.5 w-3.5" />
                              <span>Send Rush</span>
                            </button>
                          </div>
                        )}
                        {(order.status === 'accepted' || order.status === 'cooking') && (
                          <div className="flex w-full items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              disabled={busyId === order.id}
                              onClick={() => void handleToggleRush(order)}
                              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 font-semibold transition-colors whitespace-nowrap ${
                                order.isRush
                                  ? 'bg-red-500/20 text-red-200 border border-red-500/40 hover:bg-red-500/30'
                                  : 'bg-[#0B1120] text-[#CBD5E1] border border-white/10 hover:border-red-500/40 hover:text-red-200'
                              }`}
                            >
                              <Zap className="h-3.5 w-3.5" />
                              <span>{order.isRush ? 'Rush Active' : 'Mark Rush'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate('/kitchen')}
                              className="font-medium text-[#D4AF37] hover:underline whitespace-nowrap"
                            >
                              View on KDS
                            </button>
                          </div>
                        )}
                        {order.status === 'ready' && (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => void handleOrderAction(order.id, 'served')}
                            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
                          >
                            <Check className="h-4 w-4" />
                            <span>Mark Delivered &amp; Served</span>
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : activeTab === 'specials' ? (
          /* Chef's Daily Specials Live Availability Manager */
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#162036] border border-white/[0.08] p-5">
              <div>
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Chef&apos;s Daily Specials · Live Availability
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Counts decrement automatically when tables order. Restock batches or 86 a dish
                  instantly across every guest phone.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono-tabular shrink-0">
                <span className="text-emerald-300">
                  {
                    dailySpecials.filter(
                      (d) => (specialStock[d.id] ?? d.initialSpecialStock ?? 0) > 3,
                    ).length
                  }{' '}
                  in stock
                </span>
                <span className="text-amber-300">
                  {
                    dailySpecials.filter((d) => {
                      const c = specialStock[d.id] ?? d.initialSpecialStock ?? 0;
                      return c > 0 && c <= 3;
                    }).length
                  }{' '}
                  low
                </span>
                <span className="text-red-300">
                  {
                    dailySpecials.filter(
                      (d) => (specialStock[d.id] ?? d.initialSpecialStock ?? 0) <= 0,
                    ).length
                  }{' '}
                  sold out
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {dailySpecials.map((dish) => {
                const count = specialStock[dish.id] ?? dish.initialSpecialStock ?? 0;
                const isSoldOut = count <= 0;
                const isLow = count > 0 && count <= 3;
                const isBusy = busyId === `stock_${dish.id}`;

                return (
                  <article
                    key={dish.id}
                    className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 bg-[#162036] ${
                      isSoldOut
                        ? 'border-red-500/45'
                        : isLow
                          ? 'border-amber-400/40'
                          : 'border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      {dish.imageUrl && (
                        <img
                          src={dish.imageUrl}
                          alt={dish.name}
                          referrerPolicy="no-referrer"
                          className={`h-16 w-20 shrink-0 rounded-xl object-cover border border-white/10 ${
                            isSoldOut ? 'grayscale opacity-50' : ''
                          }`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-display text-xl font-semibold text-[#F8FAFC] leading-snug">
                            {dish.name}
                          </p>
                          <span className="font-mono-tabular text-sm font-semibold text-[#D4AF37] shrink-0">
                            {formatEuro(dish.price, false)}
                          </span>
                        </div>
                        <p className="text-xs text-[#94A3B8] mt-0.5">
                          {dish.specialTagline ?? dish.accentNote} · {dish.prep_time}
                        </p>
                        <p
                          className={`mt-2 text-xs font-semibold font-mono-tabular ${
                            isSoldOut
                              ? 'text-red-300'
                              : isLow
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {isSoldOut
                            ? 'Sold Out (0 remaining)'
                            : isLow
                              ? `Low Stock · ${count} left`
                              : `In Stock · ${count} left`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy || count <= 0}
                          onClick={() => void handleSetSpecialStock(dish, count - 1)}
                          aria-label={`Decrease ${dish.name} availability by 1`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1120] border border-white/10 text-[#F8FAFC] hover:border-[#D4AF37]/50 disabled:opacity-40 transition-colors"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-10 text-center font-mono-tabular text-base font-bold text-[#F8FAFC]">
                          {count}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy || count >= 50}
                          onClick={() => void handleSetSpecialStock(dish, count + 1)}
                          aria-label={`Increase ${dish.name} availability by 1`}
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B1120] border border-white/10 text-[#F8FAFC] hover:border-[#D4AF37]/50 disabled:opacity-40 transition-colors"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy || count >= 50}
                          onClick={() => void handleSetSpecialStock(dish, count + 5)}
                          className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-40 transition-colors whitespace-nowrap"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>+5 Restock</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || isSoldOut}
                          onClick={() => void handleSetSpecialStock(dish, 0)}
                          className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-red-500/15 border border-red-500/35 px-3.5 text-xs font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-40 transition-colors whitespace-nowrap"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>86 / Sold Out</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          /* Table Management & Per-Table QR Generator */
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#162036] border border-white/[0.08] p-5">
              <div>
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Table Management &amp; QR Codes
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Open or close dining tables and generate unique scannable QR codes locked to each
                  table.
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <label htmlFor="new-table-seats" className="text-xs text-[#CBD5E1]">
                  Seats:
                </label>
                <select
                  id="new-table-seats"
                  value={newTableSeats}
                  onChange={(e) => setNewTableSeats(Number(e.target.value))}
                  className="h-11 rounded-xl bg-[#0B1120] border border-white/10 px-3 text-xs text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
                >
                  {[2, 4, 6, 8].map((s) => (
                    <option key={s} value={s}>
                      {s} seats
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busyId === 'create_table'}
                  onClick={() => void handleAddTable()}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Table</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {tables.map((table) => {
                const url = getTableUrl(table.number);
                const meta = STATUS_META[table.status];
                return (
                  <div
                    key={table.id}
                    className="rounded-2xl bg-[#162036] border border-white/[0.08] p-5 flex flex-col items-center text-center space-y-4"
                  >
                    <div className="w-full flex items-center justify-between text-left">
                      <div>
                        <p className="font-mono-tabular text-lg font-semibold text-[#F8FAFC]">
                          Table {table.number}
                        </p>
                        <p className="text-xs text-[#94A3B8]">
                          {table.seats} seats · {table.isOpen ? meta.label : 'Closed'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === table.id}
                        onClick={() => void handleToggleTable(table)}
                        className={`h-9 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                          table.isOpen
                            ? 'bg-white/5 text-[#CBD5E1] hover:bg-red-500/20 hover:text-red-200'
                            : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        }`}
                      >
                        {table.isOpen ? 'Close Table' : 'Open Table'}
                      </button>
                    </div>

                    <QrCodeCard url={url} tableNumber={table.number} size={152} />

                    <div className="w-full flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyQrLink(table.number)}
                        className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B1120] border border-white/10 text-xs font-medium text-[#E2E8F0] hover:border-white/25 whitespace-nowrap"
                      >
                        {copiedTable === table.number ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy URL</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/table/${table.number}`)}
                        className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/25 whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Simulate</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <TableTransferModal
        isOpen={transferModalOpen}
        initialSourceTable={transferSourceTable}
        tables={tables}
        orders={orders}
        alerts={alerts}
        onClose={() => setTransferModalOpen(false)}
        onConfirmTransfer={handleConfirmTransfer}
      />

      {feedback && (
        <div className="fixed bottom-5 right-5 z-40 rounded-xl bg-[#0B1120] border border-[#D4AF37]/40 px-4 py-3 text-xs font-medium text-[#F8FAFC] shadow-xl">
          {feedback}
        </div>
      )}
    </div>
  );
}
