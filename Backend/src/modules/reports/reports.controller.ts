import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { narrowStoreFilter } from '../../utils/storeFilter';
import { toIst } from '../../utils/datetime';
import { streamReportXlsx, type XlsxColumn } from '../../utils/xlsx';
import { listOrders, type ListOrdersParams } from '../orders/orders.service';
import * as reportsService from './reports.service';

const istDateTime = (d?: Date | null) => (d ? toIst(d).toFormat('dd-MM-yyyy hh:mm a') : '');
const istDate = (d?: Date | null) => (d ? toIst(d).toFormat('dd-MM-yyyy') : '');

export const customerReportHandler = asyncHandler(async (req: Request, res: Response) => {
  const { storeId, search, page, limit } = req.query as {
    storeId?: string;
    search?: string;
    page?: number;
    limit?: number;
  };
  const filter = narrowStoreFilter(req, storeId);
  const result = await reportsService.getCustomerReport(filter, { search, page, limit });
  res.json({ success: true, ...result });
});

// --- Order report -----------------------------------------------------------

function orderParams(req: Request): ListOrdersParams {
  const { customerName, orderNumber, dateFrom, dateTo, page, limit } = req.query as Record<string, string | undefined>;
  return {
    customerName,
    orderNumber,
    dateFrom,
    dateTo,
    page: page ? Number(page) : undefined,
    limit: limit ? Number(limit) : undefined,
  };
}

export const orderReportHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await listOrders(req.storeFilter ?? {}, orderParams(req));
  res.json({ success: true, ...result });
});

export const orderReportExportHandler = asyncHandler(async (req: Request, res: Response) => {
  const filter = req.storeFilter ?? {};
  const params = orderParams(req);
  const columns: XlsxColumn[] = [
    { header: 'Order Date', key: 'orderDate', width: 20 },
    { header: 'Order No', key: 'orderNo', width: 16 },
    { header: 'Name', key: 'name', width: 22 },
    { header: 'Address', key: 'address', width: 22 },
    { header: 'Phone', key: 'phone', width: 14 },
    { header: 'Due Date', key: 'dueDate', width: 14 },
    { header: 'Pcs', key: 'pcs', width: 8 },
    { header: 'Gross Amount', key: 'gross', money: true },
    { header: 'Discount', key: 'discount', money: true },
    { header: 'Net Amount', key: 'net', money: true },
    { header: 'Paid', key: 'paid', money: true },
    { header: 'Balance', key: 'balance', money: true },
  ];
  const head = await listOrders(filter, { ...params, page: 1, limit: 1 });
  await streamReportXlsx(res, {
    filename: 'order-report.xlsx',
    sheetName: 'Order Report',
    columns,
    totalsRow: {
      name: 'TOTAL',
      pcs: head.totals.pieces,
      gross: head.totals.grossAmount,
      discount: head.totals.discount,
      net: head.totals.netAmount,
      paid: head.totals.paid,
      balance: head.totals.balance,
    },
    fetchPage: async (page, limit) => {
      const r = await listOrders(filter, { ...params, page, limit });
      return {
        total: r.total,
        rows: r.orders.map((o) => ({
          orderDate: istDateTime(o.createdAt),
          orderNo: o.orderRef,
          name: o.customerName,
          address: o.customerAddress,
          phone: o.customerPhone,
          dueDate: istDate(o.expectedReadyAt),
          pcs: o.pieces,
          gross: o.grossAmount,
          discount: o.discount,
          net: o.netAmount,
          paid: o.paid,
          balance: o.balance,
        })),
      };
    },
  });
});

// --- Sales / payment report -------------------------------------------------

function salesParams(req: Request): reportsService.SalesReportParams {
  const { search, orderNumber, method, dateFrom, dateTo, page, limit } = req.query as Record<string, string | undefined>;
  return { search, orderNumber, method, dateFrom, dateTo, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined };
}

export const salesReportHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await reportsService.getSalesReport(req.storeFilter ?? {}, salesParams(req));
  res.json({ success: true, ...result });
});

