import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { CustomerForm } from '../features/customers/components/CustomerForm';
import { CustomerTable } from '../features/customers/components/CustomerTable';
import { useCustomers } from '../features/customers/hooks/useCustomers';
import * as customersApi from '../api/customers';
import type { Customer, CustomerInput, CustomerStatus } from '../api/customers';

export default function CustomersPage() {
  const navigate = useNavigate();
  const { customers, total, page, setPage, limit, loading, search, setSearch, refresh } = useCustomers();
  const [editing, setEditing] = useState<Customer | null>(null);

  async function handleUpdate(input: CustomerInput & { status?: CustomerStatus }) {
    if (!editing) return;
    await customersApi.updateCustomer(editing._id, input);
    setEditing(null);
    await refresh();
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Customers</h1>
        <button type="button" className="btn-cta" onClick={() => navigate('/customers/new')}>
          + Add customer
        </button>
      </div>

      <div className="mb-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, phone, or email"
          className="w-full max-w-sm rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          <CustomerTable
            customers={customers}
            onEdit={(c) => setEditing(c)}
            onNewOrder={(c) => navigate(`/orders/new/${c._id}`)}
          />
          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} noun="customers" />
        </>
      )}

      {editing ? (
        <Modal title="Edit customer" onClose={() => setEditing(null)}>
          <CustomerForm initial={editing} onSubmit={handleUpdate} submitLabel="Save changes" />
        </Modal>
      ) : null}
    </div>
  );
}
