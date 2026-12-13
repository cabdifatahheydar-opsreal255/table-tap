// src/hooks/useRestaurantSocket.ts
import { useCallback, useEffect, useRef, useState } from 'react';
import { INITIAL_SPECIAL_STOCK, MENU_DISHES } from '../shared/menuData';
import type {
  AppSnapshot,
  AssistanceAlert,
  Order,
  OrderStatus,
  ServeCourse,
  TableInfo,
  WsEvent,
} from '../shared/types';

function upsertById<T extends { id: string }>(list: T[], item: T, prepend = false): T[] {
  const index = list.findIndex((existing) => existing.id === item.id);
  if (index >= 0) {
    const next = list.slice();
    next[index] = item;
    return next;
  }
  return prepend ? [item, ...list] : [...list, item];
}

function upsertTable(list: TableInfo[], table: TableInfo): TableInfo[] {
  const index = list.findIndex((t) => t.number === table.number);
  const next = list.slice();
  if (index >= 0) {
    next[index] = table;
  } else {
    next.push(table);
  }
  return next.sort((a, b) => a.number - b.number);
}

export interface RestaurantSocketState {
  snapshot: AppSnapshot;
  isLoading: boolean;
  isConnected: boolean;
  error: string | null;
  placeOrder: (
    tableNumber: number,
    items: Array<{
      dishId: string;
      quantity: number;
      notes?: string;
      serveCourse?: ServeCourse;
    }>,
    isDrinkAddon?: boolean,
  ) => Promise<{ ok: true; order: Order } | { ok: false; error: string }>;
  callWaiter: (
    tableNumber: number,
    reason?: string,
  ) => Promise<{ ok: true; alert: AssistanceAlert } | { ok: false; error: string }>;
  updateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    staffToken: string,
    isRush?: boolean,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  setOrderRush: (
    orderId: string,
    isRush: boolean,
    staffToken: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  transferTable: (
    fromTableNumber: number,
    toTableNumber: number,
    staffToken: string,
  ) => Promise<
    | { ok: true; movedOrdersCount: number; movedAlertsCount: number }
    | { ok: false; error: string }
  >;
  dismissAlert: (
    alertId: string,
    staffToken: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  toggleTableOpen: (
    tableNumber: number,
    isOpen: boolean,
    staffToken: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  createTable: (
    seats: number,
    staffToken: string,
  ) => Promise<{ ok: true; table: TableInfo } | { ok: false; error: string }>;
  updateSpecialStock: (
    dishId: string,
    remaining: number,
    staffToken: string,
  ) => Promise<{ ok: true; remaining: number } | { ok: false; error: string }>;
}

export function useRestaurantSocket(): RestaurantSocketState {
  const [snapshot, setSnapshot] = useState<AppSnapshot>({
    tables: [],
    orders: [],
    alerts: [],
    menu: MENU_DISHES,
    specialStock: INITIAL_SPECIAL_STOCK,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const retryCountRef = useRef<number>(0);

  const applyEvent = useCallback((event: WsEvent) => {
    switch (event.type) {
      case 'state:sync':
        setSnapshot(event.payload);
        setIsLoading(false);
        setError(null);
        break;
      case 'table:updated':
      case 'table:created':
        setSnapshot((prev) => ({
          ...prev,
          tables: upsertTable(prev.tables, event.payload),
        }));
        break;
      case 'order:created':
        setSnapshot((prev) => ({
          ...prev,
          orders: upsertById(prev.orders, event.payload.order, true),
          tables: upsertTable(prev.tables, event.payload.table),
          specialStock: event.payload.specialStock ?? prev.specialStock,
        }));
        break;
      case 'order:updated':
        setSnapshot((prev) => ({
          ...prev,
          orders: upsertById(prev.orders, event.payload.order, false),
          tables: upsertTable(prev.tables, event.payload.table),
        }));
        break;
      case 'alert:created':
        setSnapshot((prev) => ({
          ...prev,
          alerts: upsertById(prev.alerts, event.payload.alert, true),
          tables: upsertTable(prev.tables, event.payload.table),
        }));
        break;
      case 'alert:dismissed':
        setSnapshot((prev) => ({
          ...prev,
          alerts: prev.alerts.filter((a) => a.id !== event.payload.alert.id),
          tables: upsertTable(prev.tables, event.payload.table),
        }));
        break;
      case 'stock:updated':
        setSnapshot((prev) => ({
          ...prev,
          specialStock: event.payload.specialStock,
        }));
        break;
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function fetchInitialState() {
      try {
        const res = await fetch('/api/state');
        if (!res.ok) throw new Error('Unable to load restaurant state');
        const data = (await res.json()) as AppSnapshot;
        if (active) {
          setSnapshot(data);
          setIsLoading(false);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to reach TableTap server');
          setIsLoading(false);
        }
      }
    }

    function connectWebSocket() {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        socketRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          retryCountRef.current = 0;
          setIsConnected(true);
          setError(null);
          ws.send(JSON.stringify({ type: 'state:request' }));
        };

        ws.onmessage = (msg) => {
          if (!active) return;
          try {
            const parsed = JSON.parse(msg.data) as WsEvent;
            applyEvent(parsed);
          } catch {
            // Ignore malformed socket messages
          }
        };

        ws.onclose = () => {
          if (!active) return;
          setIsConnected(false);
          const delay = Math.min(8000, 1000 * Math.pow(1.5, retryCountRef.current));
          retryCountRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(connectWebSocket, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setIsConnected(false);
      }
    }

    fetchInitialState();
    connectWebSocket();

    return () => {
      active = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      socketRef.current?.close();
    };
  }, [applyEvent]);

  const placeOrder = useCallback(
    async (
      tableNumber: number,
      items: Array<{
        dishId: string;
        quantity: number;
        notes?: string;
        serveCourse?: ServeCourse;
      }>,
      isDrinkAddon = false,
    ): Promise<{ ok: true; order: Order } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tableNumber, items, isDrinkAddon }),
        });
        const data = (await res.json()) as {
          order?: Order;
          table?: TableInfo;
          specialStock?: Record<string, number>;
          error?: string;
        };
        if (!res.ok || !data.order || !data.table) {
          return { ok: false, error: data.error ?? 'Failed to submit order.' };
        }
        applyEvent({
          type: 'order:created',
          payload: {
            order: data.order,
            table: data.table,
            specialStock: data.specialStock,
          },
        });
        return { ok: true, order: data.order };
      } catch {
        return { ok: false, error: 'Network error while sending your order. Please retry.' };
      }
    },
    [applyEvent],
  );

