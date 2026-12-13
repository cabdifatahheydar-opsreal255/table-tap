// server/store.ts
import crypto from 'node:crypto';
import { MENU_DISHES, parsePrepMinutes } from '../src/shared/menuData.ts';
import type {
  AppSnapshot,
  AssistanceAlert,
  Order,
  OrderItem,
  OrderStatus,
  ServeCourse,
  TableInfo,
  TableStatus,
} from '../src/shared/types.ts';

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  received: ['accepted', 'cooking', 'ready', 'served'],
  accepted: ['cooking', 'ready', 'served'],
  cooking: ['ready', 'served'],
  ready: ['served'],
  served: [],
};

class RestaurantStore {
  private tables: Map<number, TableInfo> = new Map();
  private orders: Map<string, Order> = new Map();
  private alerts: Map<string, AssistanceAlert> = new Map();
  private specialStock: Map<string, number> = new Map();

  constructor() {
    this.seedInitialState();
  }

  private seedInitialState(): void {
    const now = new Date();
    const initialSeats = [2, 4, 4, 6, 2, 4, 6, 2];

    initialSeats.forEach((seats, idx) => {
      const tableNum = idx + 1;
      this.tables.set(tableNum, {
        id: `table_${tableNum}`,
        number: tableNum,
        seats,
        isOpen: true,
        status: 'idle',
        activeAlertId: null,
        updatedAt: now.toISOString(),
      });
    });

    for (const dish of MENU_DISHES) {
      if (dish.isDailySpecial) {
        this.specialStock.set(dish.id, dish.initialSpecialStock ?? 5);
      }
    }

    // Seed active dining-room orders so Staff Dashboard & KDS showcase live countdown states
    // while Tables 1, 2, 4, 7, 8 remain completely Idle for clean QR scans and transfers.
    const eighteenMinsAgo = new Date(now.getTime() - 18 * 60_000).toISOString();
    const fourteenMinsAgo = new Date(now.getTime() - 14 * 60_000).toISOString();
    const tenMinsAgo = new Date(now.getTime() - 10 * 60_000).toISOString();
    const threeMinsAgo = new Date(now.getTime() - 3 * 60_000).toISOString();
    const oneMinAgo = new Date(now.getTime() - 1 * 60_000).toISOString();

    const sampleOrder1: Order = {
      id: 'ord_seed_101',
      tableNumber: 3,
      items: [
        {
          dishId: 'dish_003',
          name: 'Bouillabaisse Marseillaise',
          quantity: 1,
          price: 36,
          prepMinutes: 24,
          allergens: ['fish', 'shellfish', 'gluten', 'eggs'],
        },
        {
          dishId: 'drink_002',
          name: 'Côtes de Provence Rosé — Cuvée Prestige',
          quantity: 2,
          price: 14,
          prepMinutes: 2,
          allergens: ['sulfites'],
        },
      ],
      total: 64,
      status: 'cooking',
      targetPrepMinutes: 24,
      cookingStartedAt: tenMinsAgo,
      createdAt: fourteenMinsAgo,
      updatedAt: tenMinsAgo,
    };

    const sampleOrder2: Order = {
      id: 'ord_seed_102',
      tableNumber: 5,
      items: [
        {
          dishId: 'dish_001',
          name: 'Salade Niçoise au Thon Mi-Cuit',
          quantity: 1,
          price: 19,
          prepMinutes: 12,
          allergens: ['fish', 'eggs'],
        },
        {
          dishId: 'dish_004',
          name: 'Ratatouille Provençale Confite',
          quantity: 1,
          price: 22,
          prepMinutes: 18,
          allergens: [],
        },
      ],
      total: 41,
      status: 'ready',
      targetPrepMinutes: 18,
      cookingStartedAt: eighteenMinsAgo,
      readyAt: oneMinAgo,
      createdAt: eighteenMinsAgo,
      updatedAt: oneMinAgo,
    };

    const sampleOrder3: Order = {
      id: 'ord_seed_103',
      tableNumber: 6,
      items: [
        {
          dishId: 'dish_007',
          name: "Soupe à l'Oignon Gratinée",
          quantity: 1,
          price: 15,
          prepMinutes: 16,
          serveCourse: 'starter',
          allergens: ['dairy', 'gluten', 'sulfites'],
        },
        {
          dishId: 'dish_011',
          name: 'Confit de Canard Sarladaise',
          quantity: 1,
          price: 31,
          prepMinutes: 22,
          serveCourse: 'main',
          allergens: [],
        },
      ],
      total: 46,
      status: 'accepted',
      targetPrepMinutes: 22,
      createdAt: threeMinsAgo,
      updatedAt: threeMinsAgo,
    };

    this.orders.set(sampleOrder1.id, sampleOrder1);
    this.orders.set(sampleOrder2.id, sampleOrder2);
    this.orders.set(sampleOrder3.id, sampleOrder3);
    this.recomputeTableStatus(3);
    this.recomputeTableStatus(5);
    this.recomputeTableStatus(6);
  }

