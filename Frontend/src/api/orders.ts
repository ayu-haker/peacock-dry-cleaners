import { api } from './axios';
import type { Customer } from './customers';
import { invalidateCache } from '../lib/cache';

export type OrderStatus =
  | 'BOOKED'
  | 'SENT_TO_HQ'
  | 'RECEIVED_AT_HQ'
  | 'IN_PROCESS'
  | 'QC'
  | 'DISPATCHED_TO_STORE'
  | 'READY_AT_STORE'
  | 'DELIVERED'
  | 'CLOSED'
  | 'ON_HOLD'
  | 'CANCELLED';

export type GarmentCondition = 'ok' | 'missing' | 'damaged';

export type OrderPaymentStatus = 'unpaid' | 'partial' | 'paid';

/** Mirrors backend ORDER_BUCKETS — the stages an owner thinks in. */
export type OrderBucket = 'new' | 'processing' | 'ready' | 'delivered' | 'onHold';

export interface OrderBucketCounts {
  new: number;
  processing: number;
  ready: number;
  delivered: number;
  onHold: number;
  all: number;
  /** Delivered/closed but still carrying a balance. */
  unpaid: number;
}

export interface OrderLine {
  _id: string;
  priceListItemId: string | null;
  /** per-piece garment lines: the chosen size/variant, so an edit can reopen it exactly. */
  variantId?: string | null;
  description: string;
  /** Snapshotted at order time — the workflow this garment needs, e.g. "laundry". */
  service: string | null;
  /** Snapshotted category name, e.g. "Wash & Iron". */
  categoryName: string | null;
  /** 1-based position of this garment within the order (the "3" in "3/6"); null for charge lines. */
  garmentSeq: number | null;
  /** Per-store lifetime counter printed as "Cn." on the label; null for charge lines. */
  continuousNumber: number | null;
  /** The only thing encoded in the barcode itself: {storeCode}/{FY}/{orderSeq}-{garmentSeq}. */
  barcodeValue: string | null;
  qty: number;
  /** Paise. */
  unitPrice: number;
  sacCode: string;
  gstRate: number;
  /** Paise. */
  lineTotal: number;
  /** Per-kg charge lines only: the billed weight. null otherwise. */
  weightKg?: number | null;
  /** 'item' = a garment tag (barcode); 'charge' = the per-kg weight fee. */
  lineType?: 'item' | 'charge';
  /** Add-on charge lines only: the garment the extra is for; null = whole order. */
  addonForItem?: string | null;
  /** Per-piece garment lines: physical pieces this item is (a "2 Pc Suit" = 2). Default 1. */
  pieceCount?: number;
  /** This physical piece's name within a named set (e.g. "Choli"); null if unnamed. */
  pieceLabel?: string | null;
  /** Missing/damaged workflow — garment lines only. */
  condition?: GarmentCondition;
  conditionNote?: string | null;
}

export interface Order {
  _id: string;
  storeId: string;
  customerId: string;
  orderRef: string;
  fyLabel: string;
  seq: number;
  status: OrderStatus;
  statusHistory?: Array<{ status: OrderStatus; at: string; count?: number | null; note?: string | null }>;
  lines: OrderLine[];
  subtotal?: number;
  discount?: number;
  discountPct?: number;
  discountReason?: string | null;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  paymentStatus: OrderPaymentStatus;
  amountPaid: number;
  expectedReadyAt: string | null;
  /** How many times the order was edited while BOOKED. */
  revisionCount?: number;
  notes: string | null;
  createdAt: string;
}

export interface OrderStore {
  _id: string;
  name: string;
  code: string;
  gstin: string | null;
  phone: string;
  dialCode?: string;
  address: { line1: string; line2?: string; city: string; state: string; pincode: string };
}

export interface CreateOrderGarmentInput {
  typeName: string;
  qty: number;
}

export interface CreateOrderLineInput {
  priceListItemId: string;
  /** per-piece: which size/variant (defaults to the item's first). */
  variantId?: string;
  /** per-piece: number of garments. */
  qty?: number;
  /** per-kg: billed weight. */
  weightKg?: number;
  /** per-kg: individual garments to barcode (no per-garment price). */
  garments?: CreateOrderGarmentInput[];
}

export interface CreateOrderAddonInput {
  name: string;
  /** Integer paise. */
  pricePaise: number;
  /** Optional garment this add-on is for (e.g. "Shirt"); omitted = whole order. */
  forItem?: string;
}

