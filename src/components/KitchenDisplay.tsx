// src/components/KitchenDisplay.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  Check,
  ChefHat,
  Clock,
  Flame,
  LayoutGrid,
  LogOut,
  Printer,
  Timer,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { playKitchenChime, playThermalPrintSound } from '../utils/kitchenChime';
import { ThermalTicketModal } from './ThermalTicketModal';
import type { Order, OrderStatus, StaffSessionInfo } from '../shared/types';

interface KitchenDisplayProps {
  session: StaffSessionInfo;
  staffToken: string;
  orders: Order[];
  isConnected: boolean;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    staffToken: string,
    isRush?: boolean,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
}

interface VisualChimeBanner {
  id: number;
  kind: 'standard' | 'rush';
  title: string;
  subtitle: string;
}

interface PrepTimerState {
  phase: 'queued' | 'cooking' | 'ready';
  severity: 'muted' | 'green' | 'amber' | 'red' | 'blue';
  statusLabel: string;
  readout: string;
  subCaption: string;
  progressPercent: number;
  targetMinutes: number;
  isOverdue: boolean;
}

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatElapsed(createdAt: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(createdAt).getTime()) / 1000));
  return formatMmSs(diffSec);
}

function getTargetPrepMinutes(order: Order): number {
  if (typeof order.targetPrepMinutes === 'number' && order.targetPrepMinutes >= 1) {
    return Math.round(order.targetPrepMinutes);
  }
  const itemPreps = order.items
    .map((item) => item.prepMinutes)
    .filter((m): m is number => typeof m === 'number' && m >= 1);
  if (itemPreps.length > 0) {
    return Math.max(...itemPreps);
  }
  return 12;
}

function computePrepTimer(order: Order, nowMs: number): PrepTimerState {
  const targetMinutes = getTargetPrepMinutes(order);
  const targetSeconds = targetMinutes * 60;

  if (order.status === 'accepted') {
    return {
      phase: 'queued',
      severity: 'muted',
      statusLabel: 'Starts on Cooking',
      readout: `Target ${formatMmSs(targetSeconds)}`,
      subCaption: `Longest dish prep: ${targetMinutes}m`,
      progressPercent: 100,
      targetMinutes,
      isOverdue: false,
    };
  }

  if (order.status === 'cooking') {
    const startIso = order.cookingStartedAt ?? order.updatedAt ?? order.createdAt;
    const startMs = new Date(startIso).getTime();
    const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
    const remainingSec = targetSeconds - elapsedSec;
    const remainingRatio = targetSeconds > 0 ? remainingSec / targetSeconds : 0;

    if (remainingSec <= 0) {
      const overdueSec = Math.abs(remainingSec);
      return {
        phase: 'cooking',
        severity: 'red',
        statusLabel: 'Overdue',
        readout: `+${formatMmSs(overdueSec)} over`,
        subCaption: `Target ${targetMinutes}m · Cooking ${formatMmSs(elapsedSec)}`,
        progressPercent: 100,
        targetMinutes,
        isOverdue: true,
      };
    }

    if (remainingRatio <= 0.35) {
      return {
        phase: 'cooking',
        severity: 'amber',
        statusLabel: 'Wrap Up',
        readout: `${formatMmSs(remainingSec)} left`,
        subCaption: `Target ${targetMinutes}m · Cooking ${formatMmSs(elapsedSec)}`,
        progressPercent: Math.max(4, Math.min(100, Math.round(remainingRatio * 100))),
        targetMinutes,
        isOverdue: false,
      };
    }

    return {
      phase: 'cooking',
      severity: 'green',
      statusLabel: 'On Track',
      readout: `${formatMmSs(remainingSec)} left`,
      subCaption: `Target ${targetMinutes}m · Cooking ${formatMmSs(elapsedSec)}`,
      progressPercent: Math.max(4, Math.min(100, Math.round(remainingRatio * 100))),
      targetMinutes,
      isOverdue: false,
    };
  }

  // Ready state: frozen actual cook time
  const endMs = new Date(order.readyAt ?? order.updatedAt).getTime();
  const startMs = new Date(order.cookingStartedAt ?? order.createdAt).getTime();
  const cookedSec = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const finishedOverTarget = cookedSec > targetSeconds;

  return {
    phase: 'ready',
    severity: 'blue',
    statusLabel: finishedOverTarget ? 'Plated Over Target' : 'Plated On Time',
    readout: `Cooked in ${formatMmSs(cookedSec)}`,
    subCaption: `Target ${targetMinutes}m · Ready for runner`,
    progressPercent: 100,
    targetMinutes,
    isOverdue: false,
  };
}

