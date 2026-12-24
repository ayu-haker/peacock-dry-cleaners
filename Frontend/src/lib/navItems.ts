import type { SessionUser } from '../api/auth';
import { can } from './permissions';

export interface NavLink {
  to: string;
  label: string;
}

/** A nav entry is either a direct link, or a dropdown group with children. */
export interface NavItem {
  label: string;
  to?: string;
  children?: NavLink[];
}

/**
 * Nav built from the user's capabilities, not a fixed role list. HQ
 * (super_admin) uses the cross-store Orders tab; store users use their own.
 * Price List is visible to everyone (HQ edits it, stores browse it). Reports is
 * a dropdown of the money reports — all gated by view_money.
 */
export function navItemsFor(user: SessionUser | null | undefined): NavItem[] {
  if (!user) return [{ to: '/', label: 'Dashboard' }];
  const isHq = user.role === 'super_admin';
  const items: NavItem[] = [{ to: '/', label: 'Dashboard' }];

  if (can(user, 'manage_orders')) {
    items.push({ to: isHq ? '/admin/orders' : '/orders', label: 'Orders' });
    items.push({ to: '/riders', label: 'Riders' });
  }
  // Barcode scanning is an HQ-plant operation (receive bags in, dispatch back out).
  if (user.atHq && can(user, 'manage_orders')) items.push({ to: '/scan', label: 'Scan' });
  if (!isHq && can(user, 'manage_customers')) items.push({ to: '/customers', label: 'Customers' });
  items.push({ to: '/pricelist', label: 'Price List' });

  if (can(user, 'view_money')) {
    items.push({
      label: 'Reports',
      children: [
        { to: '/reports', label: 'Store Report' },
        { to: '/reports/orders', label: 'Order Report' },
        { to: '/reports/sales', label: 'Sales / Payment Report' },
        { to: '/reports/delivery', label: 'Delivery Report' },
        { to: '/reports/pending', label: 'Pending Amount Report' },
        { to: '/expenses', label: 'Expense Report' },
      ],
    });
    items.push({ to: '/expenses', label: 'Expenses' });
  }

  if (can(user, 'manage_users')) items.push({ to: '/users', label: 'Users' });
  if (can(user, 'manage_stores')) items.push({ to: '/stores', label: 'Stores' });

  return items;
}
