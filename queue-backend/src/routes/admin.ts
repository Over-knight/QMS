import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.middleware';
import {
  createDepartment,
  getDepartments,
  createService,
  getServices,
  createSession,
  getAdminSessions,
  getSessionQueue,
  callNext,
  markServing,
  markNoShow,
  completeEntry,
  closeSession,
  getSessionAnalytics,
} from '../controller/admin.controller';

const router = Router();

// All admin routes: must be authenticated + Admin role
router.use(protect, authorize('Admin'));

// Departments
router.post('/departments', createDepartment);
router.get('/departments', getDepartments);

// Services
router.post('/services', createService);
router.get('/services', getServices);

// Sessions
router.post('/sessions', createSession);
router.get('/sessions', getAdminSessions);

// Queue management
router.get('/sessions/:sessionId/queue', getSessionQueue);
router.post('/sessions/:sessionId/call-next', callNext);
router.patch('/entries/:entryId/serve', markServing);
router.patch('/entries/:entryId/complete', completeEntry);
router.patch('/entries/:entryId/no-show', markNoShow);
router.patch('/sessions/:sessionId/close', closeSession);

// Analytics
router.get('/sessions/:sessionId/analytics', getSessionAnalytics);

export default router;
