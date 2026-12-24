import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as storesService from './stores.service';
import type { CreateStoreInput, UpdateStoreInput } from './stores.service';

export const createStoreHandler = asyncHandler(async (req: Request, res: Response) => {
  const { store, owner } = await storesService.createStoreWithOwner(
    req.body as CreateStoreInput,
    req.user!.id,
  );

  res.status(201).json({
    success: true,
    store,
    owner: {
      id: owner._id,
      name: owner.name,
      email: owner.email,
      phone: owner.phone,
      role: owner.role,
      storeId: owner.storeId,
    },
  });
});

export const listStoresHandler = asyncHandler(async (_req: Request, res: Response) => {
  const stores = await storesService.listStores();
  res.json({ success: true, stores });
});

export const updateStoreHandler = asyncHandler(async (req: Request, res: Response) => {
  const store = await storesService.updateStore(req.params.id as string, req.body as UpdateStoreInput);
  res.json({ success: true, store });
});

export const deactivateStoreHandler = asyncHandler(async (req: Request, res: Response) => {
  const store = await storesService.setStoreActive(req.params.id as string, false, req.user!.id);
  res.json({ success: true, store });
});

export const reactivateStoreHandler = asyncHandler(async (req: Request, res: Response) => {
  const store = await storesService.setStoreActive(req.params.id as string, true, req.user!.id);
  res.json({ success: true, store });
});

export const deleteStoreHandler = asyncHandler(async (req: Request, res: Response) => {
  await storesService.deleteStore(req.params.id as string, req.user!.id);
  res.json({ success: true });
});
