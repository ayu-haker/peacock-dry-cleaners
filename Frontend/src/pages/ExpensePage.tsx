import { useState } from 'react';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { ExpenseForm } from '../features/expenses/components/ExpenseForm';
import { ExpenseTable } from '../features/expenses/components/ExpenseTable';
import { useExpenses } from '../features/expenses/hooks/useExpenses';
import * as expensesApi from '../api/expenses';
import type { Expense, ExpenseInput } from '../api/expenses';

export default function ExpensePage() {
  const { expenses, total, page, setPage, limit, loading, search, setSearch, refresh } = useExpenses();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      await expensesApi.exportExpenses(search || undefined);
    } finally {
      setDownloading(false);
    }
  }

  async function handleCreate(input: ExpenseInput) {
    await expensesApi.createExpense(input);
    setCreating(false);
    await refresh();
  }

  async function handleUpdate(input: ExpenseInput) {
    if (!editing) return;
    await expensesApi.updateExpense(editing._id, input);
    setEditing(null);
    await refresh();
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Expenses</h1>
        <button type="button" className="btn-cta" onClick={() => setCreating(true)}>
          + Add expense
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by item or notes"
          className="w-full max-w-sm rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={downloading}
          className="rounded-md bg-pine px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40"
        >
          {downloading ? 'Preparing…' : 'Download Excel'}
        </button>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          <ExpenseTable expenses={expenses} onEdit={(e) => setEditing(e)} />
          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} noun="expenses" />
        </>
      )}

      {creating ? (
        <Modal title="Add New Expense" onClose={() => setCreating(false)}>
          <ExpenseForm onSubmit={handleCreate} submitLabel="Save" onCancel={() => setCreating(false)} />
        </Modal>
      ) : null}

      {editing ? (
        <Modal title="Edit Expense" onClose={() => setEditing(null)}>
          <ExpenseForm
            initial={editing}
            onSubmit={handleUpdate}
            submitLabel="Save changes"
            onCancel={() => setEditing(null)}
          />
        </Modal>
      ) : null}
    </div>
  );
}
