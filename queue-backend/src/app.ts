import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import http from 'http';
import cors from 'cors';
import connectDB from './config/db';
import { initSocket } from './socket';
import { startCronJobs } from './jobs/reminderCron';

// Route imports
import authRoutes from './routes/auth';
import sessionRoutes from './routes/queue';
import adminRoutes from './routes/admin';
import departmentRoutes from './routes/departments';
import courseRoutes from './routes/courses';

const app = express();
const server = http.createServer(app);

// ─── Middleware ───────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ─── Socket.io ───────────────────────────────────────────
const io = initSocket(server);
app.set('io', io);

// ─── Routes ──────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({ status: 'success', message: 'QMS API is running' });
});

// All routes under /api/v1
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/sessions', sessionRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/departments', departmentRoutes);
app.use('/api/v1/courses', courseRoutes);

// ─── Start ───────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    startCronJobs();
  });
});

export default app;
