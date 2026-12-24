import { Types, type QueryFilter } from 'mongoose';
import { escapeRegExp } from '../../utils/regex';
import { Customer, type CustomerDoc } from '../customers/customers.model';
import { Order } from '../orders/orders.model';
import { Payment } from '../payments/payments.model';

export interface CustomerReportRow {
  customerId: string;
  customerCode: string;
  customerName: string;
  phone: string;
  orderCount: number;
  pieces: number;
  /** All money in integer paise. */
  gross: number;
  paid: number;
  balance: number;
  lastOrderAt: Date | null;
  /** Orders still in the shop (not delivered/closed/cancelled). */
  activeOrders: number;
}

export interface CustomerReportTotals {
  customers: number;
  orderCount: number;
  pieces: number;
  gross: number;
  paid: number;
  balance: number;
}

export interface CustomerReportResult {
  customers: CustomerReportRow[];
  totals: CustomerReportTotals;
  total: number;
  page: number;
  limit: number;
}

export interface CustomerReportParams {
  search?: string;
  page?: number;
  limit?: number;
}

const ACTIVE_STATUSES = ['BOOKED', 'SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE', 'READY_AT_STORE', 'ON_HOLD'];

// Cancelled orders are excluded from money totals (we never earned it). The
// order still counts toward orderCount/pieces so the customer's history is
// intact — only gross/paid/balance drop it. (AGENTS.md §16.12.)
const NOT_CANCELLED = { $ne: ['$status', 'CANCELLED'] };

interface RawCustomerAgg {
  _id: Types.ObjectId;
  orderCount: number;
  pieces: number;
  gross: number;
  paid: number;
  lastOrderAt: Date;
  activeOrders: number;
}

interface FacetResult {
  rows: RawCustomerAgg[];
  totalCount: Array<{ n: number }>;
  grandTotals: Array<{ orderCount: number; pieces: number; gross: number; paid: number }>;
}

/**
 * One row per customer who has ordered at the store(s) in scope — the middle
 * level of HQ's drill-down (Stores → this list → one customer's orders).
 *
 * Paginated at the database, not in memory: a $facet returns the page's rows,
 * the full match count, and the grand totals in a single round trip, so the
 * totals row stays correct across pages without ever loading every customer
 * (AGENTS.md §11: paginate server-side and clamp the limit).
 */
