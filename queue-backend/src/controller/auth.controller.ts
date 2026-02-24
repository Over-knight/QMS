import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import Course from '../models/Course';
import { AuthRequest } from '../middleware/auth.middleware';

const SALT_ROUNDS = 12;

// ─── Register (student only) ────────────────────────────
export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { matric_number, email, password, full_name, phone, faculty, department } = req.body;

    if (!email?.trim() || !password || !full_name?.trim()) {
      res.status(400).json({ status: 'error', message: 'Email, password and full name are required' });
      return;
    }
    if (!matric_number?.trim()) {
      res.status(400).json({ status: 'error', message: 'Matric number is required for student registration' });
      return;
    }
    const departmentTrimmed = department?.trim();
    if (!departmentTrimmed) {
      res.status(400).json({ status: 'error', message: 'Course / programme is required for student registration' });
      return;
    }

    // Validate that the selected course exists
    const validCourse = await Course.findOne({ name: departmentTrimmed });
    if (!validCourse) {
      res.status(400).json({ status: 'error', message: 'Course must be one of the listed options. Please select from the dropdown.' });
      return;
    }

    // Check for existing user
    const existing = await User.findOne({
      $or: [{ email: email.trim().toLowerCase() }, { matric_number: matric_number.trim() }],
    });
    if (existing) {
      res.status(400).json({ status: 'error', message: 'Email or matric number already registered' });
      return;
    }

    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await User.create({
      matric_number: matric_number.trim(),
      email: email.trim().toLowerCase(),
      password_hash,
      full_name: full_name.trim(),
      phone: phone?.trim() || undefined,
      role: 'student',
      faculty: faculty?.trim() || undefined,
      department: departmentTrimmed,
    });

    res.status(201).json({ status: 'success', data: { user } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── Login ──────────────────────────────────────────────
export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, matric_number, password } = req.body;

    const emailTrimmed = typeof email === 'string' ? email.trim() : '';
    const matricTrimmed = typeof matric_number === 'string' ? matric_number.trim() : '';

    if (!emailTrimmed && !matricTrimmed) {
      res.status(400).json({ status: 'error', message: 'Email or matric number required' });
      return;
    }
    if (!password || typeof password !== 'string') {
      res.status(400).json({ status: 'error', message: 'Password is required' });
      return;
    }

    const query = emailTrimmed
      ? { email: emailTrimmed.toLowerCase() }
      : { matric_number: matricTrimmed };

    const user = await User.findOne(query);
    if (!user) {
      res.status(401).json({ status: 'error', message: 'Invalid credentials' });
      return;
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      res.status(401).json({ status: 'error', message: 'Invalid credentials' });
      return;
    }

    const access_token = jwt.sign(
      { userId: String(user._id) },
      process.env.JWT_SECRET as string,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1h' } as jwt.SignOptions
    );
    const refresh_token = jwt.sign(
      { userId: String(user._id) },
      process.env.JWT_REFRESH_SECRET as string,
      { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' } as jwt.SignOptions
    );

    res.json({
      status: 'success',
      data: {
        access_token,
        refresh_token,
        expires_in: process.env.JWT_EXPIRES_IN || '1h',
      },
    });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── Refresh token ──────────────────────────────────────
export const refresh = async (req: Request, res: Response): Promise<void> => {
  try {
    const { refresh_token: token } = req.body;
    if (!token) {
      res.status(400).json({ status: 'error', message: 'Refresh token required' });
      return;
    }

    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET as string) as { userId: string };
    const user = await User.findById(decoded.userId);
    if (!user) {
      res.status(401).json({ status: 'error', message: 'Invalid refresh token' });
      return;
    }

    const access_token = jwt.sign(
      { userId: decoded.userId },
      process.env.JWT_SECRET as string,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1h' } as jwt.SignOptions
    );

    res.json({
      status: 'success',
      data: {
        access_token,
        expires_in: process.env.JWT_EXPIRES_IN || '1h',
      },
    });
  } catch (err: any) {
    if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
      res.status(401).json({ status: 'error', message: 'Invalid or expired refresh token' });
      return;
    }
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// ─── Get current user profile ───────────────────────────
export const getMe = async (req: AuthRequest, res: Response): Promise<void> => {
  res.json({ status: 'success', data: { user: req.user } });
};
