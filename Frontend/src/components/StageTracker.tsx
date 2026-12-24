import { ORDER_STATUS_LABELS, type OrderStatus } from '../lib/constants';

const FORWARD_STAGES: OrderStatus[] = [
  'BOOKED',
  'SENT_TO_HQ',
  'RECEIVED_AT_HQ',
  'DISPATCHED_TO_STORE',
  'DELIVERED',
];

/** Legacy statuses (no longer in the active flow) → the nearest shown stage. */
const LEGACY_STAGE: Partial<Record<OrderStatus, OrderStatus>> = {
  IN_PROCESS: 'RECEIVED_AT_HQ',
  QC: 'RECEIVED_AT_HQ',
  READY_AT_STORE: 'DISPATCHED_TO_STORE',
  CLOSED: 'DELIVERED',
};

interface StageTrackerProps {
  status: OrderStatus;
}

/**
 * Never signal status by color alone (brand.md Accessibility) — every stage
 * carries its label text plus a check/current marker, so it reads fine for
 * color-blind users. ON_HOLD / CANCELLED are off the forward-only lifecycle
 * (AGENTS.md §7), so they render as a callout instead of a tracker position.
 */
export function StageTracker({ status }: StageTrackerProps) {
  if (status === 'ON_HOLD' || status === 'CANCELLED') {
    return (
      <div className="badge-error" role="status">
        <span aria-hidden="true">⚠</span>
        {ORDER_STATUS_LABELS[status]}
      </div>
    );
  }

  // Position legacy statuses (IN_PROCESS/QC/READY_AT_STORE/CLOSED) at the nearest shown stage.
  const resolvedStatus: OrderStatus = LEGACY_STAGE[status] ?? status;
  const currentIndex = FORWARD_STAGES.indexOf(resolvedStatus);

  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-3" aria-label="Order progress">
      {FORWARD_STAGES.map((stage, index) => {
        const isDone = index < currentIndex;
        const isCurrent = index === currentIndex;

        return (
          <li key={stage} className="flex items-center">
            <div className="flex items-center gap-1.5">
              <span
                className={
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium ' +
                  (isDone
                    ? 'bg-pine text-cream'
                    : isCurrent
                      ? 'bg-pine text-cream ring-2 ring-marigold ring-offset-1 ring-offset-cream'
                      : 'bg-cream text-ink/50 ring-1 ring-ink/20')
                }
                aria-hidden="true"
              >
                {isDone ? '✓' : index + 1}
              </span>
              <span
                className={
                  'text-sm ' + (isCurrent ? 'font-medium text-ink' : isDone ? 'text-ink' : 'text-ink/50')
                }
              >
                {ORDER_STATUS_LABELS[stage]}
                {isCurrent ? <span className="sr-only"> (current stage)</span> : null}
              </span>
            </div>
            {index < FORWARD_STAGES.length - 1 ? (
              <span className={'mx-2 h-px w-4 ' + (isDone ? 'bg-pine' : 'bg-ink/20')} aria-hidden="true" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
