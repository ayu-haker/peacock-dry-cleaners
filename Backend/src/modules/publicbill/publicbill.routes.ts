import { Router } from 'express';
import { publicBillHandler } from './publicbill.controller';

// Mounted at /api/public (allowlisted in authGuard as a GET /public/* prefix).
const router = Router();

router.get('/orders/:id/bill', publicBillHandler);

export default router;