  const callWaiter = useCallback(
    async (
      tableNumber: number,
      reason?: string,
    ): Promise<{ ok: true; alert: AssistanceAlert } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/tables/${tableNumber}/call`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        });
        const data = (await res.json()) as {
          alert?: AssistanceAlert;
          table?: TableInfo;
          error?: string;
        };
        if (!res.ok || !data.alert || !data.table) {
          return { ok: false, error: data.error ?? 'Unable to notify staff.' };
        }
        applyEvent({ type: 'alert:created', payload: { alert: data.alert, table: data.table } });
        return { ok: true, alert: data.alert };
      } catch {
        return { ok: false, error: 'Connection lost. Please try calling your waiter again.' };
      }
    },
    [applyEvent],
  );

  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      status: OrderStatus,
      staffToken: string,
      isRush?: boolean,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify(typeof isRush === 'boolean' ? { status, isRush } : { status }),
        });
        const data = (await res.json()) as { order?: Order; table?: TableInfo; error?: string };
        if (!res.ok || !data.order || !data.table) {
          return { ok: false, error: data.error ?? 'Unable to update order status.' };
        }
        applyEvent({ type: 'order:updated', payload: { order: data.order, table: data.table } });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating order status.' };
      }
    },
    [applyEvent],
  );

  const setOrderRush = useCallback(
    async (
      orderId: string,
      isRush: boolean,
      staffToken: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/rush`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ isRush }),
        });
        const data = (await res.json()) as { order?: Order; table?: TableInfo; error?: string };
        if (!res.ok || !data.order || !data.table) {
          return { ok: false, error: data.error ?? 'Unable to update rush priority.' };
        }
        applyEvent({ type: 'order:updated', payload: { order: data.order, table: data.table } });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating rush priority.' };
      }
    },
    [applyEvent],
  );

  const transferTable = useCallback(
    async (
      fromTableNumber: number,
      toTableNumber: number,
      staffToken: string,
    ): Promise<
      | { ok: true; movedOrdersCount: number; movedAlertsCount: number }
      | { ok: false; error: string }
    > => {
      try {
        const res = await fetch('/api/tables/transfer', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ fromTableNumber, toTableNumber }),
        });
        const data = (await res.json()) as {
          movedOrdersCount?: number;
          movedAlertsCount?: number;
          error?: string;
        };
        if (!res.ok) {
          return { ok: false, error: data.error ?? 'Unable to transfer table.' };
        }
        return {
          ok: true,
          movedOrdersCount: data.movedOrdersCount ?? 0,
          movedAlertsCount: data.movedAlertsCount ?? 0,
        };
      } catch {
        return { ok: false, error: 'Network error transferring table.' };
      }
    },
    [],
  );

  const dismissAlert = useCallback(
    async (
      alertId: string,
      staffToken: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/alerts/${encodeURIComponent(alertId)}/dismiss`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${staffToken}`,
          },
        });
        const data = (await res.json()) as {
          alert?: AssistanceAlert;
          table?: TableInfo;
          error?: string;
        };
        if (!res.ok || !data.alert || !data.table) {
          return { ok: false, error: data.error ?? 'Unable to dismiss alert.' };
        }
        applyEvent({ type: 'alert:dismissed', payload: { alert: data.alert, table: data.table } });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error dismissing assistance alert.' };
      }
    },
    [applyEvent],
  );

  const toggleTableOpen = useCallback(
    async (
      tableNumber: number,
      isOpen: boolean,
      staffToken: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/tables/${tableNumber}/state`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ isOpen }),
        });
        const data = (await res.json()) as { table?: TableInfo; error?: string };
        if (!res.ok || !data.table) {
          return { ok: false, error: data.error ?? 'Unable to update table state.' };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating table state.' };
      }
    },
    [],
  );

  const createTable = useCallback(
    async (
      seats: number,
      staffToken: string,
    ): Promise<{ ok: true; table: TableInfo } | { ok: false; error: string }> => {
      try {
        const res = await fetch('/api/tables', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ seats }),
        });
        const data = (await res.json()) as { table?: TableInfo; error?: string };
        if (!res.ok || !data.table) {
          return { ok: false, error: data.error ?? 'Unable to add table.' };
        }
        applyEvent({ type: 'table:created', payload: data.table });
        return { ok: true, table: data.table };
      } catch {
        return { ok: false, error: 'Network error adding table.' };
      }
    },
    [applyEvent],
  );

  const updateSpecialStock = useCallback(
    async (
      dishId: string,
      remaining: number,
      staffToken: string,
    ): Promise<{ ok: true; remaining: number } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/specials/${encodeURIComponent(dishId)}/stock`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ remaining }),
        });
        const data = (await res.json()) as {
          dishId?: string;
          remaining?: number;
          specialStock?: Record<string, number>;
          error?: string;
        };
        if (!res.ok || typeof data.remaining !== 'number' || !data.specialStock) {
          return { ok: false, error: data.error ?? 'Unable to update special availability.' };
        }
        applyEvent({
          type: 'stock:updated',
          payload: {
            dishId: data.dishId ?? dishId,
            remaining: data.remaining,
            specialStock: data.specialStock,
          },
        });
        return { ok: true, remaining: data.remaining };
      } catch {
        return { ok: false, error: 'Network error updating special availability.' };
      }
    },
    [applyEvent],
  );

  return {
    snapshot,
    isLoading,
    isConnected,
    error,
    placeOrder,
    callWaiter,
    updateOrderStatus,
    setOrderRush,
    transferTable,
    dismissAlert,
    toggleTableOpen,
    createTable,
    updateSpecialStock,
  };
}
