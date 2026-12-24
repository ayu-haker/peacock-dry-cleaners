import { Types } from 'mongoose';
import { istDayRange, istMonthRange, nowIst, IST_ZONE } from '../../utils/datetime';
import { Order } from '../orders/orders.model';
import { Store } from '../stores/stores.model';

/**
 * Order-lifecycle buckets used across the owner dashboard.
 *   processing      = at the store, work underway (RECEIVED, IN_PROCESS, QC)
 *   pendingPickup   = done, waiting for the customer (READY)
 *   delivered       = handed over / closed (DELIVERED, CLOSED)
 *   overdue         = past its promised-ready date but still not ready — a delay
 */
// Hub-and-spoke: "processing" spans the whole wash pipeline (store→HQ→back).
const PROCESSING = ['SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE'];
const PENDING_PICKUP = ['READY_AT_STORE'];
const DELIVERED = ['DELIVERED', 'CLOSED'];
const NOT_YET_READY = ['BOOKED', 'SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE'];

// A cancelled order is work we never did and money we never earn — exclude it
// from every revenue figure (billed / collected / outstanding and the today /
// month totals). Order *counts* still include it so it stays visible in the
// pipeline; only the money is dropped. (AGENTS.md §6 / §16.12.)
const NOT_CANCELLED = { $ne: ['$status', 'CANCELLED'] };

export interface OrderBuckets {
  total: number;
  processing: number;
  pendingPickup: number;
  delivered: number;
  overdue: number;
}

export interface RevenueBuckets {
  /** All figures in integer paise. */
  billed: number;
  collected: number;
  outstanding: number;
}

export interface PeriodBuckets {
  orders: number;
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
  /** Average drop-off → ready time in minutes, over orders that reached READY. null if none yet. */
  avgTurnaroundMinutes: number | null;
}

export interface DashboardOverview {
  stores: DashboardStoreRow[];
  consolidated: {
    orders: OrderBuckets;
    revenue: RevenueBuckets;
    today: PeriodBuckets;
    month: PeriodBuckets;
    storeCount: number;
    activeStoreCount: number;
    avgTurnaroundMinutes: number | null;
  };
}

interface RawAgg {
  _id: Types.ObjectId;
  total: number;
  processing: number;
  pendingPickup: number;
  delivered: number;
  overdue: number;
  billed: number;
  collected: number;
  todayOrders: number;
  todayRevenue: number;
  monthOrders: number;
  monthRevenue: number;
  avgTurnaroundMs: number | null;
  readyCount: number;
}

function normalizeStoreFilter(storeFilter: Record<string, unknown>): Record<string, unknown> {
  if ('storeId' in storeFilter) {
    return { storeId: new Types.ObjectId(storeFilter.storeId as string) };
  }
  return {};
}

/**
 * One row per store in scope (store-scoped caller → their row; super_admin →
 * every store, zero-filled so nothing is silently missing) plus a
 * consolidated roll-up. Time windows are IST-bucketed (AGENTS.md §4).
 */
