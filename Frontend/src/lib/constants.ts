import type { UserRole } from '../api/auth';

/** Mirrors backend ORDER_STATUSES (Backend/src/modules/orders/orders.model.ts). */
export const ORDER_STATUSES = [
  'BOOKED',
  'SENT_TO_HQ',
  'RECEIVED_AT_HQ',
  'IN_PROCESS',
  'QC',
  'DISPATCHED_TO_STORE',
  'READY_AT_STORE',
  'DELIVERED',
  'CLOSED',
  'ON_HOLD',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  BOOKED: 'Booked',
  SENT_TO_HQ: 'Sent to HQ',
  RECEIVED_AT_HQ: 'Received at HQ',
  IN_PROCESS: 'In Process',
  QC: 'Quality Check',
  DISPATCHED_TO_STORE: 'Dispatched to Store',
  READY_AT_STORE: 'Ready for Pickup',
  DELIVERED: 'Delivered',
  CLOSED: 'Closed',
  ON_HOLD: 'On Hold',
  CANCELLED: 'Cancelled',
};

/** Who performs a transition — mirrors backend actor gating. */
export type OrderActor = 'store' | 'hq';
interface Transition {
  to: OrderStatus;
  actor: OrderActor;
}

/**
 * Mirrors backend ORDER_TRANSITIONS (Backend/src/modules/orders/orders.service.ts).
 * The server is the source of truth and re-checks every move; this mirror only
 * decides which buttons to show so the queue rows don't each need a round-trip.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, Transition[]> = {
  BOOKED: [{ to: 'SENT_TO_HQ', actor: 'store' }, { to: 'CANCELLED', actor: 'store' }],
  SENT_TO_HQ: [{ to: 'RECEIVED_AT_HQ', actor: 'hq' }],
  RECEIVED_AT_HQ: [{ to: 'DISPATCHED_TO_STORE', actor: 'hq' }, { to: 'ON_HOLD', actor: 'hq' }],
  // Simplified flow: dispatch → delivered (store), delivered is terminal.
  DISPATCHED_TO_STORE: [{ to: 'DELIVERED', actor: 'store' }],
  DELIVERED: [],
  // Legacy statuses kept reachable so existing orders can still finish.
  IN_PROCESS: [{ to: 'DISPATCHED_TO_STORE', actor: 'hq' }, { to: 'ON_HOLD', actor: 'hq' }],
  QC: [{ to: 'DISPATCHED_TO_STORE', actor: 'hq' }],
  READY_AT_STORE: [{ to: 'DELIVERED', actor: 'store' }],
  ON_HOLD: [{ to: 'RECEIVED_AT_HQ', actor: 'hq' }, { to: 'CANCELLED', actor: 'hq' }],
  CLOSED: [],
  CANCELLED: [],
};

export function actorForRole(role: string | undefined): OrderActor {
  return role === 'super_admin' ? 'hq' : 'store';
}

/** Next statuses this user may move an order to (role-aware). */
export function nextStatusesFor(status: OrderStatus, role: string | undefined): OrderStatus[] {
  const actor = actorForRole(role);
  return (ORDER_TRANSITIONS[status] ?? []).filter((t) => t.actor === actor).map((t) => t.to);
}

/** Steps where the actor counts the pieces handed over / received (handshake). */
export const COUNT_STEPS: OrderStatus[] = ['SENT_TO_HQ', 'RECEIVED_AT_HQ', 'DISPATCHED_TO_STORE', 'READY_AT_STORE'];

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'HQ Admin',
  store_manager: 'Store Manager',
  counter_staff: 'Counter Staff',
  rider: 'Rider',
};
