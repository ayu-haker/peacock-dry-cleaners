import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ItemPicker } from '../features/orders/components/ItemPicker';
import { OrderCart } from '../features/orders/components/OrderCart';
import { useOrderBuilder, reconstructCart, type CartLine, type AddonLine } from '../features/orders/hooks/useOrderBuilder';
import { extractErrorMessage } from '../lib/apiError';
import * as customersApi from '../api/customers';
import * as ordersApi from '../api/orders';
import type { Customer } from '../api/customers';
import type { Order } from '../api/orders';

/** ISO instant -> yyyy-mm-dd in the browser's local zone (IST), for the date input. */
function toLocalDate(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface EditContext {
  orderId: string;
  order: Order;
  initial: { cart: CartLine[]; addons: AddonLine[] };
}

/** The actual builder, mounted only once customer (and, for edit, the order) are loaded. */
function OrderBuilderView({
  customerId,
  customer,
  edit,
}: {
  customerId: string;
  customer: Customer;
  edit?: EditContext;
}) {
  const navigate = useNavigate();
  const builder = useOrderBuilder(customerId, edit ? { orderId: edit.orderId, initial: edit.initial } : undefined);

  async function handleConfirm(opts: Parameters<typeof builder.submitOrder>[0]) {
    const order = await builder.submitOrder(opts);
    navigate(`/orders/${order._id}/receipt`);
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl">{edit ? 'Edit order' : 'New order'}</h1>
        <p className="text-sm text-ink/60">
          {customer.name} · {customer.phone}
          {edit ? ` · ${edit.order.orderRef}` : ''}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ItemPicker onAddPiece={builder.addPiece} onAddKg={builder.addKg} />
        </div>
        <div>
          <OrderCart
            cart={builder.cart}
            subtotal={builder.subtotal}
            totalPieces={builder.totalPieces}
            onSetPieceQty={builder.setPieceQty}
            onSetWeight={builder.setWeight}
            onSetGarments={builder.setGarments}
            onRemove={builder.removeLine}
            addons={builder.addons}
            onAddAddon={builder.addAddon}
            onUpdateAddon={builder.updateAddon}
            onRemoveAddon={builder.removeAddon}
            garmentOptions={builder.garmentOptions}
            validate={builder.validate}
            editing={!!edit}
            defaultDiscountPct={edit ? edit.order.discountPct : customer.defaultDiscountPct}
            defaultDiscountReason={edit?.order.discountReason ?? ''}
            initialReadyDate={edit ? toLocalDate(edit.order.expectedReadyAt) : undefined}
            onConfirm={handleConfirm}
          />
        </div>
      </div>
    </div>
  );
}

export default function NewOrderPage() {
  const { customerId, orderId } = useParams<{ customerId?: string; orderId?: string }>();
  const [loaded, setLoaded] = useState<{ customerId: string; customer: Customer; edit?: EditContext } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoaded(null);
    setError(null);
    void (async () => {
      try {
        if (orderId) {
          const { order, customer } = await ordersApi.getOrder(orderId);
          if (order.status !== 'BOOKED') {
            setError('This order can no longer be edited — it has moved past Booked.');
            return;
          }
          setLoaded({ customerId: order.customerId, customer, edit: { orderId, order, initial: reconstructCart(order) } });
        } else if (customerId) {
          setLoaded({ customerId, customer: await customersApi.getCustomer(customerId) });
        }
      } catch (e) {
        setError(extractErrorMessage(e));
      }
    })();
  }, [customerId, orderId]);

  if (!customerId && !orderId) {
    return <p className="py-10 text-center text-sm text-ink/50">No customer selected.</p>;
  }
  if (error) return <p className="py-10 text-center text-sm text-rust">{error}</p>;
  if (!loaded) return <p className="py-10 text-center text-sm text-ink/50">Loading…</p>;

  // key forces a fresh builder (and its seeded state) when switching order/customer.
  return (
    <OrderBuilderView
      key={loaded.edit?.orderId ?? loaded.customerId}
      customerId={loaded.customerId}
      customer={loaded.customer}
      edit={loaded.edit}
    />
  );
}
