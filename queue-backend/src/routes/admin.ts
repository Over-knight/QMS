import { Router } from 'express';
import { protect, authorize } from '../middleware/auth.middleware';
import {
  listDepartments,
  listSessions,
  createSession,
  getSessionById,
  updateSessionState,
  deleteSession,
  getSessionQueue,
  callNext,
  markCurrentDone,
  skipStudent,
  setEntryPriorityHandler,
  createAdminUser,
} from '../controller/admin.controller';

const router = Router();

// All admin routes require auth + admin roles
router.use(protect, authorize('dept_admin', 'lecturer', 'superadmin'));

// Departments (admin-scoped list)
router.get('/departments', listDepartments);

// Sessions CRUD
router.get('/sessions', listSessions);
router.post('/sessions', createSession);
router.get('/sessions/:id', getSessionById);
router.patch('/sessions/:id/state', updateSessionState);
router.delete('/sessions/:id', deleteSession);

// Queue management
router.get('/sessions/:id/queue', getSessionQueue);
router.post('/sessions/:id/queue/next', callNext);
router.post('/sessions/:id/queue/complete', markCurrentDone);
router.post('/sessions/:id/queue/skip', skipStudent);
router.patch('/sessions/:id/queue/entries/:entryId/priority', setEntryPriorityHandler);

// User management (superadmin only)
router.post('/users', authorize('superadmin'), createAdminUser);

export default router;
