import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.middleware';
import { listCourseOptions, createCourse } from '../controller/public.controller';

const router = Router();

// Public — for registration dropdown
router.get('/options', listCourseOptions);

// Admin — create course
router.post('/', protect, authorize('superadmin', 'dept_admin'), createCourse);

export default router;