  public getSpecialStockRecord(): Record<string, number> {
    return Object.fromEntries(this.specialStock.entries());
  }

  public getSnapshot(): AppSnapshot {
    const tables = Array.from(this.tables.values()).sort((a, b) => a.number - b.number);
    const orders = Array.from(this.orders.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const alerts = Array.from(this.alerts.values())
      .filter((a) => a.dismissedAt === null)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      tables,
      orders,
      alerts,
      menu: MENU_DISHES,
      specialStock: this.getSpecialStockRecord(),
    };
  }

  public getTable(tableNumber: number): TableInfo | undefined {
    return this.tables.get(tableNumber);
  }

  private recomputeTableStatus(tableNumber: number): TableInfo | undefined {
    const table = this.tables.get(tableNumber);
    if (!table) return undefined;

    const activeAlert = Array.from(this.alerts.values()).find(
      (a) => a.tableNumber === tableNumber && a.dismissedAt === null,
    );

    const tableOrders = Array.from(this.orders.values()).filter(
      (o) => o.tableNumber === tableNumber && o.status !== 'served',
    );

    let nextStatus: TableStatus = 'idle';
    if (activeAlert) {
      nextStatus = 'assistance';
    } else if (tableOrders.some((o) => o.status === 'ready')) {
      nextStatus = 'ready';
    } else if (tableOrders.length > 0) {
      nextStatus = 'ordering';
    }

    const updated: TableInfo = {
      ...table,
      status: nextStatus,
      activeAlertId: activeAlert ? activeAlert.id : null,
      updatedAt: new Date().toISOString(),
    };
    this.tables.set(tableNumber, updated);
    return updated;
  }

  public createTable(seats: number): TableInfo {
    const existingNumbers = Array.from(this.tables.keys());
    const nextNumber = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 1;
    const clampedSeats = Math.max(2, Math.min(12, Math.floor(seats) || 4));

    const newTable: TableInfo = {
      id: `table_${nextNumber}`,
      number: nextNumber,
      seats: clampedSeats,
      isOpen: true,
      status: 'idle',
      activeAlertId: null,
      updatedAt: new Date().toISOString(),
    };
    this.tables.set(nextNumber, newTable);
    return newTable;
  }

  public setTableOpenState(tableNumber: number, isOpen: boolean): TableInfo | null {
    const table = this.tables.get(tableNumber);
    if (!table) return null;

    if (!isOpen) {
      // Closing a table completes active orders and clears active alerts
      const now = new Date().toISOString();
      for (const order of this.orders.values()) {
        if (order.tableNumber === tableNumber && order.status !== 'served') {
          this.orders.set(order.id, { ...order, status: 'served', updatedAt: now });
        }
      }
      for (const alert of this.alerts.values()) {
        if (alert.tableNumber === tableNumber && alert.dismissedAt === null) {
          this.alerts.set(alert.id, { ...alert, dismissedAt: now });
        }
      }
    }

    this.tables.set(tableNumber, {
      ...table,
      isOpen,
      updatedAt: new Date().toISOString(),
    });
    return this.recomputeTableStatus(tableNumber) ?? null;
  }

