import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError';
import { IdempotencyKey } from '../modules/common/idempotencyKey.model';

const HEADER = 'idempotency-key';

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

/**
 * Opt-in idempotency for unsafe POSTs (order create, payment collect). When the
 * client sends an `Idempotency-Key` header, the first request runs normally and
 * its 2xx response is cached; a replay with the same key returns that cached
 * response instead of performing the action again — so a double-tap or a retry
 * on flaky store wi-fi can't create a second order or collect a second payment.
 *
 * No header → exact pre-existing behaviour (pure pass-through). A non-2xx
 * response (validation error, conflict) drops the claim so the client can retry
 * cleanly; a still-in-flight replay gets a 409.
 */
export function idempotency(req: Request, res: Response, next: NextFunction): void {
  const raw = req.header(HEADER)?.trim();
  if (!raw) {
    next();
    return;
  }

  // Scope to the caller + route so one client's key can't collide with another's
  // and the same key on a different endpoint stays independent.
  const scopedKey = `${req.user?.id ?? 'anon'}:${req.method}:${req.baseUrl}${req.path}:${raw}`;

  IdempotencyKey.create({ key: scopedKey, status: 'pending' })
    .then(() => {
      // If the client aborts (or the socket closes) before a result is
      // persisted, drop the still-'pending' claim so a retry isn't wedged until
      // the TTL. A normal finish has already flipped it to 'done'/deleted, so
      // this matches nothing then.
      res.on('close', () => {
        void IdempotencyKey.deleteOne({ key: scopedKey, status: 'pending' }).catch(() => {});
      });

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        const code = res.statusCode;
        // Persist the outcome BEFORE sending, so a fast retry can never arrive
        // before the result is durable (no spurious 409, no wedged 'pending').
        void (async () => {
          try {
            if (code >= 200 && code < 300) {
              await IdempotencyKey.updateOne({ key: scopedKey }, { $set: { status: 'done', statusCode: code, body } });
            } else {
              // A non-2xx here is a pre-commit failure (validation, overpay,
              // not-found): nothing durable happened, so free the key to retry.
              await IdempotencyKey.deleteOne({ key: scopedKey });
            }
          } catch (persistErr) {
            // eslint-disable-next-line no-console
            console.error('[idempotency] failed to persist result for', scopedKey, persistErr);
          }
          originalJson(body);
        })();
        return res;
      }) as Response['json'];
      next();
    })
    .catch(async (err) => {
      if (!isDuplicateKeyError(err)) {
        next(err);
        return;
      }
      // Replay: the key already exists.
      try {
        const existing = await IdempotencyKey.findOne({ key: scopedKey });
        if (existing?.status === 'done') {
          res.status(existing.statusCode ?? 200).json(existing.body);
          return;
        }
      } catch {
        // fall through to the conflict below
      }
      next(ApiError.conflict('A request with this Idempotency-Key is already in progress. Retry shortly.'));
    });
}