export async function getOverview(storeFilter: Record<string, unknown>): Promise<DashboardOverview> {
  const match = normalizeStoreFilter(storeFilter);
  const now = new Date();
  const today = istDayRange(now);
  const month = istMonthRange(now);

  const storeQuery: Record<string, unknown> = 'storeId' in match ? { _id: match.storeId } : {};
  const stores = await Store.find(storeQuery).sort({ name: 1 });

  const rows = await Order.aggregate<RawAgg>([
    { $match: match },
    {
      // Earliest READY timestamp from the status history → drop-off-to-ready
      // turnaround. Null for orders that haven't reached READY, and $avg
      // ignores nulls, so only completed work counts toward the average.
      $addFields: {
        _turnaroundMs: {
          $let: {
            vars: {
              readyAt: {
                $min: {
                  $map: {
                    input: {
                      $filter: { input: '$statusHistory', as: 's', cond: { $eq: ['$$s.status', 'READY_AT_STORE'] } },
                    },
                    as: 'r',
                    in: '$$r.at',
                  },
                },
              },
            },
            in: { $cond: [{ $ne: ['$$readyAt', null] }, { $subtract: ['$$readyAt', '$createdAt'] }, null] },
          },
        },
      },
    },
    {
      $group: {
        _id: '$storeId',
        total: { $sum: 1 },
        avgTurnaroundMs: { $avg: '$_turnaroundMs' },
        readyCount: { $sum: { $cond: [{ $ne: ['$_turnaroundMs', null] }, 1, 0] } },
        processing: { $sum: { $cond: [{ $in: ['$status', PROCESSING] }, 1, 0] } },
        pendingPickup: { $sum: { $cond: [{ $in: ['$status', PENDING_PICKUP] }, 1, 0] } },
        delivered: { $sum: { $cond: [{ $in: ['$status', DELIVERED] }, 1, 0] } },
        overdue: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ['$expectedReadyAt', null] },
                  { $lt: ['$expectedReadyAt', now] },
                  { $in: ['$status', NOT_YET_READY] },
                ],
              },
              1,
              0,
            ],
          },
        },
        billed: { $sum: { $cond: [NOT_CANCELLED, '$total', 0] } },
        collected: { $sum: { $cond: [NOT_CANCELLED, '$amountPaid', 0] } },
        todayOrders: {
          $sum: { $cond: [{ $and: [{ $gte: ['$createdAt', today.start] }, { $lt: ['$createdAt', today.end] }] }, 1, 0] },
        },
        todayRevenue: {
          $sum: {
            $cond: [
              { $and: [{ $gte: ['$createdAt', today.start] }, { $lt: ['$createdAt', today.end] }, NOT_CANCELLED] },
              '$total',
              0,
            ],
          },
        },
        monthOrders: {
          $sum: { $cond: [{ $and: [{ $gte: ['$createdAt', month.start] }, { $lt: ['$createdAt', month.end] }] }, 1, 0] },
        },
        monthRevenue: {
          $sum: {
            $cond: [
              { $and: [{ $gte: ['$createdAt', month.start] }, { $lt: ['$createdAt', month.end] }, NOT_CANCELLED] },
              '$total',
              0,
            ],
          },
        },
      },
    },
  ]);
  const byStore = new Map(rows.map((r) => [r._id.toString(), r]));

  // Weighted consolidated turnaround: total ready-time across all stores over
  // the total count of ready orders (a plain average of store averages would
  // over-weight a low-volume store).
  let turnaroundMsSum = 0;
  let turnaroundReadyCount = 0;

  const storeRows: DashboardStoreRow[] = stores.map((store) => {
    const r = byStore.get(store._id.toString());
    const billed = r?.billed ?? 0;
    const collected = r?.collected ?? 0;
    const avgMs = r?.avgTurnaroundMs ?? null;
    const readyCount = r?.readyCount ?? 0;
    if (avgMs !== null && readyCount > 0) {
      turnaroundMsSum += avgMs * readyCount;
      turnaroundReadyCount += readyCount;
    }
    return {
      storeId: store._id.toString(),
      storeName: store.name,
      storeCode: store.code,
      isActive: store.isActive,
      orders: {
        total: r?.total ?? 0,
        processing: r?.processing ?? 0,
        pendingPickup: r?.pendingPickup ?? 0,
        delivered: r?.delivered ?? 0,
        overdue: r?.overdue ?? 0,
      },
      revenue: { billed, collected, outstanding: billed - collected },
      today: { orders: r?.todayOrders ?? 0, revenue: r?.todayRevenue ?? 0 },
      month: { orders: r?.monthOrders ?? 0, revenue: r?.monthRevenue ?? 0 },
      avgTurnaroundMinutes: avgMs !== null ? Math.round(avgMs / 60000) : null,
    };
  });

  const consolidated = storeRows.reduce(
    (acc, s) => {
      acc.orders.total += s.orders.total;
      acc.orders.processing += s.orders.processing;
      acc.orders.pendingPickup += s.orders.pendingPickup;
      acc.orders.delivered += s.orders.delivered;
      acc.orders.overdue += s.orders.overdue;
      acc.revenue.billed += s.revenue.billed;
      acc.revenue.collected += s.revenue.collected;
      acc.revenue.outstanding += s.revenue.outstanding;
      acc.today.orders += s.today.orders;
      acc.today.revenue += s.today.revenue;
      acc.month.orders += s.month.orders;
      acc.month.revenue += s.month.revenue;
      if (s.isActive) acc.activeStoreCount += 1;
      return acc;
    },
    {
      orders: { total: 0, processing: 0, pendingPickup: 0, delivered: 0, overdue: 0 },
      revenue: { billed: 0, collected: 0, outstanding: 0 },
      today: { orders: 0, revenue: 0 },
      month: { orders: 0, revenue: 0 },
      storeCount: storeRows.length,
      activeStoreCount: 0,
      avgTurnaroundMinutes: null as number | null,
    },
  );

  consolidated.avgTurnaroundMinutes =
    turnaroundReadyCount > 0 ? Math.round(turnaroundMsSum / turnaroundReadyCount / 60000) : null;

  return { stores: storeRows, consolidated };
}

