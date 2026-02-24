import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import User, { IUser } from '../models/User';

// Extend Express Request to carry the authenticated user
export interface AuthRequest extends Request {
  user?: IUser;
}

/**
 * Verify JWT (access_token) and attach user to request.
 * Expects header: Authorization: Bearer <access_token>
 */
export const protect = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ status: 'error', message: 'Not authorized — no token' });
      return;
    }

    const token = header.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as { userId: string };

    const user = await User.findById(decoded.userId);
    if (!user) {
      res.status(401).json({ status: 'error', message: 'Not authorized — user not found' });
      return;
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ status: 'error', message: 'Not authorized — token invalid' });
  }
};

/**
 * Restrict to specific roles
 */
export const authorize = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ status: 'error', message: 'Forbidden — insufficient role' });
      return;
    }
    next();
  };
};
