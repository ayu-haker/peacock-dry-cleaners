import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError';
import { asyncHandler } from '../../utils/asyncHandler';
import * as customersService from './customers.service';
import type { CreateCustomerInput, UpdateCustomerInput } from './customers.service';

export const listCustomersHandler = asyncHandler(async (req: Request, res: Response) => {
  const { search, page, limit } = req.query as { search?: string; page?: number; limit?: number };
  const result = await customersService.listCustomers(req.storeFilter ?? {}, { search, page, limit });
  res.json({ success: true, ...result });
});

export const getCustomerHandler = asyncHandler(async (req: Request, res: Response) => {
  const customer = await customersService.getCustomer(req.params.id as string, req.storeFilter ?? {});
  res.json({ success: true, customer });
});

export const createCustomerHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user!.storeId) {
    throw ApiError.badRequest('Only a store-scoped user can create customers');
  }
  const customer = await customersService.createCustomer(
    req.user!.storeId,
    req.body as CreateCustomerInput,
    req.user!.id,
  );
  res.status(201).json({ success: true, customer });
});

export const updateCustomerHandler = asyncHandler(async (req: Request, res: Response) => {
  const customer = await customersService.updateCustomer(
    req.params.id as string,
    req.storeFilter ?? {},
    req.body as UpdateCustomerInput,
  );
  res.json({ success: true, customer });
});
