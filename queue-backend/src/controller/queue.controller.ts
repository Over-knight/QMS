import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import Session from '../models/Session';
import QueueEntry from '../models/QueueEntry';
import Service from '../models/Service';
import { calcDynamicAvgServiceTime } from '../utils/avgServiceTime';

// ─── Browse open sessions (supports ?department=<id> filter) ─
export const getSessions = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    // Build a filter for sessions that are open
    const filter: any = { status: 'Open' };

    let sessions = await Session.find(filter)
      .populate({ path: 'service', populate: { path: 'department' } })
      .sort({ startTime: 1 });

    // If ?department=<id> is provided, filter after population
    const { department } = req.query;
    if (department) {
      sessions = sessions.filter((s: any) => {
        const dept = s.service?.department;
        return dept && String(dept._id) === String(department);
      });
    }

    const result = await Promise.all(
      sessions.map(async (s) => {
        const count = await QueueEntry.countDocuments({
          session: s._id,
          waitlist: false,
        });
        return { ...s.toObject(), currentCount: count };
      })
    );

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Get single session detail ───────────────────────────
export const getSessionById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const session = await Session.findById(req.params.sessionId)
      .populate({ path: 'service', populate: { path: 'department' } });

    if (!session) {
      res.status(404).json({ message: 'Session not found' });
      return;
    }

    const currentCount = await QueueEntry.countDocuments({
      session: session._id,
      waitlist: false,
    });

    const waitingCount = await QueueEntry.countDocuments({
      session: session._id,
      status: { $in: ['Waiting', 'Called'] },
    });

    // Dynamic average from last 5 completed sessions of this service
    const avgTime = await calcDynamicAvgServiceTime(String(session.service));

    res.json({
      ...session.toObject(),
      currentCount,
      slotsLeft: Math.max(0, session.capacity - currentCount),
      waitingCount,
      estWaitMinutes: waitingCount * avgTime,
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Join a session queue ────────────────────────────────
export const joinSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const userId = req.user!._id;

    // 1. Validate session
    const session = await Session.findById(sessionId);
    if (!session || session.status !== 'Open') {
      res.status(400).json({ message: 'Session not available' });
      return;
    }

    // 2. Check if user already joined
    const existing = await QueueEntry.findOne({ session: sessionId, user: userId });
    if (existing) {
      res.status(400).json({ message: 'You already joined this session', entry: existing });
      return;
    }

    // 3. Count current non-waitlist entries
    const currentCount = await QueueEntry.countDocuments({
      session: sessionId,
      waitlist: false,
    });

    const isFull = currentCount >= session.capacity;
    const position = isFull
      ? await QueueEntry.countDocuments({ session: sessionId }) + 1
      : currentCount + 1;

    // 4. Create entry
    const entry = await QueueEntry.create({
      session: sessionId,
      user: userId,
      position,
      waitlist: isFull,
      status: 'Waiting',
    });

    // 5. Estimate wait time (dynamic from last 5 sessions)
    const avgTime = await calcDynamicAvgServiceTime(String(session.service));
    const peopleAhead = position - 1;
    const estWaitMinutes = peopleAhead * avgTime;

    // 6. Broadcast to admin dashboard so new entry appears instantly
    const io = req.app.get('io');
    if (io) {
      io.to(`session:${sessionId}`).emit('studentJoined', {
        entryId: entry._id,
        userId: entry.user,
        position,
        waitlist: isFull,
      });
    }

    res.status(201).json({
      entry,
      waitlist: isFull,
      position,
      estWaitMinutes,
      message: isFull
        ? 'Session full — you have been added to the waitlist'
        : `You are #${position} in the queue`,
    });
  } catch (error: any) {
    if (error.code === 11000) {
      res.status(400).json({ message: 'You already joined this session' });
      return;
    }
    res.status(500).json({ message: error.message });
  }
};

// ─── Get my position & wait time for a session ──────────
export const getPosition = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const userId = req.user!._id;

    const entry = await QueueEntry.findOne({ session: sessionId, user: userId });
    if (!entry) {
      res.status(404).json({ message: 'You are not in this queue' });
      return;
    }

    const ahead = await QueueEntry.countDocuments({
      session: sessionId,
      position: { $lt: entry.position },
      status: { $in: ['Waiting', 'Called'] },
    });

    const session = await Session.findById(sessionId);
    const avgTime = session
      ? await calcDynamicAvgServiceTime(String(session.service))
      : 10;

    res.json({
      position: entry.position,
      status: entry.status,
      waitlist: entry.waitlist,
      peopleAhead: ahead,
      estWaitMinutes: ahead * avgTime,
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Leave / cancel my queue entry ──────────────────────
export const leaveSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const userId = req.user!._id;

    const entry = await QueueEntry.findOneAndDelete({ session: sessionId, user: userId });
    if (!entry) {
      res.status(404).json({ message: 'You are not in this queue' });
      return;
    }

    // Broadcast to admin dashboard
    const io = req.app.get('io');
    if (io) {
      io.to(`session:${sessionId}`).emit('studentLeft', {
        entryId: entry._id,
        userId: entry.user,
        position: entry.position,
      });
    }

    res.json({ message: 'You have left the queue' });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ─── My active queue entries ────────────────────────────
export const getMyEntries = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entries = await QueueEntry.find({
      user: req.user!._id,
      status: { $in: ['Waiting', 'Called', 'Serving'] },
    })
      .populate({
        path: 'session',
        populate: { path: 'service', populate: { path: 'department' } },
      })
      .sort({ createdAt: -1 });

    res.json(entries);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};
