import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

export const signToken = (user) =>
  jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn },
  );

export const verifyToken = (token) => jwt.verify(token, env.jwtSecret);

/** Logout stores a hash, never the raw token. */
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const decodeExpiry = (token) => {
  const decoded = jwt.decode(token);
  return decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 60 * 60 * 1000);
};
