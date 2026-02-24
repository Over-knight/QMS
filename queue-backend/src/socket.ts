import { Server } from 'socket.io';
import http from 'http';
import jwt from 'jsonwebtoken';

export const initSocket = (server: http.Server): Server => {
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  // ─── Auth middleware for sockets ──────────────────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as { id: string };
      (socket as any).userId = decoded.id;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  // ─── Connection handler ──────────────────────────────
  io.on('connection', (socket) => {
    const userId = (socket as any).userId;
    console.log(`Socket connected: ${socket.id} (user: ${userId})`);

    // Auto-join a personal room so cron/reminders can target this user
    socket.join(`user:${userId}`);

    // Client joins a session room to receive updates
    socket.on('joinSession', (sessionId: string) => {
      socket.join(`session:${sessionId}`);
      console.log(`Socket ${socket.id} joined room session:${sessionId}`);
    });

    // Client leaves a session room
    socket.on('leaveSession', (sessionId: string) => {
      socket.leave(`session:${sessionId}`);
    });

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};
