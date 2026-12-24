import type { Request } from 'express';
import { Types } from 'mongoose';
import { ApiError } from './ApiError';

/**
 * Narrows the session's tenancy filter down to one store when the caller
 * asks for it — used by HQ's store-by-store reports.
 *
 * Only super_admin may narrow (they legitimately span many stores). A
 * store-scoped user stays pinned to their own store no matter what storeId
 * the client sends, so a crafted query can never read another store's data
 * (GUARDRAIL #7: tenant from the session, never from client input).
 */
export function narrowStoreFilter(req: Request, requestedStoreId?: string): Record<string, unknown> {
  const sessionFilter = req.storeFilter ?? {};

  if (req.user?.role !== 'super_admin' || !requestedStoreId) {
    return sessionFilter;
  }

  if (!Types.ObjectId.isValid(requestedStoreId)) {
    throw ApiError.badRequest('Invalid storeId');
  }

  return { storeId: requestedStoreId };
}
