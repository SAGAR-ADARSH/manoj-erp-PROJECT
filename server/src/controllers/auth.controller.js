import * as authService from '../services/auth.service.js';
import { sendSuccess } from '../utils/response.js';
import asyncHandler from '../utils/asyncHandler.js';

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  return sendSuccess(res, result, 'Login successful');
});

export const logout = asyncHandler(async (req, res) => {
  const result = await authService.logout(req.token);
  return sendSuccess(res, result, 'Logged out');
});

export const me = asyncHandler(async (req, res) => {
  const user = await authService.me(req.user.id);
  return sendSuccess(res, user, 'Current user');
});

export const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.user.id, req.body);
  return sendSuccess(res, result, 'Password updated');
});

export default { login, logout, me, changePassword };
