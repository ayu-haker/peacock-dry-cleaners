import type { Request, Response } from 'express';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/asyncHandler';
import * as usersService from './users.service';

export const loginHandler = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body as { email: string; password: string };
  const { token, user } = await usersService.login(email, password);

  res.cookie(env.cookieName, token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({ success: true, user });
});

export const logoutHandler = asyncHandler(async (_req: Request, res: Response) => {
  res.clearCookie(env.cookieName);
  res.json({ success: true });
});

export const meHandler = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, user: req.user ?? null });
});

export const profileHandler = asyncHandler(async (req: Request, res: Response) => {
  const profile = await usersService.getProfile(req.user!.id);
  res.json({ success: true, profile });
});

export const listStoreUsersHandler = asyncHandler(async (req: Request, res: Response) => {
  const users = await usersService.listStoreUsers(req.params.storeId as string);
  res.json({ success: true, users });
});

export const listUsersHandler = asyncHandler(async (req: Request, res: Response) => {
  const users = await usersService.listUsers(req.user!);
  res.json({ success: true, users });
});

export const createUserHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = await usersService.createUser(req.body as usersService.CreateUserInput, req.user!);
  res.status(201).json({ success: true, user });
});

export const updateUserHandler = asyncHandler(async (req: Request, res: Response) => {
  const user = await usersService.updateUser(
    req.params.id as string,
    req.body as usersService.UpdateUserInput,
    req.user!,
  );
  res.json({ success: true, user });
});

export const resetPasswordHandler = asyncHandler(async (req: Request, res: Response) => {
  const { password } = req.body as { password: string };
  const user = await usersService.resetUserPassword(req.params.id as string, password, req.user!);
  res.json({ success: true, user });
});

export const updateAvatarHandler = asyncHandler(async (req: Request, res: Response) => {
  const { avatarUrl } = req.body as { avatarUrl: string | null };
  const profile = await usersService.updateOwnAvatar(req.user!.id, avatarUrl ?? null);
  res.json({ success: true, profile });
});

export const updateProfileHandler = asyncHandler(async (req: Request, res: Response) => {
  const profile = await usersService.updateOwnProfile(
    req.user!.id,
    req.body as usersService.UpdateOwnProfileInput,
  );
  res.json({ success: true, profile });
});

export const changePasswordHandler = asyncHandler(async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
  await usersService.changeOwnPassword(req.user!.id, currentPassword, newPassword);
  res.json({ success: true });
});
