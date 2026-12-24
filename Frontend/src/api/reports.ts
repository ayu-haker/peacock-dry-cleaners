import { api } from './axios';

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
  lastOrderAt: string | null;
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
  /** HQ only — scope to one store. Ignored for store users (pinned to their own). */
  storeId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/** Server-paginated. `signal` lets a caller cancel an in-flight request (AGENTS.md §11). */
export async function getCustomerReport(
  params: CustomerReportParams,
  signal?: AbortSignal,
): Promise<CustomerReportResult> {
  const { data } = await api.get<{ success: boolean } & CustomerReportResult>('/reports/customers', {
    params,
    signal,
  });
  return { customers: data.customers, totals: data.totals, total: data.total, page: data.page, limit: data.limit };
}

// --- Shared ----------------------------------------------------------------

export interface ReportPaging {
  total: number;
  page: number;
  limit: number;
}

/** Download a report export (.xlsx) for the given filters, triggering a save. */
export async function downloadReportFile(path: string, params: object, filename: string): Promise<void> {
  const { data } = await api.get(path, { params, responseType: 'blob' });
  const url = URL.createObjectURL(data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// --- Order report ----------------------------------------------------------

export interface OrderReportRow {
  _id: string;
  orderRef: string;
  createdAt: string;
  expectedReadyAt: string | null;
  storeName: string;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
  pieces: number;
  /** All money in integer paise. */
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
export interface OrderReportParams {
  customerName?: string;
  orderNumber?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}
export interface OrderReportResult extends ReportPaging {
  orders: OrderReportRow[];
  totals: OrderReportTotals;
}
export async function getOrderReport(params: OrderReportParams, signal?: AbortSignal): Promise<OrderReportResult> {
  const { data } = await api.get<{ success: boolean } & OrderReportResult>('/reports/orders', { params, signal });
  return data;
}

// --- Sales / payment report ------------------------------------------------

export interface SalesReportRow {
  orderId: string;
  orderRef: string;
  createdAt: string;
  paymentDate: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  methods: string;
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
export interface SalesReportParams {
  search?: string;
  orderNumber?: string;
  method?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}
export interface SalesReportResult extends ReportPaging {
  rows: SalesReportRow[];
  totals: SalesReportTotals;
}
export async function getSalesReport(params: SalesReportParams, signal?: AbortSignal): Promise<SalesReportResult> {
  const { data } = await api.get<{ success: boolean } & SalesReportResult>('/reports/sales', { params, signal });
  return data;
}

// --- Delivery report -------------------------------------------------------

export interface DeliveryReportRow {
  orderId: string;
  orderRef: string;
  createdAt: string;
  deliveredAt: string | null;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
  pcsDelivered: number;
  pcsBalance: number;
}
export interface DeliveryReportParams {
  search?: string;
  orderNumber?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}
export interface DeliveryReportResult extends ReportPaging {
  rows: DeliveryReportRow[];
  totals: { pcsDelivered: number };
}
export async function getDeliveryReport(params: DeliveryReportParams, signal?: AbortSignal): Promise<DeliveryReportResult> {
  const { data } = await api.get<{ success: boolean } & DeliveryReportResult>('/reports/delivery', { params, signal });
  return data;
}

// --- Pending amount report -------------------------------------------------

export interface PendingReportRow {
  customerId: string;
  storeId: string;
  customerName: string;
  customerPhone: string;
  orders: number;
  due: number;
}
export interface PendingReportParams {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}
export interface PendingReportResult extends ReportPaging {
  rows: PendingReportRow[];
  totals: { due: number; customers: number };
}
export async function getPendingReport(params: PendingReportParams, signal?: AbortSignal): Promise<PendingReportResult> {
  const { data } = await api.get<{ success: boolean } & PendingReportResult>('/reports/pending', { params, signal });
  return data;
}
