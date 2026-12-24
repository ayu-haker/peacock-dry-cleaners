import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { BillDocument } from '../features/orders/components/BillDocument';
import { getPublicBill, type PublicBill } from '../api/orders';
import { brand } from '../config/brand';

/**
 * Customer-facing bill reached from the WhatsApp link (`/bill/:id?t=...`). No
 * login — the token in the query is the gate. Standalone layout (no staff
 * navbar); a Print button lets the customer save it as a PDF.
 */
export default function PublicBillPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';

  const [bill, setBill] = useState<PublicBill | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let active = true;
    if (!orderId || !token) {
      setState('error');
      return;
    }
    getPublicBill(orderId, token)
      .then((b) => {
        if (!active) return;
        setBill(b);
        setState('ready');
      })
      .catch(() => {
        if (active) setState('error');
      });
    return () => {
      active = false;
    };
  }, [orderId, token]);

  return (
    <div className="min-h-screen bg-cream px-4 py-8 text-ink">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center justify-center print:hidden">
          <img src={brand.logo} alt={brand.name} className="h-14 w-auto invert" />
        </div>

        {state === 'loading' ? (
          <p className="py-16 text-center text-sm text-ink/50">Loading your bill…</p>
        ) : state === 'error' || !bill ? (
          <div className="rounded-lg bg-white p-8 text-center ring-1 ring-ink/10">
            <p className="font-medium text-ink">This bill link isn’t valid.</p>
            <p className="mt-1 text-sm text-ink/60">
              Please check the link, or contact your {brand.name} store for help.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-4 flex justify-end print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-md bg-pine px-4 py-2 text-sm font-medium text-cream hover:opacity-90"
              >
                Save / Print PDF
              </button>
            </div>
            <BillDocument order={bill.order} customer={bill.customer} store={bill.store} challanNo={bill.challanNo} />
            <p className="mt-6 text-center text-xs text-ink/40 print:hidden">{brand.name} · {brand.domain}</p>
          </>
        )}
      </div>
    </div>
  );
}
