import { useCallback, useEffect, useMemo, useState } from 'react';
import { OrderQueueTable } from './OrderQueueTable';
import { useOrderReport } from '../hooks/useOrderReport';
import { getDeliveryPlan, type DeliveryDay, type DeliveryPlan as Plan } from '../../../api/dashboard';
import type { DashboardStoreRow } from '../../../api/dashboard';
import type { ListOrdersParams } from '../../../api/orders';
import { formatIstDate } from '../../../lib/datetime';

interface DeliveryPlanProps {
  /** HQ passes the store list to enable a per-store filter. Omit for store users. */
  stores?: DashboardStoreRow[];
}

/** Non-zero pipeline stages, as compact "label N" chips. */
function StageStrip({ day }: { day: DeliveryDay }) {
  const parts: Array<[string, number]> = [
    ['To start', day.stages.toStart],
    ['In wash', day.stages.inProcess],
    ['Ready', day.stages.ready],
    ['Delivered', day.stages.delivered],
    ['Hold', day.stages.onHold],
  ];
  const shown = parts.filter(([, n]) => n > 0);
  if (shown.length === 0) return <p className="text-xs text-ink/40">No work due</p>;
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-ink/60">
      {shown.map(([label, n]) => (
        <span key={label}>
          {label} <span className="font-medium text-ink/80">{n}</span>
        </span>
      ))}
    </div>
  );
}

export function DeliveryPlan({ stores }: DeliveryPlanProps) {
  const isHq = Array.isArray(stores);
  const [storeId, setStoreId] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  // Which day (yyyy-mm-dd) or 'overdue' is expanded in the drill-down.
  const [selected, setSelected] = useState<string | null>(null);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    try {
      setPlan(await getDeliveryPlan(storeId || undefined));
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan]);

  const maxDue = useMemo(() => Math.max(1, ...(plan?.days.map((d) => d.total) ?? [1])), [plan]);

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-medium text-ink">Delivery plan — next 4 days</h2>
        {isHq ? (
          <select
            value={storeId}
            onChange={(e) => {
              setSelected(null);
              setStoreId(e.target.value);
            }}
            className="rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          >
            <option value="">All stores</option>
            {stores!.map((s) => (
              <option key={s.storeId} value={s.storeId}>
                {s.storeName} · {s.storeCode}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {loading || !plan ? (
        <p className="py-6 text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          {plan.overdue.total > 0 ? (
            <button
              type="button"
              onClick={() => setSelected(selected === 'overdue' ? null : 'overdue')}
              className={
                'mb-3 flex w-full items-center justify-between rounded-lg px-4 py-2.5 text-left ring-1 transition-colors ' +
                (selected === 'overdue' ? 'bg-rust/10 ring-rust/40' : 'bg-rust/5 ring-rust/20 hover:bg-rust/10')
              }
            >
              <span className="text-sm font-medium text-rust">
                ⚠ {plan.overdue.total} overdue deliver{plan.overdue.total === 1 ? 'y' : 'ies'} — past due, not delivered
              </span>
              <span className="text-xs font-medium text-rust/80">{selected === 'overdue' ? 'Hide' : 'View'}</span>
            </button>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {plan.days.map((day, i) => {
              const active = selected === day.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelected(active ? null : day.date)}
                  className={
                    'flex flex-col gap-1.5 rounded-lg bg-cream p-4 text-left shadow-sm ring-1 transition-colors ' +
                    (active ? 'ring-pine' : 'ring-ink/10 hover:ring-pine/50')
                  }
                >
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium text-ink">
                      {formatIstDate(day.date)}
                      {i === 0 ? <span className="ml-1 text-xs font-normal text-pine">Today</span> : null}
                    </span>
                    <span className="text-xs text-ink/50">
                      {day.completed}/{day.total} done
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-3xl font-semibold text-pine">{day.total}</span>
                    <span className="text-xs text-ink/60">due · {day.pending} pending</span>
                  </div>
                  {/* Workload bar — makes the busy day obvious at a glance. */}
                  <div className="h-1 w-full overflow-hidden rounded bg-ink/10">
                    <div className="h-full rounded bg-pine" style={{ width: `${(day.total / maxDue) * 100}%` }} />
                  </div>
                  <StageStrip day={day} />
                </button>
              );
            })}
          </div>

          {selected ? (
            <DrillDown
              key={`${selected}:${storeId}`}
              params={
                selected === 'overdue'
                  ? { overdue: true, ...(storeId ? { storeId } : {}), limit: 50 }
                  : { dueOn: selected, ...(storeId ? { storeId } : {}), limit: 50 }
              }
              title={selected === 'overdue' ? 'Overdue deliveries' : `Deliveries due ${formatIstDate(selected)}`}
              onClose={() => setSelected(null)}
              onChanged={() => void loadPlan()}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/** Expanded list of orders for the chosen day / overdue, with inline status. */
function DrillDown({
  params,
  title,
  onClose,
  onChanged,
}: {
  params: ListOrdersParams;
  title: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { rows, loading, refresh, patchRows } = useOrderReport(params);
  return (
    <div className="mt-4 rounded-lg ring-1 ring-ink/10">
      <div className="flex items-center justify-between border-b border-ink/10 px-4 py-2.5">
        <h3 className="text-sm font-medium text-ink">{title}</h3>
        <button type="button" onClick={onClose} className="text-sm font-medium text-pine hover:underline">
          Close
        </button>
      </div>
      {loading ? (
        <p className="py-8 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <div className="p-2">
          <OrderQueueTable
            rows={rows}
            onStatusChanged={(ids, status) => {
              patchRows(ids, { status });
              void refresh({ silent: true });
              onChanged();
            }}
          />
        </div>
      )}
    </div>
  );
}
