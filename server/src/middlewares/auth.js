import { prisma } from '../config/prisma.js';
import AppError from '../utils/AppError.js';
import { verifyToken, hashToken } from '../utils/jwt.js';

/**
 * authenticateToken - verifies the Bearer JWT, rejects revoked tokens,
 * loads the user and attaches `req.user = { id, role, email, fullName }`.
 */
export const authenticateToken = async (req, _res, next) => {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      throw AppError.unauthorized('Missing or malformed Authorization header');
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch (err) {
      throw AppError.unauthorized(
        err.name === 'TokenExpiredError' ? 'Session expired, please log in again' : 'Invalid token',
      );
    }

    const revoked = await prisma.revokedToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (revoked) throw AppError.unauthorized('Token has been revoked');

    const user = await prisma.user.findUnique({
      where: { id: Number(payload.sub) },
      select: { id: true, email: true, role: true, fullName: true, isActive: true },
    });

    if (!user) throw AppError.unauthorized('User no longer exists');
    if (!user.isActive) throw AppError.forbidden('Account is disabled');

    req.user = user;
    req.token = token;
    next();
  } catch (err) {
    next(err);
  }
};

/** authorizeRole('STUDENT') / authorizeRole('TEACHER','ADMIN') */
export const authorizeRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(AppError.unauthorized());
  if (!roles.includes(req.user.role)) {
    return next(AppError.forbidden(`This endpoint requires role: ${roles.join(' or ')}`));
  }
  return next();
};

export default { authenticateToken, authorizeRole };
