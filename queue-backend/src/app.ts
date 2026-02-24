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
import queueRoutes from './routes/queue';
import adminRoutes from './routes/admin';

const app = express();
const server = http.createServer(app);

// ─── Middleware ───────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ─── Socket.io ───────────────────────────────────────────
const io = initSocket(server);
app.set('io', io); // makes io accessible via req.app.get('io') in routes

// ─── Routes ──────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({ message: 'QMS API is running' });
});

app.use('/api/auth', authRoutes);
app.use('/api/queue', queueRoutes);
app.use('/api/admin', adminRoutes);

// ─── Start ───────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    startCronJobs(io);
  });
});

export default app;
