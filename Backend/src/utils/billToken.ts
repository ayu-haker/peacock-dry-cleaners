import crypto from 'node:crypto';
import { env } from '../config/env';

/**
 * Per-order token for the PUBLIC bill link (`/bill/:id?t=...`), which a customer
 * opens without logging in. It's an HMAC of the order id with the server secret
 * — unguessable, deterministic (so it works for every existing order with no DB
 * column or migration), and never expires. There are no secrets in the bill, so
 * the only thing the token protects is "you can't enumerate other people's
 * orders by id".
 */
export function billToken(orderId: string): string {
  return crypto.createHmac('sha256', env.jwtSecret).update(`bill:${orderId}`).digest('base64url').slice(0, 24);
}

/** Constant-time check of a presented token against the expected one. */
export function verifyBillToken(orderId: string, token: string | undefined | null): boolean {
  if (!token) return false;
  const expected = Buffer.from(billToken(orderId));
  const given = Buffer.from(token);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}
