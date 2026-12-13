// src/shared/types.ts

export type AppLang = 'en' | 'fr';

export type DishCategory = 'entrees' | 'plats' | 'desserts' | 'drinks';

export interface Dish {
  id: string;
  name: string;
  category: DishCategory;
  description: string;
  descriptionFr?: string;
  price: number;
  ingredients: string[];
  allergens: string[];
  spice_level: 0 | 1 | 2 | 3;
  pairing: string;
  prep_time: string;
  dietaryTags: string[];
  imageUrl?: string;
  isQuickDrink?: boolean;
  accentNote?: string;
  isDailySpecial?: boolean;
  specialTagline?: string;
  specialTaglineFr?: string;
  initialSpecialStock?: number;
}

export type TableStatus = 'idle' | 'ordering' | 'assistance' | 'ready';

export interface TableInfo {
  id: string;
  number: number;
  seats: number;
  isOpen: boolean;
  status: TableStatus;
  activeAlertId: string | null;
  updatedAt: string;
}

export type OrderStatus = 'received' | 'accepted' | 'cooking' | 'ready' | 'served';

export type ServeCourse = 'starter' | 'main';

export interface OrderItem {
  dishId: string;
  name: string;
  quantity: number;
  price: number;
  prepMinutes?: number;
  serveCourse?: ServeCourse;
  notes?: string;
  allergens: string[];
}

export interface Order {
  id: string;
  tableNumber: number;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  isDrinkAddon?: boolean;
  isRush?: boolean;
  transferredFrom?: number;
  targetPrepMinutes?: number;
  cookingStartedAt?: string;
  readyAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssistanceAlert {
  id: string;
  tableNumber: number;
  reason: string;
  createdAt: string;
  dismissedAt: string | null;
}

export interface AppSnapshot {
  tables: TableInfo[];
  orders: Order[];
  alerts: AssistanceAlert[];
  menu: Dish[];
  specialStock: Record<string, number>;
}

export interface StaffSessionInfo {
  staffName: string;
  role: 'Waiter' | 'Manager';
}

export interface StaffAuthStatus {
  mode: 'claim_required' | 'login_required';
  envConfigured: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export type WsEvent =
  | { type: 'state:sync'; payload: AppSnapshot }
  | { type: 'table:updated'; payload: TableInfo }
  | { type: 'table:created'; payload: TableInfo }
  | {
      type: 'order:created';
      payload: { order: Order; table: TableInfo; specialStock?: Record<string, number> };
    }
  | { type: 'order:updated'; payload: { order: Order; table: TableInfo } }
  | { type: 'alert:created'; payload: { alert: AssistanceAlert; table: TableInfo } }
  | { type: 'alert:dismissed'; payload: { alert: AssistanceAlert; table: TableInfo } }
  | {
      type: 'stock:updated';
      payload: { dishId: string; remaining: number; specialStock: Record<string, number> };
    };
