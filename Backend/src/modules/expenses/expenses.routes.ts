import { Router } from 'express';
import { requireCapability } from '../../middlewares/authGuard';
import { validate } from '../../middlewares/validate';
import {
  createExpenseHandler,
  exportExpensesHandler,
  listExpensesHandler,
  updateExpenseHandler,
} from './expenses.controller';
import {
  createExpenseValidation,
  listExpensesValidation,
  updateExpenseValidation,
} from './expenses.validation';

const router = Router();

// Expenses are money — only money-trusted users (and HQ) may see or record them.
// Tenancy is resolved in the controller from the session (each centre's own).
router.use(requireCapability('view_money'));

router.get('/', listExpensesValidation, validate, listExpensesHandler);
router.get('/export', listExpensesValidation, validate, exportExpensesHandler);
router.post('/', createExpenseValidation, validate, createExpenseHandler);
router.patch('/:id', updateExpenseValidation, validate, updateExpenseHandler);

export default router;
