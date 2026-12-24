import type { QueryFilter } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { expenseCounterKey, nextSequence } from '../../utils/counter';
import { rupeesToPaise } from '../../utils/money';
import { escapeRegExp } from '../../utils/regex';
import { AuditLog } from '../audit/audit.model';
import { Expense, type ExpenseDoc } from './expenses.model';

export interface ListExpensesParams {
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListExpensesResult {
  expenses: ExpenseDoc[];
  total: number;
  page: number;
  limit: number;
}

/** Expenses for one centre only (storeId resolved from the session, never the client). */
export async function listExpenses(storeId: string, params: ListExpensesParams): Promise<ListExpensesResult> {
  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 10, 100);

  const filter: QueryFilter<ExpenseDoc> = { storeId };
  if (params.search) {
    const pattern = new RegExp(escapeRegExp(params.search), 'i');
    filter.$or = [{ itemName: pattern }, { notes: pattern }];
  }

  const [expenses, total] = await Promise.all([
    Expense.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Expense.countDocuments(filter),
  ]);

  return { expenses, total, page, limit };
}

export interface CreateExpenseInput {
  itemName: string;
  /** Amount in rupees from the form; stored as integer paise. */
  value: number;
  notes?: string;
}

export async function createExpense(storeId: string, input: CreateExpenseInput, createdBy: string): Promise<ExpenseDoc> {
  const seq = await nextSequence(expenseCounterKey(storeId));

  // Explicit whitelist — never spread raw req.body into Mongoose (mass assignment).
  const expense = await Expense.create({
    storeId,
    seq,
    itemName: input.itemName,
    valuePaise: rupeesToPaise(input.value),
    notes: input.notes?.trim() || null,
    createdBy,
  });

  await AuditLog.create({
    storeId,
    userId: createdBy,
    action: 'expense_created',
    entityType: 'Expense',
    entityId: expense._id,
    before: null,
    after: { itemName: expense.itemName, valuePaise: expense.valuePaise },
  });

  return expense;
}

export interface UpdateExpenseInput {
  itemName?: string;
  value?: number;
  notes?: string;
}

export async function updateExpense(
  id: string,
  storeId: string,
  input: UpdateExpenseInput,
  actingUserId: string,
): Promise<ExpenseDoc> {
  // Scope the lookup to the actor's centre so an id from another store can't be edited.
  const expense = await Expense.findOne({ _id: id, storeId });
  if (!expense) {
    throw ApiError.notFound('Expense not found');
  }

  const before = { itemName: expense.itemName, valuePaise: expense.valuePaise, notes: expense.notes };
  if (input.itemName !== undefined) expense.itemName = input.itemName;
  if (input.value !== undefined) expense.valuePaise = rupeesToPaise(input.value);
  if (input.notes !== undefined) expense.notes = input.notes?.trim() || null;
  await expense.save();

  await AuditLog.create({
    storeId,
    userId: actingUserId,
    action: 'expense_updated',
    entityType: 'Expense',
    entityId: expense._id,
    before,
    after: { itemName: expense.itemName, valuePaise: expense.valuePaise, notes: expense.notes },
  });

  return expense;
}
