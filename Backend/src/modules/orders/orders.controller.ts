import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError';
import { asyncHandler } from '../../utils/asyncHandler';
import { narrowStoreFilter } from '../../utils/storeFilter';
import { billToken } from '../../utils/billToken';
import * as ordersService from './orders.service';
import type { CreateOrderInput, ListOrdersParams, RecordPaymentInput, ScanOp } from './orders.service';
import type { OrderStatus } from './orders.model';
import { getHqStoreId } from '../stores/stores.service';

export const createOrderHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user!.storeId) {
    throw ApiError.badRequest('Only a store-scoped user can create orders');
  }
  const order = await ordersService.createOrder(req.body as CreateOrderInput, req.user!.storeId, req.user!.id);
  res.status(201).json({ success: true, order });
});

export const listOrdersHandler = asyncHandler(async (req: Request, res: Response) => {
  const params = req.query as unknown as ListOrdersParams & { storeId?: string };
  // HQ can scope the report to one store; store users stay pinned to theirs.
  const filter = narrowStoreFilter(req, params.storeId);
  const result = await ordersService.listOrders(filter, params);
  // Hide amounts from users without view_money (they still manage the orders).
  if (!req.user!.permissions.includes('view_money')) {
    const z = { grossAmount: 0, discount: 0, netAmount: 0, paid: 0, balance: 0 };
    result.orders = result.orders.map((o) => ({ ...o, ...z }));
    result.totals = { ...result.totals, ...z };
  }
  res.json({ success: true, ...result });
});

export const bucketCountsHandler = asyncHandler(async (req: Request, res: Response) => {
  const { storeId } = req.query as { storeId?: string };
  const counts = await ordersService.getBucketCounts(narrowStoreFilter(req, storeId));
  res.json({ success: true, counts });
});

export const getOrderHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await ordersService.getOrderWithDetails(req.params.id as string, req.storeFilter ?? {});
  // The transitions THIS user may perform from the current status — lets the UI
  // show only the buttons that belong to the store or to HQ.
  const allowedTransitions = ordersService.nextStatusesFor(result.order.status, req.user!.role);
  // Token for the public bill link the WhatsApp message carries.
  const billLinkToken = billToken(result.order._id.toString());
  // Hide amounts from users without view_money (they still manage the order),
  // matching the order-list strip. In-memory only — never saved back.
  if (!req.user!.permissions.includes('view_money')) {
    const o = result.order;
    o.subtotal = o.discount = o.discountPct = o.taxableValue = 0;
    o.cgst = o.sgst = o.igst = o.roundOff = o.total = o.amountPaid = 0;
    o.lines.forEach((l) => {
      l.unitPrice = 0;
      l.lineTotal = 0;
    });
  }
  res.json({ success: true, ...result, allowedTransitions, billToken: billLinkToken });
});

export const scanGarmentHandler = asyncHandler(async (req: Request, res: Response) => {
  const { op, barcode } = req.body as { op: ScanOp; barcode: string };
  // HQ operator only: the super_admin owner, or a user based at the HQ/plant
  // store. Franchise-store users can't receive/dispatch at HQ.
  const hqStoreId = await getHqStoreId();
  const isHqOperator =
    req.user!.role === 'super_admin' || (!!req.user!.storeId && req.user!.storeId === hqStoreId?.toString());
  if (!isHqOperator) {
    throw ApiError.forbidden('Scanning is handled at the HQ / plant.');
  }
  const result = await ordersService.scanGarment(barcode, op, req.user!.id);
  res.json({ success: true, ...result });
});

export const printLabelsHandler = asyncHandler(async (req: Request, res: Response) => {
  const { lineIds } = req.body as { lineIds?: string[] };
  await ordersService.recordLabelPrint(req.params.id as string, req.storeFilter ?? {}, lineIds, req.user!.id);
  res.json({ success: true });
});

export const advanceStatusHandler = asyncHandler(async (req: Request, res: Response) => {
  const { toStatus, count, note } = req.body as { toStatus: OrderStatus; count?: number; note?: string };
  const order = await ordersService.advanceOrderStatus(
    req.params.id as string,
    req.storeFilter ?? {},
    toStatus,
    req.user!.id,
    req.user!.role,
    { count, note },
  );
  res.json({ success: true, order });
});

export const bulkAdvanceStatusHandler = asyncHandler(async (req: Request, res: Response) => {
  const { orderIds, toStatus } = req.body as { orderIds: string[]; toStatus: OrderStatus };
  const result = await ordersService.bulkAdvanceStatus(
    orderIds,
    req.storeFilter ?? {},
    toStatus,
    req.user!.id,
    req.user!.role,
  );
  res.json({ success: true, ...result });
});

export const correctStatusHandler = asyncHandler(async (req: Request, res: Response) => {
  const { toStatus, reason } = req.body as { toStatus: OrderStatus; reason: string };
  const order = await ordersService.correctStatus(
    req.params.id as string,
    req.storeFilter ?? {},
    toStatus,
    reason,
    req.user!.id,
    req.user!.role,
  );
  res.json({ success: true, order });
});

export const editOrderHandler = asyncHandler(async (req: Request, res: Response) => {
  const order = await ordersService.editOrder(
    req.params.id as string,
    req.storeFilter ?? {},
    req.body as Omit<CreateOrderInput, 'customerId'>,
    req.user!.id,
  );
  res.json({ success: true, order });
});

export const markGarmentConditionHandler = asyncHandler(async (req: Request, res: Response) => {
  const order = await ordersService.markGarmentCondition(
    req.params.id as string,
    req.storeFilter ?? {},
    req.body as ordersService.MarkGarmentConditionInput,
    req.user!.id,
  );
  res.json({ success: true, order });
});

export const recordPaymentHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await ordersService.recordPayment(
    req.params.id as string,
    req.storeFilter ?? {},
    req.body as RecordPaymentInput,
    req.user!.id,
  );
  res.json({ success: true, order: result.order });
});