export function KitchenDisplay({
  session,
  staffToken,
  orders,
  isConnected,
  onNavigate,
  onLogout,
  onUpdateOrderStatus,
}: KitchenDisplayProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [chimeBanner, setChimeBanner] = useState<VisualChimeBanner | null>(null);
  const [highlightedTicketIds, setHighlightedTicketIds] = useState<
    Record<string, 'standard' | 'rush'>
  >({});
  const [printingOrderId, setPrintingOrderId] = useState<string | null>(null);
  const [printCounts, setPrintCounts] = useState<Record<string, number>>({});

  // Track previously seen kitchen tickets so initial hydration never plays phantom chimes
  const initializedRef = useRef<boolean>(false);
  const seenTicketsRef = useRef<Map<string, boolean>>(new Map());
  const bannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const triggerChime = useCallback(
    (kind: 'standard' | 'rush', title: string, subtitle: string, ticketIds: string[] = []) => {
      if (soundEnabled) {
        playKitchenChime(kind);
      }

      const bannerId = Date.now();
      setChimeBanner({ id: bannerId, kind, title, subtitle });

      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setChimeBanner((current) => (current?.id === bannerId ? null : current));
      }, 5500);

      if (ticketIds.length > 0) {
        setHighlightedTicketIds((prev) => {
          const next = { ...prev };
          ticketIds.forEach((id) => {
            next[id] = kind;
          });
          return next;
        });

        window.setTimeout(() => {
          setHighlightedTicketIds((prev) => {
            const next = { ...prev };
            ticketIds.forEach((id) => {
              delete next[id];
            });
            return next;
          });
        }, 6500);
      }
    },
    [soundEnabled],
  );

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  const kitchenOrders = useMemo(() => {
    // Rush orders sort to the top, then oldest first (FIFO)
    return orders
      .filter((o) => o.status === 'accepted' || o.status === 'cooking' || o.status === 'ready')
      .sort((a, b) => {
        const rushDiff = Number(Boolean(b.isRush)) - Number(Boolean(a.isRush));
        if (rushDiff !== 0) return rushDiff;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
  }, [orders]);

  // Idempotent detection of newly arriving tickets or tickets newly elevated to Rush
  useEffect(() => {
    const currentMap = new Map<string, boolean>();
    kitchenOrders.forEach((o) => {
      currentMap.set(o.id, Boolean(o.isRush));
    });

    if (!initializedRef.current) {
      seenTicketsRef.current = currentMap;
      initializedRef.current = true;
      return;
    }

    const newlyArrivedRush: Order[] = [];
    const newlyArrivedStandard: Order[] = [];

    for (const order of kitchenOrders) {
      const wasSeen = seenTicketsRef.current.has(order.id);
      const wasRush = seenTicketsRef.current.get(order.id) ?? false;

      if (!wasSeen) {
        if (order.isRush) {
          newlyArrivedRush.push(order);
        } else {
          newlyArrivedStandard.push(order);
        }
      } else if (!wasRush && order.isRush) {
        newlyArrivedRush.push(order);
      }
    }

    seenTicketsRef.current = currentMap;

    if (newlyArrivedRush.length > 0) {
      const first = newlyArrivedRush[0];
      triggerChime(
        'rush',
        `New Rush Order · Table ${first.tableNumber}`,
        `${first.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
        newlyArrivedRush.map((o) => o.id),
      );
    } else if (newlyArrivedStandard.length > 0) {
      const first = newlyArrivedStandard[0];
      triggerChime(
        'standard',
        `New Kitchen Ticket · Table ${first.tableNumber}`,
        `${first.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
        newlyArrivedStandard.map((o) => o.id),
      );
    }
  }, [kitchenOrders, triggerChime]);

  const queuedCount = kitchenOrders.filter((o) => o.status === 'accepted').length;
  const cookingCount = kitchenOrders.filter((o) => o.status === 'cooking').length;
  const readyCount = kitchenOrders.filter((o) => o.status === 'ready').length;
  const rushCount = kitchenOrders.filter((o) => Boolean(o.isRush)).length;
  const overdueCount = kitchenOrders.filter(
    (o) => o.status === 'cooking' && computePrepTimer(o, nowMs).isOverdue,
  ).length;

  async function advanceTicket(orderId: string, status: OrderStatus) {
    setError(null);
    setBusyId(orderId);
    const res = await onUpdateOrderStatus(orderId, status, staffToken);
    setBusyId(null);
    if (!res.ok) {
      setError(res.error);
    }
  }

  function handleTestChime() {
    if (!soundEnabled) {
      setSoundEnabled(true);
    }
    playKitchenChime('rush');
    const bannerId = Date.now();
    setChimeBanner({
      id: bannerId,
      kind: 'rush',
      title: 'Rush Chime Test · Audio Active',
      subtitle:
        'Incoming rush orders play a dual-tone chime; standard tickets play a soft single chime.',
    });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setChimeBanner((cur) => (cur?.id === bannerId ? null : cur));
    }, 4500);
  }

  function handleOpenThermalPrint(order: Order) {
    if (soundEnabled) {
      playThermalPrintSound();
    }
    setPrintCounts((prev) => ({
      ...prev,
      [order.id]: (prev[order.id] ?? 0) + 1,
    }));
    setPrintingOrderId(order.id);
  }

  const activePrintingOrder = useMemo(
    () => (printingOrderId ? orders.find((o) => o.id === printingOrderId) ?? null : null),
    [orders, printingOrderId],
  );

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC]">
      <div className={activePrintingOrder ? 'print:hidden' : ''}>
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
              onClick={() => onNavigate('/kitchen')}
              className="text-[#F8FAFC] whitespace-nowrap shrink-0"
            >
              Kitchen Display
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/staff')}
              className="hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              Staff Dashboard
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
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#131C31] border border-white/10 px-4 text-xs font-semibold text-[#F8FAFC] hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#F8FAFC]">
              Kitchen Display (KDS)
            </h1>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {session.staffName} ·{' '}
              <span className={isConnected ? 'text-emerald-400' : 'text-amber-400'}>
                {isConnected ? 'Real-time line sync' : 'Reconnecting...'}
              </span>
              {' · '}
              <span className="font-mono-tabular">
                {queuedCount} queued · {cookingCount} cooking · {readyCount} ready
                {rushCount > 0 ? ` · ${rushCount} rush` : ''}
              </span>
              {overdueCount > 0 && (
                <span className="font-mono-tabular text-red-300 font-semibold">
                  {' '}
                  · {overdueCount} overdue
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className={`inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                soundEnabled
                  ? 'bg-[#131C31] border-emerald-500/35 text-emerald-300 hover:border-emerald-400/60'
                  : 'bg-[#131C31] border-white/10 text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="h-4 w-4" />
                  <span>Chime On</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4" />
                  <span>Muted</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleTestChime}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#131C31] border border-[#D4AF37]/35 px-4 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors whitespace-nowrap"
            >
              <Bell className="h-4 w-4" />
              <span>Test Chime</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/staff')}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#131C31] border border-white/10 px-4 text-xs font-semibold text-[#F8FAFC] hover:border-[#D4AF37]/50 transition-colors whitespace-nowrap"
            >
              <LayoutGrid className="h-4 w-4 text-[#D4AF37]" />
              <span>Floor View</span>
            </button>
          </div>
        </div>

        {/* Visual Chime Notification Banner */}
        {chimeBanner && (
          <div
            role="status"
            aria-live="polite"
            className={`flex items-center justify-between gap-4 rounded-2xl border px-5 py-4 transition-all duration-200 ${
              chimeBanner.kind === 'rush'
                ? 'bg-red-950/75 border-red-500/70 shadow-lg shadow-red-950/50'
                : 'bg-[#162036] border-[#D4AF37]/60 shadow-lg'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  chimeBanner.kind === 'rush'
                    ? 'bg-red-500/25 text-red-200 animate-pulse'
                    : 'bg-[#D4AF37]/20 text-[#D4AF37]'
                }`}
              >
                {chimeBanner.kind === 'rush' ? (
                  <Zap className="h-5 w-5" />
                ) : (
                  <Bell className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F8FAFC]">{chimeBanner.title}</p>
                <p className="text-xs text-[#CBD5E1] truncate">{chimeBanner.subtitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setChimeBanner(null)}
              className="h-9 shrink-0 rounded-lg bg-white/10 px-3 text-xs font-medium text-[#F8FAFC] hover:bg-white/15 whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}

        {kitchenOrders.length === 0 ? (
          <div className="rounded-2xl bg-[#131C31] border border-white/[0.08] p-14 text-center space-y-3">
            <ChefHat className="h-8 w-8 text-[#64748B] mx-auto" />
            <h2 className="font-display text-2xl font-semibold text-[#F8FAFC]">
              All tickets cleared
            </h2>
            <p className="text-sm text-[#94A3B8] max-w-md mx-auto">
              Orders accepted by floor staff appear here immediately by table number with live
              countdown prep timers and audio chimes.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {kitchenOrders.map((order) => {
              const isQueued = order.status === 'accepted';
              const isCooking = order.status === 'cooking';
              const isReady = order.status === 'ready';
              const isRush = Boolean(order.isRush);
              const highlightKind = highlightedTicketIds[order.id];
              const timer = computePrepTimer(order, nowMs);

              const timerContainerClass =
                timer.severity === 'red'
                  ? 'bg-red-950/55 border-red-500/60'
                  : timer.severity === 'amber'
                    ? 'bg-amber-950/40 border-amber-400/50'
                    : timer.severity === 'green'
                      ? 'bg-emerald-950/35 border-emerald-500/40'
                      : timer.severity === 'blue'
                        ? 'bg-blue-950/35 border-blue-500/35'
                        : 'bg-[#0B1120]/70 border-white/[0.08]';

              const timerTextClass =
                timer.severity === 'red'
                  ? 'text-red-300'
                  : timer.severity === 'amber'
                    ? 'text-amber-300'
                    : timer.severity === 'green'
                      ? 'text-emerald-300'
                      : timer.severity === 'blue'
                        ? 'text-blue-300'
                        : 'text-[#94A3B8]';

              const barFillClass =
                timer.severity === 'red'
                  ? 'bg-red-500'
                  : timer.severity === 'amber'
                    ? 'bg-amber-400'
                    : timer.severity === 'green'
                      ? 'bg-emerald-500'
                      : timer.severity === 'blue'
                        ? 'bg-blue-400'
                        : 'bg-slate-600/60';

              return (
                <article
                  key={order.id}
                  className={`flex flex-col justify-between rounded-2xl border p-5 space-y-5 transition-all duration-300 ${
                    (isRush || timer.isOverdue) && !isReady
                      ? 'bg-red-950/25 border-red-500/65'
                      : isReady
                        ? 'bg-blue-950/25 border-blue-500/45'
                        : isCooking
                          ? 'bg-[#131C31] border-amber-500/40'
                          : 'bg-[#131C31] border-white/12'
                  } ${
                    highlightKind === 'rush'
                      ? 'ring-2 ring-red-400 ring-offset-2 ring-offset-[#0B1120]'
                      : highlightKind === 'standard'
                        ? 'ring-2 ring-[#D4AF37] ring-offset-2 ring-offset-[#0B1120]'
                        : ''
                  }`}
                >
                  <div className="space-y-4">
                    {/* Ticket Header */}
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <p className="font-mono-tabular text-2xl font-semibold text-[#F8FAFC]">
                            Table {order.tableNumber}
                          </p>
                          {isRush && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold tracking-wide text-red-300">
                              <Zap className="h-3.5 w-3.5" />
                              RUSH
                            </span>
                          )}
                        </div>
                        <p
                          className={`mt-0.5 text-xs font-semibold ${
                            isReady
                              ? 'text-blue-300'
                              : isRush || timer.isOverdue
                                ? 'text-red-300'
                                : isCooking
                                  ? 'text-amber-300'
                                  : 'text-[#D4AF37]'
                          }`}
                        >
                          {isReady
                            ? 'Ready for Runner'
                            : isCooking
                              ? 'On the Line — Cooking'
                              : 'Accepted — Awaiting Fire'}
                        </p>
                        {order.transferredFrom && (
                          <p className="mt-1 inline-flex items-center gap-1 text-xs text-[#D4AF37] font-mono-tabular">
                            <ArrowRightLeft className="h-3 w-3" />
                            <span>Transferred from Table {order.transferredFrom}</span>
                          </p>
                        )}
                      </div>
                      <div className="text-right font-mono-tabular">
                        <span
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F8FAFC]"
                          title="Total ticket age"
                        >
                          <Clock className="h-3.5 w-3.5 text-[#94A3B8]" />
                          {formatElapsed(order.createdAt, nowMs)}
                        </span>
                        <p className="text-[11px] text-[#64748B] mt-0.5">
                          #{order.id.slice(-4).toUpperCase()}
                        </p>
                      </div>
                    </div>

                    {/* Visual Countdown Prep Timer */}
                    <div className={`rounded-xl border px-3.5 py-3 space-y-2 ${timerContainerClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${timerTextClass}`}
                        >
                          {timer.isOverdue ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Timer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{timer.statusLabel}</span>
                        </span>
                        <span className={`font-mono-tabular text-sm font-bold ${timerTextClass}`}>
                          {timer.readout}
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-label={`Prep countdown for Table ${order.tableNumber}: ${timer.statusLabel}, ${timer.readout}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={timer.progressPercent}
                        className="h-2 w-full overflow-hidden rounded-full bg-[#0B1120]/90 border border-white/[0.06]"
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-500 ease-linear ${barFillClass} ${
                            timer.isOverdue ? 'animate-pulse' : ''
                          }`}
                          style={{
                            width:
                              timer.phase === 'queued'
                                ? '0%'
                                : `${timer.progressPercent}%`,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8] font-mono-tabular">
                        <span>{timer.subCaption}</span>
                        {timer.phase === 'cooking' && !timer.isOverdue && (
                          <span>{timer.progressPercent}% left</span>
                        )}
                      </div>
                    </div>

                    {/* Dish Items (grouped by firing course when tagged) */}
                    {order.items.some((item) => item.serveCourse) ? (
                      <div className="space-y-4">
                        {(
                          [
                            {
                              key: 'starter',
                              label: 'Course 1 · Starters Together',
                              labelClass: 'text-emerald-300 border-emerald-500/30',
                              items: order.items.filter((i) => i.serveCourse === 'starter'),
                            },
                            {
                              key: 'main',
                              label: 'Course 2 · Mains Together',
                              labelClass: 'text-[#D4AF37] border-[#D4AF37]/30',
                              items: order.items.filter((i) => i.serveCourse === 'main'),
                            },
                            {
                              key: 'anytime',
                              label: 'With Table · Anytime',
                              labelClass: 'text-[#94A3B8] border-white/10',
                              items: order.items.filter((i) => !i.serveCourse),
                            },
                          ] as const
                        )
                          .filter((group) => group.items.length > 0)
                          .map((group) => (
                            <div key={group.key} className="space-y-2.5">
                              <p
                                className={`border-b pb-1 text-[11px] font-semibold uppercase tracking-wider ${group.labelClass}`}
                              >
                                {group.label}
                              </p>
                              <ul className="space-y-2.5">
                                {group.items.map((item, idx) => (
                                  <li
                                    key={`${order.id}_${group.key}_${item.dishId}_${idx}`}
                                    className="flex items-start gap-3"
                                  >
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B1120] border border-white/10 font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                                      {item.quantity}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-baseline justify-between gap-2">
                                        <p className="text-base font-medium text-[#F8FAFC] leading-snug">
                                          {item.name}
                                        </p>
                                        {typeof item.prepMinutes === 'number' && (
                                          <span className="shrink-0 font-mono-tabular text-xs text-[#94A3B8]">
                                            {item.prepMinutes}m
                                          </span>
                                        )}
                                      </div>
                                      {item.allergens.length > 0 && (
                                        <p className="text-xs text-[#94A3B8] mt-0.5">
                                          Allergens: {item.allergens.join(', ')}
                                        </p>
                                      )}
                                      {item.notes && (
                                        <p className="text-xs font-medium text-amber-300 mt-1">
                                          Note: {item.notes}
                                        </p>
                                      )}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                      </div>
                    ) : (
                      <ul className="space-y-3">
                        {order.items.map((item, idx) => (
                          <li
                            key={`${order.id}_${item.dishId}_${idx}`}
                            className="flex items-start gap-3"
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B1120] border border-white/10 font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                              {item.quantity}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="text-base font-medium text-[#F8FAFC] leading-snug">
                                  {item.name}
                                </p>
                                {typeof item.prepMinutes === 'number' && (
                                  <span className="shrink-0 font-mono-tabular text-xs text-[#94A3B8]">
                                    {item.prepMinutes}m
                                  </span>
                                )}
                              </div>
                              {item.allergens.length > 0 && (
                                <p className="text-xs text-[#94A3B8] mt-0.5">
                                  Allergens: {item.allergens.join(', ')}
                                </p>
                              )}
                              {item.notes && (
                                <p className="text-xs font-medium text-amber-300 mt-1">
                                  Note: {item.notes}
                                </p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Large Tactile Kitchen Action Buttons + Thermal Print Trigger */}
                  <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenThermalPrint(order)}
                        className={`inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          (printCounts[order.id] ?? 0) > 0
                            ? 'bg-[#0B1120] border-emerald-500/35 text-emerald-300 hover:border-emerald-400/60'
                            : 'bg-[#0B1120] border-white/12 text-[#CBD5E1] hover:border-[#D4AF37]/50 hover:text-[#F8FAFC]'
                        }`}
                      >
                        <Printer className="h-3.5 w-3.5 text-[#D4AF37]" />
                        <span>
                          {(printCounts[order.id] ?? 0) > 0
                            ? `Reprint Chit (#${printCounts[order.id]})`
                            : 'Print Thermal Ticket'}
                        </span>
                      </button>
                    </div>

                    {isQueued && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void advanceTicket(order.id, 'cooking')}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-semibold text-[#0B1120] hover:bg-amber-400 disabled:opacity-50 transition-colors"
                      >
                        <Flame className="h-4 w-4" />
                        <span>Start Cooking ({timer.targetMinutes}m Timer)</span>
                      </button>
                    )}

                    {isCooking && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void advanceTicket(order.id, 'ready')}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
                      >
                        <Check className="h-4 w-4" />
                        <span>Ready to Serve</span>
                      </button>
                    )}

                    {isReady && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-blue-300">
                          Guest phone &amp; floor alerted
                        </span>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void advanceTicket(order.id, 'served')}
                          className="h-10 rounded-xl bg-white/10 px-4 text-xs font-semibold text-[#F8FAFC] hover:bg-white/15 transition-colors whitespace-nowrap"
                        >
                          Bump Ticket
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
      </div>

      <ThermalTicketModal
        order={activePrintingOrder}
        printCount={activePrintingOrder ? (printCounts[activePrintingOrder.id] ?? 1) : 1}
        staffName={session.staffName}
        onClose={() => setPrintingOrderId(null)}
        onSimulateReprint={handleOpenThermalPrint}
      />
    </div>
  );
}
