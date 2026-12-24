import { Router } from 'express';
import { requireCapability } from '../../middlewares/authGuard';
import { storeScope } from '../../middlewares/storeScope';
import { validate } from '../../middlewares/validate';
import {
  createCustomerHandler,
  getCustomerHandler,
  listCustomersHandler,
  updateCustomerHandler,
} from './customers.controller';
import {
  createCustomerValidation,
  getCustomerValidation,
  listCustomersValidation,
  updateCustomerValidation,
} from './customers.validation';
import { getWalletHandler, topUpWalletHandler } from '../wallet/wallet.controller';
import { topUpValidation, walletIdValidation } from '../wallet/wallet.validation';

const router = Router();

// storeScope: super_admin sees all stores' customers (oversight, §13); every
// other role is pinned to their own store (GUARDRAIL #7 — tenant from session).
router.use(storeScope);

// Order-takers need to read customers to build an order; editing needs manage_customers.
const canSeeCustomers = requireCapability('manage_customers', 'manage_orders');
router.get('/', canSeeCustomers, listCustomersValidation, validate, listCustomersHandler);
router.get('/:id', canSeeCustomers, getCustomerValidation, validate, getCustomerHandler);
router.post('/', requireCapability('manage_customers'), createCustomerValidation, validate, createCustomerHandler);
router.patch('/:id', requireCapability('manage_customers'), updateCustomerValidation, validate, updateCustomerHandler);

// Prepaid wallet — money, so gated by view_money.
router.get('/:id/wallet', requireCapability('view_money'), walletIdValidation, validate, getWalletHandler);
router.post('/:id/wallet/topup', requireCapability('view_money'), topUpValidation, validate, topUpWalletHandler);

export default router;
