import type { PaymentStatus } from './orders.model';

/**
 * Single source of truth for an order's payment status, derived from the money
 * actually recorded against it. Kept pure (no DB) so it can be unit-tested and
 * reused by every path that moves money — booking advance, counter collection.
 *
 * Semantics match the historical inline logic exactly: fully covered → paid,
 * anything paid but short → partial, nothing paid → unpaid. (A zero-total order
 * reads as paid, same as before.)
 */
export function derivePaymentStatus(amountPaid: number, total: number): PaymentStatus {
  if (amountPaid >= total) return 'paid';
  if (amountPaid > 0) return 'partial';
  return 'unpaid';
}
