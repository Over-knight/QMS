import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import Department from '../models/Department';
import Service from '../models/Service';
import Session from '../models/Session';
import QueueEntry from '../models/QueueEntry';

// ═══════════════════════════════════════════════════════════
// DEPARTMENT CRUD
// ═══════════════════════════════════════════════════════════
export const createDepartment = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const dept = await Department.create(req.body);
    res.status(201).json(dept);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const getDepartments = async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const depts = await Department.find().sort({ name: 1 });
    res.json(depts);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// SERVICE CRUD
// ═══════════════════════════════════════════════════════════
export const createService = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const service = await Service.create(req.body);
    res.status(201).json(service);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const getServices = async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const services = await Service.find().populate('department').sort({ name: 1 });
    res.json(services);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// SESSION CRUD
// ═══════════════════════════════════════════════════════════
export const createSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const session = await Session.create(req.body);
    res.status(201).json(session);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const getAdminSessions = async (_req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sessions = await Session.find()
      .populate({ path: 'service', populate: { path: 'department' } })
      .sort({ startTime: -1 });
    res.json(sessions);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// QUEUE MANAGEMENT
// ═══════════════════════════════════════════════════════════
export const getSessionQueue = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entries = await QueueEntry.find({ session: req.params.sessionId })
      .populate('user', 'name email')
      .sort({ position: 1 });
    res.json(entries);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const callNext = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;

    // Mark current "Serving" entry as Completed (if any)
    const serving = await QueueEntry.findOne({ session: sessionId, status: 'Serving' });
    if (serving) {
      serving.status = 'Completed';
      serving.completedAt = new Date();
      await serving.save();
    }

    // Find the next "Waiting" entry (lowest position, non-waitlist first)
    const next = await QueueEntry.findOne({
      session: sessionId,
      status: 'Waiting',
      waitlist: false,
    }).sort({ position: 1 });

    if (!next) {
      // Try from waitlist
      const waitlisted = await QueueEntry.findOne({
        session: sessionId,
        status: 'Waiting',
        waitlist: true,
      }).sort({ position: 1 });

      if (!waitlisted) {
        res.json({ message: 'No more students in the queue' });
        return;
      }

      waitlisted.status = 'Called';
      waitlisted.calledAt = new Date();
      waitlisted.waitlist = false;
      await waitlisted.save();

      const populated = await waitlisted.populate('user', 'name email');

      const io = req.app.get('io');
      if (io) {
        io.to(`session:${sessionId}`).emit('studentCalled', {
          entryId: waitlisted._id,
          userId: waitlisted.user,
          position: waitlisted.position,
        });
      }

      res.json({ message: 'Called next student (from waitlist)', entry: populated });
      return;
    }

    next.status = 'Called';
    next.calledAt = new Date();
    await next.save();

    const populated = await next.populate('user', 'name email');

    const io = req.app.get('io');
    if (io) {
      io.to(`session:${sessionId}`).emit('studentCalled', {
        entryId: next._id,
        userId: next.user,
        position: next.position,
      });
    }

    res.json({ message: 'Called next student', entry: populated });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const markServing = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entry = await QueueEntry.findById(req.params.entryId);
    if (!entry || entry.status !== 'Called') {
      res.status(400).json({ message: 'Entry not in Called state' });
      return;
    }

    entry.status = 'Serving';
    await entry.save();
    res.json(entry);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const markNoShow = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entry = await QueueEntry.findById(req.params.entryId);
    if (!entry) {
      res.status(404).json({ message: 'Entry not found' });
      return;
    }

    entry.status = 'No-Show';
    await entry.save();
    res.json(entry);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

export const closeSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;

    const session = await Session.findById(sessionId);
    if (!session) {
      res.status(404).json({ message: 'Session not found' });
      return;
    }

    session.status = 'Closed';
    await session.save();

    await QueueEntry.updateMany(
      { session: sessionId, status: { $in: ['Waiting', 'Called'] } },
      { status: 'No-Show' }
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`session:${sessionId}`).emit('sessionClosed', { sessionId });
    }

    res.json({ message: 'Session closed' });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Mark a student as Completed (standalone) ───────────
export const completeEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const entry = await QueueEntry.findById(req.params.entryId);
    if (!entry || entry.status !== 'Serving') {
      res.status(400).json({ message: 'Entry not in Serving state' });
      return;
    }

    entry.status = 'Completed';
    entry.completedAt = new Date();
    await entry.save();

    // Notify all clients in the session room
    const io = req.app.get('io');
    if (io) {
      io.to(`session:${entry.session}`).emit('studentCompleted', {
        entryId: entry._id,
        userId: entry.user,
      });
    }

    res.json(entry);
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// ANALYTICS
// ═══════════════════════════════════════════════════════════
export const getSessionAnalytics = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;

    const entries = await QueueEntry.find({ session: sessionId });
    const total = entries.length;
    const completed = entries.filter((e) => e.status === 'Completed');
    const noShows = entries.filter((e) => e.status === 'No-Show');

    let avgServiceTimeMs = 0;
    const withTimes = completed.filter((e) => e.calledAt && e.completedAt);
    if (withTimes.length > 0) {
      const totalMs = withTimes.reduce(
        (sum, e) => sum + (e.completedAt!.getTime() - e.calledAt!.getTime()),
        0
      );
      avgServiceTimeMs = totalMs / withTimes.length;
    }

    res.json({
      totalJoined: total,
      totalServed: completed.length,
      totalNoShows: noShows.length,
      noShowRate: total > 0 ? ((noShows.length / total) * 100).toFixed(1) + '%' : '0%',
      throughput: total > 0 ? ((completed.length / total) * 100).toFixed(1) + '%' : '0%',
      avgServiceTimeMinutes: (avgServiceTimeMs / 60000).toFixed(1),
    });
  } catch (error: any) {
    res.status(500).json({ message: error.message });
  }
};
