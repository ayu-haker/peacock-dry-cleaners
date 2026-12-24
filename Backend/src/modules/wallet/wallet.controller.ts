import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import * as walletService from './wallet.service';
import type { TopUpInput } from './wallet.service';

export const getWalletHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await walletService.getWallet(req.params.id as string, req.storeFilter ?? {});
  res.json({ success: true, ...result });
});

export const topUpWalletHandler = asyncHandler(async (req: Request, res: Response) => {
  const result = await walletService.topUpWallet(
    req.params.id as string,
    req.storeFilter ?? {},
    req.body as TopUpInput,
    req.user!.id,
  );
  res.status(201).json({ success: true, ...result });
});
