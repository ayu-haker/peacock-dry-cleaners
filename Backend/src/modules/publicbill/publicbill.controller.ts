import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/ApiError';
import { verifyBillToken } from '../../utils/billToken';
import * as ordersService from '../orders/orders.service';

/**
 * PUBLIC (no session) — the customer's own bill, reached from the WhatsApp link.
 * The HMAC token in `?t=` is the only gate; a bad/absent token returns 404 (not
 * 401, so the SPA shows a "link invalid" message instead of the staff login).
 * Only the single order the token names is returned — no store scope, because
 * the token itself authorizes exactly that order.
 */
export const publicBillHandler = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const token = (req.query.t as string | undefined) ?? null;

  if (!verifyBillToken(id, token)) {
    throw ApiError.notFound('Bill not found');
  }

  const { order, customer, store } = await ordersService.getOrderWithDetails(id, {});
  if (!customer || !store) {
    throw ApiError.notFound('Bill not found');
  }

  res.json({ success: true, order, customer, store, challanNo: `${store.code}-${order.seq}` });
});