  public createOrder(
    tableNumber: number,
    rawItems: Array<{
      dishId: string;
      quantity: number;
      notes?: string;
      serveCourse?: unknown;
    }>,
    isDrinkAddon = false,
  ): { order: Order; table: TableInfo; specialStock: Record<string, number> } | { error: string } {
    const table = this.tables.get(tableNumber);
    if (!table) {
      return { error: `Table ${tableNumber} does not exist.` };
    }
    if (!table.isOpen) {
      return { error: `Table ${tableNumber} is currently closed. Please ask a host to open your table.` };
    }

    const validatedItems: OrderItem[] = [];
    const requestedByDish = new Map<string, { name: string; qty: number }>();

    for (const raw of rawItems) {
      const dish = MENU_DISHES.find((d) => d.id === raw.dishId);
      if (!dish) {
        return { error: `Dish ${raw.dishId} is not on the menu.` };
      }
      const quantity = Math.floor(Number(raw.quantity));
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
        return { error: `Quantity for ${dish.name} must be between 1 and 20.` };
      }
      const notes =
        typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 140) : undefined;
      const serveCourse: ServeCourse | undefined =
        raw.serveCourse === 'starter' || raw.serveCourse === 'main'
          ? raw.serveCourse
          : undefined;
      const prepMinutes = parsePrepMinutes(dish.prep_time);
      validatedItems.push({
        dishId: dish.id,
        name: dish.name,
        quantity,
        price: dish.price,
        prepMinutes,
        allergens: dish.allergens,
        ...(serveCourse ? { serveCourse } : {}),
        ...(notes ? { notes } : {}),
      });
      const prev = requestedByDish.get(dish.id);
      requestedByDish.set(dish.id, {
        name: dish.name,
        qty: (prev?.qty ?? 0) + quantity,
      });
    }

    if (validatedItems.length === 0) {
      return { error: 'At least one menu item is required to place an order.' };
    }

    // Atomic availability check for Chef's Daily Specials before mutating stock
    for (const [dishId, req] of requestedByDish.entries()) {
      if (this.specialStock.has(dishId)) {
        const available = this.specialStock.get(dishId) ?? 0;
        if (available <= 0) {
          return { error: `${req.name} is sold out for this service.` };
        }
        if (req.qty > available) {
          return {
            error: `Only ${available} ${available === 1 ? 'portion' : 'portions'} of ${req.name} remaining.`,
          };
        }
      }
    }

    for (const [dishId, req] of requestedByDish.entries()) {
      if (this.specialStock.has(dishId)) {
        const available = this.specialStock.get(dishId) ?? 0;
        this.specialStock.set(dishId, Math.max(0, available - req.qty));
      }
    }

    const total = validatedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const targetPrepMinutes = Math.max(
      ...validatedItems.map((item) => item.prepMinutes ?? 10),
    );
    const now = new Date().toISOString();
    const order: Order = {
      id: `ord_${crypto.randomBytes(4).toString('hex')}`,
      tableNumber,
      items: validatedItems,
      total,
      status: 'received',
      isDrinkAddon,
      targetPrepMinutes,
      createdAt: now,
      updatedAt: now,
    };

    this.orders.set(order.id, order);
    const updatedTable = this.recomputeTableStatus(tableNumber)!;
    return { order, table: updatedTable, specialStock: this.getSpecialStockRecord() };
  }

  public updateSpecialStock(
    dishId: string,
    remaining: number,
  ): { dishId: string; remaining: number; specialStock: Record<string, number> } | { error: string } {
    if (!this.specialStock.has(dishId)) {
      return { error: 'Selected dish is not a tracked Chef Daily Special.' };
    }
    const parsed = Math.floor(Number(remaining));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50) {
      return { error: 'Availability count must be a whole number between 0 and 50.' };
    }
    this.specialStock.set(dishId, parsed);
    return {
      dishId,
      remaining: parsed,
      specialStock: this.getSpecialStockRecord(),
    };
  }

  public updateOrderStatus(
    orderId: string,
    nextStatus: OrderStatus,
    isRush?: boolean,
  ): { order: Order; table: TableInfo } | { error: string } {
    const order = this.orders.get(orderId);
    if (!order) {
      return { error: 'Order not found.' };
    }
    const rushFlag = typeof isRush === 'boolean' ? isRush : Boolean(order.isRush);

    if (order.status === nextStatus && Boolean(order.isRush) === rushFlag) {
      const table = this.recomputeTableStatus(order.tableNumber)!;
      return { order, table };
    }
    if (order.status !== nextStatus) {
      const allowed = VALID_TRANSITIONS[order.status] ?? [];
      if (!allowed.includes(nextStatus)) {
        return { error: `Cannot move order from ${order.status} to ${nextStatus}.` };
      }
    }

    const now = new Date().toISOString();
    const cookingStartedAt =
      nextStatus === 'cooking' && !order.cookingStartedAt
        ? now
        : order.cookingStartedAt;
    const readyAt =
      nextStatus === 'ready' && !order.readyAt
        ? now
        : order.readyAt;

    const updatedOrder: Order = {
      ...order,
      status: nextStatus,
      isRush: rushFlag,
      ...(cookingStartedAt ? { cookingStartedAt } : {}),
      ...(readyAt ? { readyAt } : {}),
      updatedAt: now,
    };
    this.orders.set(orderId, updatedOrder);
    const updatedTable = this.recomputeTableStatus(order.tableNumber)!;
    return { order: updatedOrder, table: updatedTable };
  }

  public setOrderRush(
    orderId: string,
    isRush: boolean,
  ): { order: Order; table: TableInfo } | { error: string } {
    const order = this.orders.get(orderId);
    if (!order) {
      return { error: 'Order not found.' };
    }
    if (order.status === 'served') {
      return { error: 'Cannot change rush priority on a served order.' };
    }

    const updatedOrder: Order = {
      ...order,
      isRush,
      updatedAt: new Date().toISOString(),
    };
    this.orders.set(orderId, updatedOrder);
    const updatedTable = this.recomputeTableStatus(order.tableNumber)!;
    return { order: updatedOrder, table: updatedTable };
  }

  public transferTable(
    fromTableNumber: number,
    toTableNumber: number,
  ):
    | {
        fromTable: TableInfo;
        toTable: TableInfo;
        movedOrdersCount: number;
        movedAlertsCount: number;
      }
    | { error: string } {
    if (fromTableNumber === toTableNumber) {
      return { error: 'Please select a different destination table.' };
    }

    const source = this.tables.get(fromTableNumber);
    const destination = this.tables.get(toTableNumber);
    if (!source) {
      return { error: `Table ${fromTableNumber} does not exist.` };
    }
    if (!destination) {
      return { error: `Table ${toTableNumber} does not exist.` };
    }
    if (!destination.isOpen) {
      return { error: `Table ${toTableNumber} is closed. Open it first before transferring.` };
    }

    const destHasActiveOrders = Array.from(this.orders.values()).some(
      (o) => o.tableNumber === toTableNumber && o.status !== 'served',
    );
    const destHasActiveAlerts = Array.from(this.alerts.values()).some(
      (a) => a.tableNumber === toTableNumber && a.dismissedAt === null,
    );
    if (destHasActiveOrders || destHasActiveAlerts) {
      return {
        error: `Table ${toTableNumber} is currently active. Choose an idle table to avoid mixing checks.`,
      };
    }

    const now = new Date().toISOString();
    let movedOrdersCount = 0;
    let movedAlertsCount = 0;

    for (const order of this.orders.values()) {
      if (order.tableNumber === fromTableNumber && order.status !== 'served') {
        this.orders.set(order.id, {
          ...order,
          tableNumber: toTableNumber,
          transferredFrom: fromTableNumber,
          updatedAt: now,
        });
        movedOrdersCount += 1;
      }
    }

    for (const alert of this.alerts.values()) {
      if (alert.tableNumber === fromTableNumber && alert.dismissedAt === null) {
        this.alerts.set(alert.id, {
          ...alert,
          tableNumber: toTableNumber,
        });
        movedAlertsCount += 1;
      }
    }

    if (movedOrdersCount === 0 && movedAlertsCount === 0) {
      return { error: `Table ${fromTableNumber} has no active orders or alerts to transfer.` };
    }

    const updatedFrom = this.recomputeTableStatus(fromTableNumber)!;
    const updatedTo = this.recomputeTableStatus(toTableNumber)!;

    return {
      fromTable: updatedFrom,
      toTable: updatedTo,
      movedOrdersCount,
      movedAlertsCount,
    };
  }

  public callWaiter(
    tableNumber: number,
    reason?: string,
  ): { alert: AssistanceAlert; table: TableInfo } | { error: string } {
    const table = this.tables.get(tableNumber);
    if (!table) {
      return { error: `Table ${tableNumber} does not exist.` };
    }
    if (!table.isOpen) {
      return { error: `Table ${tableNumber} is closed.` };
    }

    // Idempotent: if an active alert already exists for this table, return it
    const existing = Array.from(this.alerts.values()).find(
      (a) => a.tableNumber === tableNumber && a.dismissedAt === null,
    );
    if (existing) {
      const updatedTable = this.recomputeTableStatus(tableNumber)!;
      return { alert: existing, table: updatedTable };
    }

    const cleanReason =
      typeof reason === 'string' && reason.trim().length > 0
        ? reason.trim().slice(0, 120)
        : 'Assistance requested at table';

    const alert: AssistanceAlert = {
      id: `alt_${crypto.randomBytes(4).toString('hex')}`,
      tableNumber,
      reason: cleanReason,
      createdAt: new Date().toISOString(),
      dismissedAt: null,
    };

    this.alerts.set(alert.id, alert);
    const updatedTable = this.recomputeTableStatus(tableNumber)!;
    return { alert, table: updatedTable };
  }

  public dismissAlert(
    alertId: string,
  ): { alert: AssistanceAlert; table: TableInfo } | { error: string } {
    const alert = this.alerts.get(alertId);
    if (!alert) {
      return { error: 'Alert not found.' };
    }
    const updatedAlert: AssistanceAlert = {
      ...alert,
      dismissedAt: alert.dismissedAt ?? new Date().toISOString(),
    };
    this.alerts.set(alertId, updatedAlert);
    const updatedTable = this.recomputeTableStatus(alert.tableNumber)!;
    return { alert: updatedAlert, table: updatedTable };
  }
}

export const store = new RestaurantStore();