// ---------------------------------------------------------------------------
// 4-day delivery plan (today + next N-1 days) — what delivery work is due,
// where the clothes are in the pipeline, and the overdue backlog.
// ---------------------------------------------------------------------------

/** Where the clothes are now, grouped from status (CANCELLED is excluded upstream). */
export interface DeliveryStages {
  toStart: number; // BOOKED — not collected/sent yet
  inProcess: number; // SENT_TO_HQ … DISPATCHED_TO_STORE — in the wash pipeline
  ready: number; // READY_AT_STORE — done, waiting for the customer
  delivered: number; // DELIVERED / CLOSED — handed over
  onHold: number; // ON_HOLD
}

export interface DeliveryDay {
  /** IST calendar day, "yyyy-mm-dd". */
  date: string;
  total: number;
  /** Handed to the customer (DELIVERED / CLOSED). */
  completed: number;
  /** Due but not yet delivered. */
  pending: number;
  stages: DeliveryStages;
}

export interface DeliveryPlan {
  days: DeliveryDay[];
  /** Backlog: past their delivery date and still not delivered. */
  overdue: { total: number };
}

const DELIVERED_STATES = ['DELIVERED', 'CLOSED'];
const PROCESSING_STATES = ['SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE'];
const NOT_DELIVERED = { $nin: ['DELIVERED', 'CLOSED', 'CANCELLED'] };

export async function getDeliveryPlan(
  storeFilter: Record<string, unknown>,
  opts: { days?: number } = {},
): Promise<DeliveryPlan> {
  const days = Math.min(Math.max(opts.days ?? 4, 1), 14);
  const match = normalizeStoreFilter(storeFilter);

  const istToday = nowIst().startOf('day');
  const windowStart = istToday.toUTC().toJSDate();
  const windowEnd = istToday.plus({ days }).toUTC().toJSDate();
  const labels = Array.from({ length: days }, (_, i) => istToday.plus({ days: i }).toFormat('yyyy-MM-dd'));

  const [rows, overdueTotal] = await Promise.all([
    Order.aggregate<DeliveryStages & { _id: string; total: number }>([
      {
        $match: {
          ...match,
          status: { $ne: 'CANCELLED' },
          expectedReadyAt: { $gte: windowStart, $lt: windowEnd },
        },
      },
      {
        $group: {
          _id: { $dateToString: { date: '$expectedReadyAt', format: '%Y-%m-%d', timezone: IST_ZONE } },
          total: { $sum: 1 },
          toStart: { $sum: { $cond: [{ $eq: ['$status', 'BOOKED'] }, 1, 0] } },
          inProcess: { $sum: { $cond: [{ $in: ['$status', PROCESSING_STATES] }, 1, 0] } },
          ready: { $sum: { $cond: [{ $eq: ['$status', 'READY_AT_STORE'] }, 1, 0] } },
          delivered: { $sum: { $cond: [{ $in: ['$status', DELIVERED_STATES] }, 1, 0] } },
          onHold: { $sum: { $cond: [{ $eq: ['$status', 'ON_HOLD'] }, 1, 0] } },
        },
      },
    ]),
    // Overdue backlog: delivery date before today, still not delivered.
    Order.countDocuments({ ...match, status: NOT_DELIVERED, expectedReadyAt: { $lt: windowStart } } as Record<string, unknown>),
  ]);

  const byDate = new Map(rows.map((r) => [r._id, r]));
  const dayList: DeliveryDay[] = labels.map((date) => {
    const r = byDate.get(date);
    const stages: DeliveryStages = {
      toStart: r?.toStart ?? 0,
      inProcess: r?.inProcess ?? 0,
      ready: r?.ready ?? 0,
      delivered: r?.delivered ?? 0,
      onHold: r?.onHold ?? 0,
    };
    const total = r?.total ?? 0;
    return { date, total, completed: stages.delivered, pending: total - stages.delivered, stages };
  });

  return { days: dayList, overdue: { total: overdueTotal } };
}
