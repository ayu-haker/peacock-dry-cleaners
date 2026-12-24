import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError';
import { asyncHandler } from '../../utils/asyncHandler';
import { toIst } from '../../utils/datetime';
import { streamReportXlsx, type XlsxColumn } from '../../utils/xlsx';
import { getHqStoreId } from '../stores/stores.service';
import * as expensesService from './expenses.service';
import type { CreateExpenseInput, UpdateExpenseInput } from './expenses.service';

const istDateTime = (d?: Date | null) => (d ? toIst(d).toFormat('dd-MM-yyyy hh:mm a') : '');

/**
 * The centre whose expenses the session owns: a store user's own store, or the
 * HQ / plant store for HQ. Derived from the session, never from client input —
 * so no one can read or write another store's expenses.
 */
async function centreStoreId(req: Request): Promise<string> {
  if (req.user!.storeId) return req.user!.storeId;
  const hqStoreId = await getHqStoreId();
  if (!hqStoreId) throw ApiError.badRequest('The HQ / plant store does not exist yet.');
  return hqStoreId.toString();
}

export const listExpensesHandler = asyncHandler(async (req: Request, res: Response) => {
  const { search, page, limit } = req.query as { search?: string; page?: number; limit?: number };
  const storeId = await centreStoreId(req);
  const result = await expensesService.listExpenses(storeId, { search, page, limit });
  res.json({ success: true, ...result });
});

export const exportExpensesHandler = asyncHandler(async (req: Request, res: Response) => {
  const { search } = req.query as { search?: string };
  const storeId = await centreStoreId(req);
  const columns: XlsxColumn[] = [
    { header: 'ID', key: 'id', width: 8 },
    { header: 'Item Name', key: 'itemName', width: 24 },
    { header: 'Value', key: 'value', money: true },
    { header: 'Notes', key: 'notes', width: 28 },
    { header: 'Created At', key: 'createdAt', width: 20 },
    { header: 'Updated At', key: 'updatedAt', width: 20 },
  ];
  await streamReportXlsx(res, {
    filename: 'expense-report.xlsx',
    sheetName: 'Expenses',
    columns,
    fetchPage: async (page, limit) => {
      const r = await expensesService.listExpenses(storeId, { search, page, limit });
      return {
        total: r.total,
        rows: r.expenses.map((e) => ({
          id: e.seq,
          itemName: e.itemName,
          value: e.valuePaise,
          notes: e.notes ?? '',
          createdAt: istDateTime(e.createdAt),
          updatedAt: istDateTime(e.updatedAt),
        })),
      };
    },
  });
});

export const createExpenseHandler = asyncHandler(async (req: Request, res: Response) => {
  const storeId = await centreStoreId(req);
  const expense = await expensesService.createExpense(storeId, req.body as CreateExpenseInput, req.user!.id);
  res.status(201).json({ success: true, expense });
});

export const updateExpenseHandler = asyncHandler(async (req: Request, res: Response) => {
  const storeId = await centreStoreId(req);
  const expense = await expensesService.updateExpense(
    req.params.id as string,
    storeId,
    req.body as UpdateExpenseInput,
    req.user!.id,
  );
  res.json({ success: true, expense });
});
