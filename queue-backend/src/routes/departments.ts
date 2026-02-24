import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.middleware';
import { listDepartmentsPublic, createDepartment } from '../controller/public.controller';

const router = Router();

// Public — no auth required
router.get('/', listDepartmentsPublic);

// Admin — create department
router.post('/', protect, authorize('superadmin', 'dept_admin'), createDepartment);

export default router;