export const salesReportExportHandler = asyncHandler(async (req: Request, res: Response) => {
  const filter = req.storeFilter ?? {};
  const params = salesParams(req);
  const columns: XlsxColumn[] = [
    { header: 'Order Date', key: 'orderDate', width: 20 },
    { header: 'Payment Date', key: 'paymentDate', width: 20 },
    { header: 'Order No', key: 'orderNo', width: 16 },
    { header: 'Customer Name', key: 'name', width: 22 },
    { header: 'Customer Address', key: 'address', width: 22 },
    { header: 'Mobile No', key: 'phone', width: 14 },
    { header: 'Gross Amount', key: 'gross', money: true },
    { header: 'Advance Amount', key: 'advance', money: true },
    { header: 'Paid', key: 'paid', money: true },
    { header: 'Refund', key: 'refund', money: true },
    { header: 'Balance', key: 'balance', money: true },
    { header: 'Payment Mode', key: 'mode', width: 16 },
  ];
  const head = await reportsService.getSalesReport(filter, { ...params, page: 1, limit: 1 });
  await streamReportXlsx(res, {
    filename: 'sales-report.xlsx',
    sheetName: 'Sales Report',
    columns,
    totalsRow: {
      name: 'TOTAL',
      gross: head.totals.gross,
      advance: head.totals.advance,
      paid: head.totals.paid,
      refund: head.totals.refund,
      balance: head.totals.balance,
    },
    fetchPage: async (page, limit) => {
      const r = await reportsService.getSalesReport(filter, { ...params, page, limit });
      return {
        total: r.total,
        rows: r.rows.map((o) => ({
          orderDate: istDateTime(o.createdAt),
          paymentDate: istDateTime(o.paymentDate),
          orderNo: o.orderRef,
          name: o.customerName,
          address: o.customerAddress,
          phone: o.customerPhone,
          gross: o.gross,
          advance: o.advance,
          paid: o.paid,
          refund: o.refund,
          balance: o.balance,
          mode: o.methods,
        })),
      };
    },
  });
});

// --- Delivery report --------------------------------------------------------

function deliveryParams(req: Request): reportsService.DeliveryReportParams {
  const { search, orderNumber, dateFrom, dateTo, page, limit } = req.query as Record<string, string | undefined>;
  return { search, orderNumber, dateFrom, dateTo, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined };
}

export const deliveryReportHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await reportsService.getDeliveryReport(req.storeFilter ?? {}, deliveryParams(req));
  res.json({ success: true, ...result });
});

export const deliveryReportExportHandler = asyncHandler(async (req: Request, res: Response) => {
  const filter = req.storeFilter ?? {};
  const params = deliveryParams(req);
  const columns: XlsxColumn[] = [
    { header: 'Order Date', key: 'orderDate', width: 20 },
    { header: 'Delivery Date', key: 'deliveryDate', width: 16 },
    { header: 'Order No', key: 'orderNo', width: 16 },
    { header: 'Customer Name', key: 'name', width: 22 },
    { header: 'Customer Address', key: 'address', width: 22 },
    { header: 'Mobile No', key: 'phone', width: 14 },
    { header: 'Pcs Delivered', key: 'pcsDelivered', width: 14 },
    { header: 'Pcs Balance', key: 'pcsBalance', width: 12 },
  ];
  const head = await reportsService.getDeliveryReport(filter, { ...params, page: 1, limit: 1 });
  await streamReportXlsx(res, {
    filename: 'delivery-report.xlsx',
    sheetName: 'Delivery Report',
    columns,
    totalsRow: { name: 'Total', pcsDelivered: head.totals.pcsDelivered },
    fetchPage: async (page, limit) => {
      const r = await reportsService.getDeliveryReport(filter, { ...params, page, limit });
      return {
        total: r.total,
        rows: r.rows.map((o) => ({
          orderDate: istDateTime(o.createdAt),
          deliveryDate: istDate(o.deliveredAt),
          orderNo: o.orderRef,
          name: o.customerName,
          address: o.customerAddress,
          phone: o.customerPhone,
          pcsDelivered: o.pcsDelivered,
          pcsBalance: o.pcsBalance,
        })),
      };
    },
  });
});

// --- Pending amount report --------------------------------------------------

function pendingParams(req: Request): reportsService.PendingReportParams {
  const { search, dateFrom, dateTo, page, limit } = req.query as Record<string, string | undefined>;
  return { search, dateFrom, dateTo, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined };
}

export const pendingReportHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await reportsService.getPendingReport(req.storeFilter ?? {}, pendingParams(req));
  res.json({ success: true, ...result });
});

export const pendingReportExportHandler = asyncHandler(async (req: Request, res: Response) => {
  const filter = req.storeFilter ?? {};
  const params = pendingParams(req);
  const columns: XlsxColumn[] = [
    { header: 'S.No', key: 'sno', width: 8 },
    { header: 'Customer Name', key: 'name', width: 24 },
    { header: 'Mobile', key: 'phone', width: 16 },
    { header: 'Orders', key: 'orders', width: 10 },
    { header: 'Total Due Amount', key: 'due', money: true },
  ];
  const head = await reportsService.getPendingReport(filter, { ...params, page: 1, limit: 1 });
  await streamReportXlsx(res, {
    filename: 'pending-amount-report.xlsx',
    sheetName: 'Pending Amount',
    columns,
    totalsRow: { name: 'TOTAL', due: head.totals.due },
    fetchPage: async (page, limit) => {
      const r = await reportsService.getPendingReport(filter, { ...params, page, limit });
      return {
        total: r.total,
        rows: r.rows.map((o, i) => ({
          sno: (page - 1) * limit + i + 1,
          name: o.customerName,
          phone: o.customerPhone,
          orders: o.orders,
          due: o.due,
        })),
      };
    },
  });
});
