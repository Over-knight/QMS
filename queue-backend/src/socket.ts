import { Server } from 'socket.io';
import http from 'http';
import jwt from 'jsonwebtoken';
import { setIO } from './services/socket.service';

export const initSocket = (server: http.Server): Server => {
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  // Register io instance in socket service so controllers can emit
  setIO(io);

  // ─── Auth middleware for sockets ──────────────────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) {
      return next(new Error('Authentication required'));
    }
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET as string) as { userId: string };
      (socket as any).userId = decoded.userId;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  // Helper: extract an id from either a plain string or an object like { sessionId } / { userId }
  function extractId(payload: any, key: string): string {
    if (typeof payload === 'string') return payload;
    if (payload && typeof payload === 'object' && payload[key]) return String(payload[key]);
    return String(payload);
  }

  // ─── Connection handler ──────────────────────────────
  io.on('connection', (socket) => {
    const userId = (socket as any).userId;
    console.log(`Socket connected: ${socket.id} (user: ${userId})`);

    // Auto-join personal room
    socket.join(`user_${userId}`);

    // Client joins a session room — frontend sends { sessionId } or plain string
    socket.on('join_session_room', (data: any) => {
      const sessionId = extractId(data, 'sessionId');
      socket.join(`session_${sessionId}`);
      console.log(`Socket ${socket.id} joined session_${sessionId}`);
    });

    // Client leaves a session room — frontend sends { sessionId } or plain string
    socket.on('leave_session_room', (data: any) => {
      const sessionId = extractId(data, 'sessionId');
      socket.leave(`session_${sessionId}`);
    });

    // Client explicitly joins their user room — frontend sends { userId }
    socket.on('join_user_room', (data: any) => {
      const uid = extractId(data, 'userId');
      socket.join(`user_${uid}`);
      console.log(`Socket ${socket.id} joined user_${uid}`);
    });

    // Admin joins admin room for their department
    socket.on('join_admin_room', (data: any) => {
      const departmentId = extractId(data, 'departmentId');
      socket.join(`admin_${departmentId}`);
      console.log(`Socket ${socket.id} joined admin_${departmentId}`);
    });

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};