export async function getCustomerReport(
  storeFilter: Record<string, unknown>,
  params: CustomerReportParams = {},
): Promise<CustomerReportResult> {
  const page = Math.max(params.page ?? 1, 1);
  const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);

  // aggregate()'s $match skips Mongoose's string -> ObjectId casting.
  const match: Record<string, unknown> = {};
  if ('storeId' in storeFilter) {
    match.storeId = new Types.ObjectId(storeFilter.storeId as string);
  }

  // Resolve the search against the Customer collection first (it owns
  // name/code/phone and has them indexed), then constrain the order
  // aggregation to those ids — far cheaper than aggregating every customer
  // and filtering the result set in JS.
  if (params.search) {
    const pattern = new RegExp(escapeRegExp(params.search), 'i');
    const searchFilter: QueryFilter<CustomerDoc> = {
      ...('storeId' in match ? { storeId: match.storeId as Types.ObjectId } : {}),
      $or: [{ name: pattern }, { customerCode: pattern }, { phone: pattern }],
    };
    const matches = await Customer.find(searchFilter).select('_id').limit(500);
    match.customerId = { $in: matches.map((c) => c._id) };
  }

  const [facet] = await Order.aggregate<FacetResult>([
    { $match: match },
    {
      $group: {
        _id: '$customerId',
        orderCount: { $sum: 1 },
        pieces: {
          $sum: { $size: { $filter: { input: '$lines', as: 'l', cond: { $eq: ['$$l.lineType', 'item'] } } } },
        },
        gross: { $sum: { $cond: [NOT_CANCELLED, '$total', 0] } },
        paid: { $sum: { $cond: [NOT_CANCELLED, '$amountPaid', 0] } },
        lastOrderAt: { $max: '$createdAt' },
        activeOrders: { $sum: { $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0] } },
      },
    },
    {
      $facet: {
        rows: [{ $sort: { lastOrderAt: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
        totalCount: [{ $count: 'n' }],
        grandTotals: [
          {
            $group: {
              _id: null,
              orderCount: { $sum: '$orderCount' },
              pieces: { $sum: '$pieces' },
              gross: { $sum: '$gross' },
              paid: { $sum: '$paid' },
            },
          },
        ],
      },
    },
  ]);

  const rows = facet?.rows ?? [];
  const total = facet?.totalCount?.[0]?.n ?? 0;
  const grand = facet?.grandTotals?.[0];

  // Only the current page's customers are hydrated — bounded by `limit`.
  const customers = await Customer.find({ _id: { $in: rows.map((r) => r._id) } });
  const customerById = new Map(customers.map((c) => [c._id.toString(), c]));

  const mapped: CustomerReportRow[] = rows.map((r) => {
    const customer = customerById.get(r._id.toString());
    return {
      customerId: r._id.toString(),
      customerCode: customer?.customerCode ?? '—',
      customerName: customer?.name ?? 'Unknown',
      phone: customer?.phone ?? '',
      orderCount: r.orderCount,
      pieces: r.pieces,
      gross: r.gross,
      paid: r.paid,
      balance: r.gross - r.paid,
      lastOrderAt: r.lastOrderAt ?? null,
      activeOrders: r.activeOrders,
    };
  });

  return {
    customers: mapped,
    totals: {
      customers: total,
      orderCount: grand?.orderCount ?? 0,
      pieces: grand?.pieces ?? 0,
      gross: grand?.gross ?? 0,
      paid: grand?.paid ?? 0,
      balance: (grand?.gross ?? 0) - (grand?.paid ?? 0),
    },
    total,
    page,
    limit,
  };
}

// ---------------------------------------------------------------------------
// Shared helpers for the date-ranged reports (Sales / Delivery / Pending).
// ---------------------------------------------------------------------------

/** Inclusive date-range match on `field`; `to` extends to the end of that day. */
function dateRangeMatch(field: string, from?: string, to?: string): Record<string, unknown> | null {
  if (!from && !to) return null;
  const range: Record<string, Date> = {};
  if (from) range.$gte = new Date(from);
  if (to) range.$lte = new Date(new Date(to).getTime() + 24 * 60 * 60 * 1000 - 1);
  return { [field]: range };
}

/** The ObjectId for the store in scope, or null for HQ (all stores). */
function scopedStoreId(storeFilter: Record<string, unknown>): Types.ObjectId | null {
  return 'storeId' in storeFilter ? new Types.ObjectId(storeFilter.storeId as string) : null;
}

/** Customer ids matching a free-text search within the store scope (bounded). */
async function searchCustomerIds(storeId: Types.ObjectId | null, search: string): Promise<Types.ObjectId[]> {
  const pattern = new RegExp(escapeRegExp(search), 'i');
  const filter: Record<string, unknown> = { $or: [{ name: pattern }, { customerCode: pattern }, { phone: pattern }] };
  if (storeId) filter.storeId = storeId;
  const rows = await Customer.find(filter).select('_id').limit(2000);
  return rows.map((r) => r._id);
}

interface AggCustomer {
  name?: string;
  phone?: string;
  address?: string | null;
  city?: string | null;
}
const customerAddress = (c?: AggCustomer): string => (c ? [c.address, c.city].filter(Boolean).join(', ') : '');

// =====================================================================
// Sales / Payment report — one row per order paid within the date range.
// =====================================================================

export interface SalesReportParams {
  search?: string;
  orderNumber?: string;
  /** cash | upi | wallet */
  method?: string;
  /** Payment date (collectedAt), inclusive. */
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface SalesReportRow {
  orderId: string;
  orderRef: string;
  createdAt: Date;
  paymentDate: Date;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  /** Distinct payment methods used, joined for display. */
  methods: string;
  /** All money in integer paise. */
  gross: number;
  advance: number;
  paid: number;
  refund: number;
  balance: number;
}

export interface SalesReportTotals {
  gross: number;
  advance: number;
  paid: number;
  refund: number;
  balance: number;
}

export interface SalesReportResult {
  rows: SalesReportRow[];
  totals: SalesReportTotals;
  total: number;
  page: number;
  limit: number;
}

interface SalesFacet {
  rows: Array<{
    _id: Types.ObjectId;
    paymentDate: Date;
    paid: number;
    advance: number;
    refund: number;
    methods: string[];
    order: { orderRef: string; createdAt: Date; total: number; amountPaid: number };
    customer?: AggCustomer;
  }>;
  count: Array<{ n: number }>;
  totals: Array<{ gross: number; amountPaid: number; advance: number; paid: number; refund: number }>;
}

export async function getSalesReport(
  storeFilter: Record<string, unknown>,
  params: SalesReportParams = {},
): Promise<SalesReportResult> {
  const page = Math.max(params.page ?? 1, 1);
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 1000);
  const storeId = scopedStoreId(storeFilter);

  const payMatch: Record<string, unknown> = {};
  if (storeId) payMatch.storeId = storeId;
  const dr = dateRangeMatch('collectedAt', params.dateFrom, params.dateTo);
  if (dr) Object.assign(payMatch, dr);
  if (params.method) payMatch.method = params.method;

  // Pre-resolve an order-id constraint from orderNumber / customer search so we
  // filter payments on indexed ids rather than scanning after the $lookup.
  if (params.orderNumber || params.search) {
    const orderMatch: Record<string, unknown> = {};
    if (storeId) orderMatch.storeId = storeId;
    if (params.orderNumber) orderMatch.orderRef = new RegExp(escapeRegExp(params.orderNumber), 'i');
    if (params.search) orderMatch.customerId = { $in: await searchCustomerIds(storeId, params.search) };
    const orders = await Order.find(orderMatch).select('_id').limit(20000);
    if (orders.length === 0) {
      return { rows: [], totals: { gross: 0, advance: 0, paid: 0, refund: 0, balance: 0 }, total: 0, page, limit };
    }
    payMatch.orderId = { $in: orders.map((o) => o._id) };
  }

  const [facet] = await Payment.aggregate<SalesFacet>([
    { $match: payMatch },
    {
      $group: {
        _id: '$orderId',
        paymentDate: { $max: '$collectedAt' },
        paid: { $sum: { $cond: [{ $eq: ['$type', 'payment'] }, '$amount', 0] } },
        advance: { $sum: { $cond: [{ $eq: ['$type', 'advance'] }, '$amount', 0] } },
        refund: { $sum: { $cond: [{ $eq: ['$type', 'refund'] }, '$amount', 0] } },
        methods: { $addToSet: '$method' },
      },
    },
    // One order join per matched order (bounded by #orders paid in range).
    { $lookup: { from: 'orders', localField: '_id', foreignField: '_id', as: 'order' } },
    { $unwind: '$order' },
    {
      $facet: {
        rows: [
          { $sort: { paymentDate: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $lookup: { from: 'customers', localField: 'order.customerId', foreignField: '_id', as: 'customer' } },
          { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
        ],
        count: [{ $count: 'n' }],
        totals: [
          {
            $group: {
              _id: null,
              gross: { $sum: '$order.total' },
              amountPaid: { $sum: '$order.amountPaid' },
              advance: { $sum: '$advance' },
              paid: { $sum: '$paid' },
              refund: { $sum: '$refund' },
            },
          },
        ],
      },
    },
  ]);

  const rawRows = facet?.rows ?? [];
  const total = facet?.count?.[0]?.n ?? 0;
  const t = facet?.totals?.[0];

  const rows: SalesReportRow[] = rawRows.map((r) => ({
    orderId: r._id.toString(),
    orderRef: r.order.orderRef,
    createdAt: r.order.createdAt,
    paymentDate: r.paymentDate,
    customerName: r.customer?.name ?? 'Unknown',
    customerPhone: r.customer?.phone ?? '',
    customerAddress: customerAddress(r.customer),
    methods: (r.methods ?? []).join(', '),
    gross: r.order.total,
    advance: r.advance,
    paid: r.paid,
    refund: r.refund,
    balance: r.order.total - r.order.amountPaid,
  }));

  return {
    rows,
    totals: {
      gross: t?.gross ?? 0,
      advance: t?.advance ?? 0,
      paid: t?.paid ?? 0,
      refund: t?.refund ?? 0,
      balance: (t?.gross ?? 0) - (t?.amountPaid ?? 0),
    },
    total,
    page,
    limit,
  };
}

// =====================================================================
// Delivery report — orders delivered within the date range. Stores deliver
// whole orders (no partial-piece delivery), so Pcs Balance is always 0.
// =====================================================================

export interface DeliveryReportParams {
  search?: string;
  orderNumber?: string;
  /** Delivery date, inclusive. */
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface DeliveryReportRow {
  orderId: string;
  orderRef: string;
  createdAt: Date;
  deliveredAt: Date | null;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
  pcsDelivered: number;
  pcsBalance: number;
}

export interface DeliveryReportResult {
  rows: DeliveryReportRow[];
  totals: { pcsDelivered: number };
  total: number;
  page: number;
  limit: number;
}

interface DeliveryFacet {
  rows: Array<{
    _id: Types.ObjectId;
    orderRef: string;
    createdAt: Date;
    deliveredAt: Date | null;
    pcs: number;
    customer?: AggCustomer;
  }>;
  count: Array<{ n: number }>;
  totals: Array<{ pcs: number }>;
}

export async function getDeliveryReport(
  storeFilter: Record<string, unknown>,
  params: DeliveryReportParams = {},
): Promise<DeliveryReportResult> {
  const page = Math.max(params.page ?? 1, 1);
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 1000);
  const storeId = scopedStoreId(storeFilter);

  const match: Record<string, unknown> = { status: { $in: ['DELIVERED', 'CLOSED'] } };
  if (storeId) match.storeId = storeId;
  if (params.orderNumber) match.orderRef = new RegExp(escapeRegExp(params.orderNumber), 'i');
  if (params.search) {
    const ids = await searchCustomerIds(storeId, params.search);
    if (ids.length === 0) return { rows: [], totals: { pcsDelivered: 0 }, total: 0, page, limit };
    match.customerId = { $in: ids };
  }

  const dr = dateRangeMatch('deliveredAt', params.dateFrom, params.dateTo);

  const [facet] = await Order.aggregate<DeliveryFacet>([
    { $match: match },
    {
      $addFields: {
        deliveredAt: {
          $max: {
            $map: {
              input: { $filter: { input: '$statusHistory', as: 'h', cond: { $eq: ['$$h.status', 'DELIVERED'] } } },
              as: 'h',
              in: '$$h.at',
            },
          },
        },
        pcs: { $size: { $filter: { input: '$lines', as: 'l', cond: { $eq: ['$$l.lineType', 'item'] } } } },
      },
    },
    ...(dr ? [{ $match: dr }] : []),
    {
      $facet: {
        rows: [
          { $sort: { deliveredAt: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $lookup: { from: 'customers', localField: 'customerId', foreignField: '_id', as: 'customer' } },
          { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
          { $project: { orderRef: 1, createdAt: 1, deliveredAt: 1, pcs: 1, customer: 1 } },
        ],
        count: [{ $count: 'n' }],
        totals: [{ $group: { _id: null, pcs: { $sum: '$pcs' } } }],
      },
    },
  ]);

  const rows: DeliveryReportRow[] = (facet?.rows ?? []).map((r) => ({
    orderId: r._id.toString(),
    orderRef: r.orderRef,
    createdAt: r.createdAt,
    deliveredAt: r.deliveredAt ?? null,
    customerName: r.customer?.name ?? 'Unknown',
    customerAddress: customerAddress(r.customer),
    customerPhone: r.customer?.phone ?? '',
    pcsDelivered: r.pcs,
    pcsBalance: 0,
  }));

  return {
    rows,
    totals: { pcsDelivered: facet?.totals?.[0]?.pcs ?? 0 },
    total: facet?.count?.[0]?.n ?? 0,
    page,
    limit,
  };
}

// =====================================================================
// Pending amount report — customers with an outstanding balance, over an
// order-date range. One row per customer, with their total due.
// =====================================================================

export interface PendingReportParams {
  search?: string;
  /** Order date, inclusive. */
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface PendingReportRow {
  customerId: string;
  storeId: string;
  customerName: string;
  customerPhone: string;
  orders: number;
  /** Total due in integer paise. */
  due: number;
}

export interface PendingReportResult {
  rows: PendingReportRow[];
  totals: { due: number; customers: number };
  total: number;
  page: number;
  limit: number;
}

interface PendingFacet {
  rows: Array<{
    _id: Types.ObjectId;
    storeId: Types.ObjectId;
    due: number;
    orders: number;
    customer?: AggCustomer;
  }>;
  count: Array<{ n: number }>;
  totals: Array<{ due: number }>;
}

export async function getPendingReport(
  storeFilter: Record<string, unknown>,
  params: PendingReportParams = {},
): Promise<PendingReportResult> {
  const page = Math.max(params.page ?? 1, 1);
  const limit = Math.min(Math.max(params.limit ?? 30, 1), 1000);
  const storeId = scopedStoreId(storeFilter);

  const match: Record<string, unknown> = { status: { $ne: 'CANCELLED' } };
  if (storeId) match.storeId = storeId;
  const dr = dateRangeMatch('createdAt', params.dateFrom, params.dateTo);
  if (dr) Object.assign(match, dr);
  if (params.search) {
    const ids = await searchCustomerIds(storeId, params.search);
    if (ids.length === 0) return { rows: [], totals: { due: 0, customers: 0 }, total: 0, page, limit };
    match.customerId = { $in: ids };
  }

  const [facet] = await Order.aggregate<PendingFacet>([
    { $match: match },
    {
      $group: {
        _id: '$customerId',
        storeId: { $first: '$storeId' },
        due: { $sum: { $subtract: ['$total', '$amountPaid'] } },
        orders: { $sum: 1 },
      },
    },
    { $match: { due: { $gt: 0 } } },
    {
      $facet: {
        rows: [
          { $sort: { due: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'customer' } },
          { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
        ],
        count: [{ $count: 'n' }],
        totals: [{ $group: { _id: null, due: { $sum: '$due' } } }],
      },
    },
  ]);

  const total = facet?.count?.[0]?.n ?? 0;
  const rows: PendingReportRow[] = (facet?.rows ?? []).map((r) => ({
    customerId: r._id.toString(),
    storeId: r.storeId.toString(),
    customerName: r.customer?.name ?? 'Unknown',
    customerPhone: r.customer?.phone ?? '',
    orders: r.orders,
    due: r.due,
  }));

  return { rows, totals: { due: facet?.totals?.[0]?.due ?? 0, customers: total }, total, page, limit };
}
