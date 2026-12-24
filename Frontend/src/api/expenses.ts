import { api } from './axios';

/** Preset items for the dropdown. "Others" reveals a short free-text field. */
export const EXPENSE_ITEMS = [
  'Rentals',
  'Electricity Charges',
  'Water Charges',
  'Manpower Cost',
  'Cost Of Detergent',
  'Royalty',
  'Packaging Cost',
  'Courier Charges',
  'Logistic Cost',
  'Local Level Marketing',
  'Tea',
  'Snacks',
  'Others',
] as const;

export interface Expense {
  _id: string;
  /** Running id per store, shown as "ID". */
  seq: number;
  itemName: string;
  /** Integer paise — format for display only. */
  valuePaise: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseInput {
  itemName: string;
  /** Amount in rupees. */
  value: number;
  notes?: string;
}

export interface ListExpensesParams {
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListExpensesResult {
  expenses: Expense[];
  total: number;
  page: number;
  limit: number;
}

/** Server-paginated. `signal` cancels an in-flight request. */
export async function listExpenses(params: ListExpensesParams = {}, signal?: AbortSignal): Promise<ListExpensesResult> {
  const { data } = await api.get<{ success: boolean } & ListExpensesResult>('/expenses', { params, signal });
  return data;
}

export async function createExpense(input: ExpenseInput): Promise<Expense> {
  const { data } = await api.post<{ success: boolean; expense: Expense }>('/expenses', input);
  return data.expense;
}

export async function updateExpense(id: string, input: Partial<ExpenseInput>): Promise<Expense> {
  const { data } = await api.patch<{ success: boolean; expense: Expense }>(`/expenses/${id}`, input);
  return data.expense;
}

/** Download the full expense list (respecting the search) as .xlsx. */
export async function exportExpenses(search?: string): Promise<void> {
  const { data } = await api.get('/expenses/export', {
    params: search ? { search } : {},
    responseType: 'blob',
  });
  const url = URL.createObjectURL(data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'expense-report.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
