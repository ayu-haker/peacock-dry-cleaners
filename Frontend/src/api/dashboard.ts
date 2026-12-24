import { api } from './axios';

export interface OrderBuckets {
  total: number;
  processing: number;
  pendingPickup: number;
  delivered: number;
  overdue: number;
}

export interface RevenueBuckets {
  /** Integer paise. */
  billed: number;
  collected: number;
  outstanding: number;
}

export interface PeriodBuckets {
  orders: number;
  /** Integer paise. */
  revenue: number;
}

export interface DashboardStoreRow {
  storeId: string;
  storeName: string;
  storeCode: string;
  isActive: boolean;
  orders: OrderBuckets;
  revenue: RevenueBuckets;
  today: PeriodBuckets;
  month: PeriodBuckets;
  /** Average drop-off → ready time in minutes; null if no order has reached READY yet. */
  avgTurnaroundMinutes: number | null;
}

export interface DashboardConsolidated {
  orders: OrderBuckets;
  revenue: RevenueBuckets;
  today: PeriodBuckets;
  month: PeriodBuckets;
  storeCount: number;
  activeStoreCount: number;
  avgTurnaroundMinutes: number | null;
}

export interface DashboardOverview {
  stores: DashboardStoreRow[];
  consolidated: DashboardConsolidated;
}

/** Store staff get their own store; super_admin gets every store plus the consolidated roll-up. */
export async function getOverview(): Promise<DashboardOverview> {
  const { data } = await api.get<{ success: boolean } & DashboardOverview>('/dashboard/overview');
  return { stores: data.stores, consolidated: data.consolidated };
}

// --- 4-day delivery plan ---------------------------------------------------

export interface DeliveryStages {
  toStart: number;
  inProcess: number;
  ready: number;
  delivered: number;
  onHold: number;
}
export interface DeliveryDay {
  /** IST calendar day, "yyyy-mm-dd". */
  date: string;
  total: number;
  completed: number;
  pending: number;
  stages: DeliveryStages;
}
export interface DeliveryPlan {
  days: DeliveryDay[];
  overdue: { total: number };
}

/** Deliveries due today + the next (days-1) days, plus the overdue backlog. */
export async function getDeliveryPlan(storeId?: string, days = 4): Promise<DeliveryPlan> {
  const { data } = await api.get<{ success: boolean } & DeliveryPlan>('/dashboard/delivery-plan', {
    params: { ...(storeId ? { storeId } : {}), days },
  });
  return { days: data.days, overdue: data.overdue };
}
