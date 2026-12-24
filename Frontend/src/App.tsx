import { Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RequireRole, RequireCapability } from './components/RequireRole';
import { ErrorBoundary } from './components/ErrorBoundary';
import { lazyWithReload } from './lib/lazyWithReload';

// lazyWithReload (not bare React.lazy): if a page chunk 404s after a deploy —
// the open tab's index.html points at old chunk hashes — it reloads once to
// fetch the fresh build instead of leaving a blank screen.
const LoginPage = lazyWithReload(() => import('./pages/LoginPage'));
const CustomerPortalPage = lazyWithReload(() => import('./pages/CustomerPortalPage'));
const DashboardPage = lazyWithReload(() => import('./pages/DashboardPage'));
const OrdersPage = lazyWithReload(() => import('./pages/OrdersPage'));
const AdminOrdersPage = lazyWithReload(() => import('./pages/AdminOrdersPage'));
const CustomersPage = lazyWithReload(() => import('./pages/CustomersPage'));
const CustomerFormPage = lazyWithReload(() => import('./pages/CustomerFormPage'));
const CustomerDetailPage = lazyWithReload(() => import('./pages/CustomerDetailPage'));
const ProfilePage = lazyWithReload(() => import('./pages/ProfilePage'));
const NewOrderPage = lazyWithReload(() => import('./pages/NewOrderPage'));
const OrderReceiptPage = lazyWithReload(() => import('./pages/OrderReceiptPage'));
const PriceListPage = lazyWithReload(() => import('./pages/PriceListPage'));
const InvoicesPage = lazyWithReload(() => import('./pages/InvoicesPage'));
const StoresPage = lazyWithReload(() => import('./pages/StoresPage'));
const InventoryPage = lazyWithReload(() => import('./pages/InventoryPage'));
const PackagesPage = lazyWithReload(() => import('./pages/PackagesPage'));
const CouponsPage = lazyWithReload(() => import('./pages/CouponsPage'));
const RidersPage = lazyWithReload(() => import('./pages/RidersPage'));
const OffersPage = lazyWithReload(() => import('./pages/OffersPage'));
const ReportsPage = lazyWithReload(() => import('./pages/ReportsPage'));
const StoreReportPage = lazyWithReload(() => import('./pages/StoreReportPage'));
const CustomerReportPage = lazyWithReload(() => import('./pages/CustomerReportPage'));
const OrderReportPage = lazyWithReload(() => import('./pages/OrderReportPage'));
const SalesReportPage = lazyWithReload(() => import('./pages/SalesReportPage'));
const DeliveryReportPage = lazyWithReload(() => import('./pages/DeliveryReportPage'));
const PendingReportPage = lazyWithReload(() => import('./pages/PendingReportPage'));
const ExpensePage = lazyWithReload(() => import('./pages/ExpensePage'));
const ScanPage = lazyWithReload(() => import('./pages/ScanPage'));
const UsersPage = lazyWithReload(() => import('./pages/UsersPage'));
const PublicBillPage = lazyWithReload(() => import('./pages/PublicBillPage'));
const NotFoundPage = lazyWithReload(() => import('./pages/NotFoundPage'));

/** Simple routes that just need auth, no extra role gate. */
const PROTECTED_ROUTES: Array<{ path: string; Component: React.LazyExoticComponent<() => React.JSX.Element> }> = [
  { path: '/', Component: DashboardPage },
  { path: '/orders', Component: OrdersPage },
  { path: '/profile', Component: ProfilePage },
  { path: '/customers', Component: CustomersPage },
  { path: '/customers/new', Component: CustomerFormPage },
  { path: '/customers/:customerId', Component: CustomerDetailPage },
  { path: '/orders/new/:customerId', Component: NewOrderPage },
  { path: '/orders/:orderId/edit', Component: NewOrderPage },
  { path: '/orders/:orderId/receipt', Component: OrderReceiptPage },
  { path: '/pricelist', Component: PriceListPage },
  { path: '/invoices', Component: InvoicesPage },
  { path: '/inventory', Component: InventoryPage },
  { path: '/packages', Component: PackagesPage },
  { path: '/coupons', Component: CouponsPage },
  { path: '/riders', Component: RidersPage },
  { path: '/offers', Component: OffersPage },
  { path: '/scan', Component: ScanPage },
];

/** Capability-gated routes (server re-checks too). */
const CAP_ROUTES: Array<{ path: string; Component: React.LazyExoticComponent<() => React.JSX.Element>; cap: 'view_money' | 'manage_users' }> = [
  { path: '/reports', Component: ReportsPage, cap: 'view_money' },
  { path: '/reports/orders', Component: OrderReportPage, cap: 'view_money' },
  { path: '/reports/sales', Component: SalesReportPage, cap: 'view_money' },
  { path: '/reports/delivery', Component: DeliveryReportPage, cap: 'view_money' },
  { path: '/reports/pending', Component: PendingReportPage, cap: 'view_money' },
  { path: '/reports/stores/:storeId', Component: StoreReportPage, cap: 'view_money' },
  { path: '/reports/stores/:storeId/customers/:customerId', Component: CustomerReportPage, cap: 'view_money' },
  { path: '/expenses', Component: ExpensePage, cap: 'view_money' },
  { path: '/users', Component: UsersPage, cap: 'manage_users' },
];

function PageFallback() {
  return <div className="flex min-h-screen items-center justify-center bg-cream text-ink">Loading…</div>;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ErrorBoundary>
          <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/customer" element={<CustomerPortalPage />} />
            {/* Public, token-gated customer bill (no login, no app shell). */}
            <Route path="/bill/:orderId" element={<PublicBillPage />} />
            {PROTECTED_ROUTES.map(({ path, Component }) => (
              <Route
                key={path}
                path={path}
                element={
                  <ProtectedRoute>
                    <Component />
                  </ProtectedRoute>
                }
              />
            ))}
            {CAP_ROUTES.map(({ path, Component, cap }) => (
              <Route
                key={path}
                path={path}
                element={
                  <ProtectedRoute>
                    <RequireCapability cap={cap}>
                      <Component />
                    </RequireCapability>
                  </ProtectedRoute>
                }
              />
            ))}
            <Route
              path="/stores"
              element={
                <ProtectedRoute>
                  <RequireRole roles={['super_admin']}>
                    <StoresPage />
                  </RequireRole>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/orders"
              element={
                <ProtectedRoute>
                  <RequireRole roles={['super_admin']}>
                    <AdminOrdersPage />
                  </RequireRole>
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  );
}
