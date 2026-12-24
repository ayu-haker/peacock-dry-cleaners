import { formatIstDateTime } from '../../../lib/datetime';
import { formatPaiseAsInr } from '../../../lib/money';
import type { Expense } from '../../../api/expenses';

interface ExpenseTableProps {
  expenses: Expense[];
  onEdit: (expense: Expense) => void;
}

export function ExpenseTable({ expenses, onEdit }: ExpenseTableProps) {
  if (expenses.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No expenses yet.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
      <table className="w-full min-w-[840px] border-collapse text-left text-sm">
        <thead>
          <tr className="bg-pine text-cream">
            <th className="px-4 py-2.5 font-medium">ID</th>
            <th className="px-4 py-2.5 font-medium">Item Name</th>
            <th className="px-4 py-2.5 text-right font-medium">Value</th>
            <th className="px-4 py-2.5 font-medium">Notes</th>
            <th className="px-4 py-2.5 font-medium">Created At</th>
            <th className="px-4 py-2.5 font-medium">Updated At</th>
            <th className="px-4 py-2.5 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {expenses.map((e) => (
            <tr key={e._id} className="border-t border-ink/10 bg-cream align-top">
              <td className="px-4 py-2.5 whitespace-nowrap text-ink/60">{e.seq}</td>
              <td className="px-4 py-2.5 font-medium text-ink">{e.itemName}</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink/80">{formatPaiseAsInr(e.valuePaise)}</td>
              <td className="px-4 py-2.5 max-w-[20rem] break-words text-ink/70">{e.notes ?? '—'}</td>
              <td className="px-4 py-2.5 whitespace-nowrap text-ink/60">{formatIstDateTime(e.createdAt)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap text-ink/60">{formatIstDateTime(e.updatedAt)}</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onEdit(e)}
                  className="text-sm font-medium text-pine hover:underline"
                >
                  Edit
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
