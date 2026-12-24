import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as addonsService from './addon.service';

export const listAddonsHandler = asyncHandler(async (req: Request, res: Response) => {
  const addons = await addonsService.listAddons(req.user!.storeId);
  res.json({ success: true, addons });
});

export const createAddonHandler = asyncHandler(async (req: Request, res: Response) => {
  const addon = await addonsService.createAddon(
    req.body as addonsService.CreateAddonInput,
    req.user!.role,
    req.user!.storeId,
    req.user!.id,
  );
  res.status(201).json({ success: true, addon });
});

export const deleteAddonHandler = asyncHandler(async (req: Request, res: Response) => {
  await addonsService.deleteAddon(req.params.id as string, req.user!.role, req.user!.storeId);
  res.json({ success: true });
});
