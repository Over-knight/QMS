import { Router } from 'express';
import { protect } from '../middleware/auth.middleware';
import { register, login, refresh, getMe } from '../controller/auth.controller';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refresh);
router.get('/me', protect, getMe);

export default router;
