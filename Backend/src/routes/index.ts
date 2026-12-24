import { Router } from 'express';
import authRoutes from '../modules/users/users.routes';
import storesRoutes from '../modules/stores/stores.routes';
import pricelistRoutes from '../modules/pricelist/pricelist.routes';
import customersRoutes from '../modules/customers/customers.routes';
import ordersRoutes from '../modules/orders/orders.routes';
import addonsRoutes from '../modules/addons/addon.routes';
import notificationsRoutes from '../modules/notifications/appNotification.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import reportsRoutes from '../modules/reports/reports.routes';
import expensesRoutes from '../modules/expenses/expenses.routes';
import publicbillRoutes from '../modules/publicbill/publicbill.routes';
import customerPortalRoutes from '../modules/customerPortal/customerPortal.routes';
import ridersRoutes from '../modules/riders/riders.routes';

const router = Router();

// Public (no session) — token-gated customer bill link. authGuard allowlists GET /public/*.
router.use('/public', publicbillRoutes);
router.use('/customer-portal', customerPortalRoutes);
router.use('/riders', ridersRoutes);

router.use('/auth', authRoutes);
router.use('/stores', storesRoutes);
router.use('/pricelist', pricelistRoutes);
router.use('/customers', customersRoutes);
router.use('/orders', ordersRoutes);
router.use('/addons', addonsRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportsRoutes);
router.use('/expenses', expensesRoutes);

// Phase 1+: invoices, payments, packages, dashboard routers mount here.

export default router;
