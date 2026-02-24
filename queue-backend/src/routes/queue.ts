import { Router } from 'express';
import { protect } from '../middleware/auth.middleware';
import {
  getSessions,
  getSessionById,
  joinSession,
  getPosition,
  leaveSession,
  getMyEntries,
} from '../controller/queue.controller';

const router = Router();

// All queue routes require authentication
router.use(protect);

router.get('/sessions', getSessions);
router.get('/sessions/:sessionId', getSessionById);
router.post('/join/:sessionId', joinSession);
router.get('/position/:sessionId', getPosition);
router.delete('/leave/:sessionId', leaveSession);
router.get('/my-entries', getMyEntries);

export default router;