export interface CreateOrderInput {
  customerId: string;
  lines: CreateOrderLineInput[];
  /** Extra chargeable add-ons (stain/defect handling, express care). */
  addons?: CreateOrderAddonInput[];
  /** Discount as a percent of subtotal (capped per store). */
  discountPct?: number;
  /** Discount as a flat rupee amount (alternative to discountPct). */
  discountAmount?: number;
  discountReason?: string;
  /** Rupees. */
  advanceAmount?: number;
  advanceMethod?: 'cash' | 'upi';
  /** ISO date string. */
  expectedReadyAt?: string;
  notes?: string;
}

export async function createOrder(input: CreateOrderInput, idempotencyKey?: string): Promise<Order> {
  const { data } = await api.post<{ success: boolean; order: Order }>('/orders', input, {
    headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
  });
  invalidateCache('orders:');
  return data.order;
}

export interface OrderDetail {
  order: Order;
  customer: Customer;
  store: OrderStore;
  /** Statuses THIS user may move the order to (role-aware, from the server). */
  allowedTransitions: OrderStatus[];
  /** HMAC token for the public bill link (`/bill/:id?t=...`) in the WhatsApp message. */
  billToken: string;
}

export async function getOrder(id: string): Promise<OrderDetail> {
  const { data } = await api.get<{ success: boolean; order: Order; customer: Customer; store: OrderStore; allowedTransitions: OrderStatus[]; billToken: string }>(
    `/orders/${id}`,
  );
  return {
    order: data.order,
    customer: data.customer,
    store: data.store,
    allowedTransitions: data.allowedTransitions ?? [],
    billToken: data.billToken ?? '',
  };
}

export interface PublicBill {
  order: Order;
  customer: Customer;
  store: OrderStore;
  challanNo: string;
}

/** Public (no session) — fetch a customer's bill via the tokenized link. */
export async function getPublicBill(orderId: string, token: string): Promise<PublicBill> {
  const { data } = await api.get<{ success: boolean } & PublicBill>(
    `/public/orders/${orderId}/bill`,
    { params: { t: token } },
  );
  return { order: data.order, customer: data.customer, store: data.store, challanNo: data.challanNo };
}

/** Logs a garment label print/reprint to the audit trail (AGENTS.md §5). Omit lineIds to print every garment in the order. */
export async function printLabels(orderId: string, lineIds?: string[]): Promise<void> {
  await api.post(`/orders/${orderId}/print-labels`, { lineIds });
}

export interface OrderReportRow {
  _id: string;
  orderRef: string;
  challanNo: string;
  createdAt: string;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  expectedReadyAt: string | null;
  storeId: string;
  storeName: string;
  storeCode: string;
  customerId: string;
  customerCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  pieces: number;
  /** Paise. No discount system yet, so gross === net. */
  grossAmount: number;
  discount: number;
  netAmount: number;
  paid: number;
  balance: number;
}

export interface OrderReportTotals {
  pieces: number;
  grossAmount: number;
  discount: number;
  netAmount: number;
  paid: number;
  balance: number;
}

