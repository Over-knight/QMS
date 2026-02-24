import { Router } from 'express';
import { protect } from '../middleware/auth.middleware';
import {
  listSessionsForStudent,
  getMyQueueEntries,
  getSessionByIdForStudent,
  joinQueue,
  getQueueState,
  getMyEntry,
  cancelEntry,
} from '../controller/queue.controller';

const router = Router();

// All student session routes require authentication
router.use(protect);

// Session browsing
router.get('/', listSessionsForStudent);
router.get('/my-entries', getMyQueueEntries);
router.get('/:id', getSessionByIdForStudent);

// Queue actions (nested under session)
router.post('/:sessionId/queue/join', joinQueue);
router.get('/:sessionId/queue', getQueueState);
router.get('/:sessionId/queue/my-entry', getMyEntry);
router.delete('/:sessionId/queue/cancel', cancelEntry);

export default router;
