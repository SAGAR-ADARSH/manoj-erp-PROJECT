import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import AppError from '../utils/AppError.js';
import { signToken, hashToken, decodeExpiry } from '../utils/jwt.js';
import { adminDto, studentDto, teacherDto } from './dto.js';

const userInclude = {
  studentProfile: true,
  teacherProfile: true,
};

const toPublicUser = (user) => {
  if (user.role === 'STUDENT') return studentDto({ ...user.studentProfile, user });
  if (user.role === 'ADMIN') return adminDto(user);
  return teacherDto(user);
};

/**
 * Login accepts an email, a student roll number or a teacher employee id.
 * The role in the body must match the account's real role.
 */
export const login = async ({ identifier, password, role }) => {
  const raw = String(identifier ?? '').trim();
  if (!raw) throw AppError.badRequest('Email or roll number is required');

  const wantedRole = String(role ?? '').toUpperCase();

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: raw.toLowerCase() },
        { studentProfile: { rollNumber: raw } },
        { teacherProfile: { employeeId: raw } },
      ],
    },
    include: userInclude,
  });

  // Same message for unknown user and wrong password - no account enumeration.
  if (!user) throw AppError.unauthorized('Invalid credentials');

  if (wantedRole && user.role !== wantedRole) {
    throw AppError.forbidden(
      `This account is registered as ${user.role.toLowerCase()}. Switch the role tab and try again.`,
    );
  }

  const ok = await bcrypt.compare(String(password ?? ''), user.passwordHash);
  if (!ok) throw AppError.unauthorized('Invalid credentials');

  if (!user.isActive) throw AppError.forbidden('Account is disabled');

  const token = signToken(user);
  return { token, tokenType: 'Bearer', user: toPublicUser(user) };
};

export const me = async (userId) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: userInclude });
  if (!user) throw AppError.notFound('User not found');
  return toPublicUser(user);
};

export const logout = async (token) => {
  if (!token) return { revoked: false };
  const tokenHash = hashToken(token);
  await prisma.revokedToken.upsert({
    where: { tokenHash },
    update: {},
    create: { tokenHash, expiresAt: decodeExpiry(token) },
  });
  return { revoked: true };
};

export const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw AppError.notFound('User not found');

  const ok = await bcrypt.compare(String(currentPassword ?? ''), user.passwordHash);
  if (!ok) throw AppError.unauthorized('Current password is incorrect');

  const passwordHash = await bcrypt.hash(String(newPassword), env.bcryptRounds);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  return { updated: true };
};

export const hashPassword = (plain) => bcrypt.hash(plain, env.bcryptRounds);

export default { login, me, logout, changePassword, hashPassword };