export interface ListOrdersParams {
  /** HQ only — scope the report to one store. Ignored for store users (pinned to their own). */
  storeId?: string;
  customerId?: string;
  customerName?: string;
  /** "All" search box — matches customer name OR challan in one field. */
  q?: string;
  customerCode?: string;
  orderNumber?: string;
  /** Challan number, e.g. "NL02-9" or just "9". */
  challan?: string;
  /** Order total in rupees. */
  amount?: number;
  status?: OrderStatus;
  /** Delivery-plan drill-down: orders due on this IST day (yyyy-mm-dd). */
  dueOn?: string;
  /** Delivery-plan drill-down: the overdue backlog (past due, not delivered). */
  overdue?: boolean;
  /** Operational grouping — takes precedence over activeOnly. */
  bucket?: OrderBucket;
  /** Work-queue shortcut: everything not yet delivered/closed/cancelled. */
  activeOnly?: boolean;
  /** ISO date (yyyy-mm-dd), inclusive. */
  dateFrom?: string;
  /** ISO date (yyyy-mm-dd), inclusive. */
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface ListOrdersResult {
  orders: OrderReportRow[];
  totals: OrderReportTotals;
  total: number;
  page: number;
  limit: number;
}

/**
 * Powers the work queue (Orders), the customer detail page's order history,
 * and the Reports screens. `signal` lets a caller cancel an in-flight
 * request when filters change or the component unmounts (AGENTS.md §11).
 */
export async function listOrders(params: ListOrdersParams, signal?: AbortSignal): Promise<ListOrdersResult> {
  const { data } = await api.get<{ success: boolean } & ListOrdersResult>('/orders', { params, signal });
  return data;
}

/** Order counts per operational bucket — drives the tracking tabs' badges. */
export async function getBucketCounts(storeId?: string, signal?: AbortSignal): Promise<OrderBucketCounts> {
  const { data } = await api.get<{ success: boolean; counts: OrderBucketCounts }>('/orders/counts', {
    params: { storeId },
    signal,
  });
  return data.counts;
}

/** Advance an order to a new status (server validates the transition). Returns the updated order. */
export async function advanceStatus(
  orderId: string,
  toStatus: OrderStatus,
  opts?: { count?: number; note?: string },
): Promise<Order> {
  const { data } = await api.post<{ success: boolean; order: Order }>(`/orders/${orderId}/status`, {
    toStatus,
    count: opts?.count,
    note: opts?.note,
  });
  invalidateCache('orders:');
  return data.order;
}

export interface BulkStatusResult {
  /** Order ids that moved. */
  updated: string[];
  /** Orders that couldn't move, with the reason. */
  failed: { id: string; error: string }[];
}

/** Advances many orders to the same status in one call (partial success allowed). */
export async function bulkAdvanceStatus(orderIds: string[], toStatus: OrderStatus): Promise<BulkStatusResult> {
  const { data } = await api.post<{ success: boolean } & BulkStatusResult>('/orders/bulk/status', {
    orderIds,
    toStatus,
  });
  invalidateCache('orders:');
  return { updated: data.updated, failed: data.failed };
}

/** Full edit of a BOOKED order (same body as create, minus customerId). Server recomputes totals + tags. */
export async function editOrder(orderId: string, input: Omit<CreateOrderInput, 'customerId'>): Promise<Order> {
  const { data } = await api.patch<{ success: boolean; order: Order }>(`/orders/${orderId}/edit`, input);
  invalidateCache('orders:');
  return data.order;
}

/** Audited correction of a wrong status (managers/HQ only). Not bound by the transition graph. */
export async function correctStatus(orderId: string, toStatus: OrderStatus, reason: string): Promise<Order> {
  const { data } = await api.post<{ success: boolean; order: Order }>(`/orders/${orderId}/correct-status`, {
    toStatus,
    reason,
  });
  invalidateCache('orders:');
  return data.order;
}

/** Flag specific garments as missing/damaged (or clear back to ok). */
export async function markGarmentCondition(
  orderId: string,
  lineIds: string[],
  condition: GarmentCondition,
  note?: string,
): Promise<Order> {
  const { data } = await api.post<{ success: boolean; order: Order }>(`/orders/${orderId}/garments/condition`, {
    lineIds,
    condition,
    note,
  });
  invalidateCache('orders:');
  return data.order;
}

/** Collect a payment against an order's balance. */
export async function recordPayment(
  orderId: string,
  amount: number,
  method: 'cash' | 'upi' | 'wallet',
  idempotencyKey?: string,
  roundOff?: boolean,
): Promise<Order> {
  const { data } = await api.post<{ success: boolean; order: Order }>(
    `/orders/${orderId}/payments`,
    { amount, method, roundOff },
    { headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined },
  );
  invalidateCache('orders:');
  return data.order;
}

export type ScanOp = 'receive' | 'dispatch' | 'auto';

export interface ScanResult {
  op: ScanOp;
  barcode: string;
  orderId: string;
  orderRef: string;
  /** {storeCode}-{orderSeq}, e.g. NL03-1. */
  challanNo: string;
  storeName: string;
  customerName: string;
  garmentLabel: string;
  garmentSeq: number;
  expected: number;
  scanned: number;
  remaining: number;
  complete: boolean;
  status: string;
  /** true = this garment was already scanned for this op; it was skipped, nothing changed. */
  duplicate: boolean;
}

/** Record one barcode scan (Receive at HQ / Dispatch). Backend is the source of truth for counts. */
export async function scanGarment(op: ScanOp, barcode: string): Promise<ScanResult> {
  const { data } = await api.post<{ success: boolean } & ScanResult>('/orders/scan', { op, barcode });
  invalidateCache('orders:');
  return data;
}
