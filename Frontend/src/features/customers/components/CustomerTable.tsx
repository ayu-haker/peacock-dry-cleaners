import { Link } from 'react-router-dom';
import { Badge } from '../../../components/Badge';
import { formatIstDate } from '../../../lib/datetime';
import { CUSTOMER_SOURCE_LABELS, type Customer } from '../../../api/customers';

interface CustomerTableProps {
  customers: Customer[];
  onEdit: (customer: Customer) => void;
  onNewOrder: (customer: Customer) => void;
}

export function CustomerTable({ customers, onEdit, onNewOrder }: CustomerTableProps) {
  if (customers.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No customers yet.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
      <table className="w-full min-w-[900px] border-collapse text-left text-sm">
        <thead>
          <tr className="bg-pine text-cream">
            <th className="px-4 py-2.5 font-medium">ID</th>
            <th className="px-4 py-2.5 font-medium">Name</th>
            <th className="px-4 py-2.5 font-medium">Mobile</th>
            <th className="px-4 py-2.5 font-medium">Email</th>
            <th className="px-4 py-2.5 font-medium">Source</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Created</th>
            <th className="px-4 py-2.5 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((c) => (
            <tr key={c._id} className="border-t border-ink/10 bg-cream">
              <td className="px-4 py-2.5 whitespace-nowrap text-ink/60">{c.customerCode}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <Link to={`/customers/${c._id}`} className="font-medium text-pine hover:underline">
                  {c.name}
                </Link>
              </td>
              <td className="px-4 py-2.5 text-ink/80">{c.phone}</td>
              <td className="px-4 py-2.5 text-ink/80">{c.email ?? '—'}</td>
              <td className="px-4 py-2.5 text-ink/80">{CUSTOMER_SOURCE_LABELS[c.source]}</td>
              <td className="px-4 py-2.5">
                <Badge tone={c.status === 'active' ? 'pine' : 'error'}>
                  {c.status === 'active' ? 'Active' : 'Inactive'}
                </Badge>
              </td>
              <td className="px-4 py-2.5 text-ink/60">{formatIstDate(c.createdAt)}</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => onNewOrder(c)}
                  className="mr-4 text-sm font-medium text-pine hover:underline"
                >
                  New order
                </button>
                <button
                  type="button"
                  onClick={() => onEdit(c)}
                  className="text-sm font-medium text-ink/70 hover:underline"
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
