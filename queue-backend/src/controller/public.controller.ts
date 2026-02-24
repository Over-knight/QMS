import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import Department from '../models/Department';
import Course from '../models/Course';

// ═══════════════════════════════════════════════════════════
// DEPARTMENTS — public
// ═══════════════════════════════════════════════════════════
export const listDepartmentsPublic = async (_req: Request, res: Response): Promise<void> => {
  try {
    const departments = await Department.find().sort({ name: 1 });
    res.json({ status: 'success', data: { departments } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

export const createDepartment = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name, description } = req.body;
    if (!name?.trim()) {
      res.status(400).json({ status: 'error', message: 'name is required' });
      return;
    }
    const dept = await Department.create({
      name: name.trim(),
      description: description?.trim(),
      created_by: req.user!._id,
    });
    res.status(201).json({ status: 'success', data: { department: dept } });
  } catch (error: any) {
    if (error.code === 11000) {
      res.status(409).json({ status: 'error', message: 'Department already exists' });
      return;
    }
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// COURSES — for registration dropdown
// ═══════════════════════════════════════════════════════════
export const listCourseOptions = async (_req: Request, res: Response): Promise<void> => {
  try {
    const courses = await Course.find().sort({ name: 1 });
    res.json({ status: 'success', data: { courses } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

export const createCourse = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name } = req.body;
    if (!name?.trim()) {
      res.status(400).json({ status: 'error', message: 'name is required' });
      return;
    }
    const course = await Course.create({ name: name.trim() });
    res.status(201).json({ status: 'success', data: { course } });
  } catch (error: any) {
    if (error.code === 11000) {
      res.status(409).json({ status: 'error', message: 'Course already exists' });
      return;
    }
    res.status(500).json({ status: 'error', message: error.message });
  }
};
