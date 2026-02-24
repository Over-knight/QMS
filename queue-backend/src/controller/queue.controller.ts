import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.middleware';
import Session from '../models/Session';
import QueueEntry from '../models/QueueEntry';
import NoShowWaitlist from '../models/NoShowWaitlist';
import { joinQueue as joinQueueService, promoteFromWaitlist, compactQueue } from '../services/queue.service';
import * as socketService from '../services/socket.service';

/**
 * Ensure session exists, is OPEN or ACTIVE, and student has access.
 */
async function getSessionForStudent(sessionId: string, user: any) {
  const session = await Session.findById(sessionId).populate('department');
  if (!session) return { session: null, error: 'Session not found' };
  if (session.state !== 'OPEN' && session.state !== 'ACTIVE') {
    return { session: null, error: 'Session is not open for joining' };
  }
  if (session.visibility === 'RESTRICTED') {
    const deptName = (session as any).department?.name;
    if (deptName !== user.department && deptName !== user.faculty) {
      return { session: null, error: 'You do not have access to this session' };
    }
  }
  return { session, error: null };
}

// ─── GET /sessions — student: list OPEN/ACTIVE sessions ─
export const listSessionsForStudent = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (user.role !== 'student') {
      res.status(403).json({ status: 'error', message: 'Students only' });
      return;
    }

    const sessions = await Session.find({
      state: { $in: ['OPEN', 'ACTIVE'] },
    })
      .populate('department')
      .sort({ date: 1, start_time: 1 });

    // Filter RESTRICTED sessions: student must match dept/faculty
    const filtered = sessions.filter((s: any) => {
      if (s.visibility === 'OPEN') return true;
      const deptName = s.department?.name;
      return deptName === user.department || deptName === user.faculty;
    });

    res.json({ status: 'success', data: { sessions: filtered } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── GET /sessions/my-entries — student queue entries + waitlists ─
export const getMyQueueEntries = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (user.role !== 'student') {
      res.status(403).json({ status: 'error', message: 'Students only' });
      return;
    }

    const entries = await QueueEntry.find({ student_id: user._id })
      .populate({
        path: 'session_id',
        populate: { path: 'department' },
        model: 'Session',
      })
      .sort({ joined_at: -1 });

    // Map to include session as nested object
    const mappedEntries = entries.map((e: any) => {
      const obj = e.toObject();
      obj.session = obj.session_id;
      delete obj.session_id;
      return obj;
    });

    const waitlistRows = await NoShowWaitlist.find({
      student_id: user._id,
      status: 'waiting',
    })
      .populate({
        path: 'session_id',
        populate: { path: 'department' },
        model: 'Session',
      })
      .sort({ joined_at: 1 });

    const waitlists: any[] = [];
    for (const row of waitlistRows) {
      const position = await NoShowWaitlist.countDocuments({
        session_id: row.session_id,
        status: 'waiting',
        joined_at: { $lte: row.joined_at },
      });
      const rowObj = row.toObject();
      waitlists.push({
        sessionId: String(rowObj.session_id?._id || rowObj.session_id),
        session: rowObj.session_id,
        position,
      });
    }

    res.json({ status: 'success', data: { entries: mappedEntries, waitlists } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── GET /sessions/:id — student: session details ─
export const getSessionByIdForStudent = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (user.role !== 'student') {
      res.status(403).json({ status: 'error', message: 'Students only' });
      return;
    }
    const id = req.params.id as string;
    const session = await Session.findById(id).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (session.state !== 'OPEN' && session.state !== 'ACTIVE') {
      res.status(404).json({ status: 'error', message: 'Session not found or not open' });
      return;
    }
    if (session.visibility === 'RESTRICTED') {
      const deptName = (session as any).department?.name;
      if (deptName !== user.department && deptName !== user.faculty) {
        res.status(403).json({ status: 'error', message: 'You do not have access to this session' });
        return;
      }
    }
    res.json({ status: 'success', data: { session } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── POST /sessions/:sessionId/queue/join — student joins queue ─
export const joinQueue = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    if (user.role !== 'student') {
      res.status(403).json({ status: 'error', message: 'Students only' });
      return;
    }
    const sessionId = req.params.sessionId as string;
    const { priority_level: priorityLevel } = req.body;

    const { session, error } = await getSessionForStudent(sessionId, user);
    if (error || !session) {
      res.status(error === 'Session not found' ? 404 : 403).json({ status: 'error', message: error });
      return;
    }

    const result = await joinQueueService(sessionId, String(user._id), priorityLevel || 'routine');

    if (result.type === 'slot') {
      const waitingCount = await QueueEntry.countDocuments({ session_id: sessionId, status: 'waiting' });
      socketService.queueUpdate(sessionId, {
        currentServing: session.current_serving ?? 0,
        totalWaiting: waitingCount,
        estimatedWaitMinutes: waitingCount * (session.slot_duration ?? 15),
      });

      res.status(201).json({
        status: 'success',
        data: {
          type: 'slot',
          entry: result.entry,
          message: `You are in the queue. Queue number: ${result.entry.queue_number}.`,
        },
      });
    } else {
      res.status(201).json({
        status: 'success',
        data: {
          type: 'waitlist',
          position: result.position,
          message: `Session is full. You are on the waitlist at position ${result.position}.`,
        },
      });
    }
  } catch (err: any) {
    if (err.message === 'Session not found') {
      res.status(404).json({ status: 'error', message: 'Session not found.' });
      return;
    }
    if (err.message?.includes('already in this queue') || err.message?.includes('already on the waitlist')) {
      res.status(400).json({ status: 'error', message: err.message });
      return;
    }
    res.status(500).json({ status: 'error', message: "We couldn't add you to the queue. Please try again." });
  }
};

// ─── GET /sessions/:sessionId/queue — queue state (position, estimated wait) ─
export const getQueueState = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const sessionId = req.params.sessionId as string;
    const { session, error } = await getSessionForStudent(sessionId, user);
    if (error || !session) {
      res.status(error === 'Session not found' ? 404 : 403).json({ status: 'error', message: error });
      return;
    }

    const myEntry = await QueueEntry.findOne({
      session_id: sessionId,
      student_id: user._id,
      status: { $nin: ['cancelled', 'no_show'] },
    });

    const currentServing = session.current_serving ?? 0;
    const waitingCount = await QueueEntry.countDocuments({ session_id: sessionId, status: 'waiting' });
    const slotDuration = session.slot_duration;

    let position: number | null = null;
    let estimatedWaitMinutes: number | null = null;
    if (myEntry) {
      position = myEntry.queue_number - currentServing;
      if (position > 0) estimatedWaitMinutes = position * slotDuration;
    }

    res.json({
      status: 'success',
      data: {
        currentServing,
        totalWaiting: waitingCount,
        position: position ?? null,
        estimatedWaitMinutes: estimatedWaitMinutes ?? null,
        slotDuration,
      },
    });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── GET /sessions/:sessionId/queue/my-entry — student's own entry or waitlist ─
export const getMyEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const sessionId = req.params.sessionId as string;
    const { session, error } = await getSessionForStudent(sessionId, user);
    if (error || !session) {
      res.status(error === 'Session not found' ? 404 : 403).json({ status: 'error', message: error });
      return;
    }

    const entry = await QueueEntry.findOne({
      session_id: sessionId,
      student_id: user._id,
      status: { $nin: ['cancelled', 'no_show'] },
    });

    const waitlistEntry = await NoShowWaitlist.findOne({
      session_id: sessionId,
      student_id: user._id,
      status: 'waiting',
    });

    if (entry) {
      const positionAhead = await QueueEntry.countDocuments({
        session_id: sessionId,
        status: 'waiting',
        queue_number: { $lt: entry.queue_number },
      });
      res.json({
        status: 'success',
        data: {
          type: 'slot',
          entry: {
            id: String(entry._id),
            queue_number: entry.queue_number,
            assigned_time: entry.assigned_time,
            status: entry.status,
            positionAhead,
          },
        },
      });
      return;
    }

    if (waitlistEntry) {
      const position = await NoShowWaitlist.countDocuments({
        session_id: sessionId,
        status: 'waiting',
        joined_at: { $lte: waitlistEntry.joined_at },
      });
      res.json({
        status: 'success',
        data: { type: 'waitlist', position, joined_at: waitlistEntry.joined_at },
      });
      return;
    }

    res.json({ status: 'success', data: { type: null, entry: null } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── DELETE /sessions/:sessionId/queue/cancel — student cancels ─
export const cancelEntry = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const sessionId = req.params.sessionId as string;
    const { session, error } = await getSessionForStudent(sessionId, user);
    if (error || !session) {
      res.status(error === 'Session not found' ? 404 : 403).json({ status: 'error', message: error });
      return;
    }

    // Check waitlist first
    const waitlistEntry = await NoShowWaitlist.findOne({
      session_id: sessionId,
      student_id: user._id,
      status: 'waiting',
    });
    if (waitlistEntry) {
      await NoShowWaitlist.findByIdAndUpdate(waitlistEntry._id, { status: 'expired' });
      res.json({ status: 'success', data: { message: 'Removed from waitlist' } });
      return;
    }

    // Check queue entry
    const entry = await QueueEntry.findOne({
      session_id: sessionId,
      student_id: user._id,
      status: { $in: ['waiting', 'serving'] },
    });
    if (!entry) {
      res.status(404).json({ status: 'error', message: 'No queue or waitlist entry to cancel' });
      return;
    }

    await QueueEntry.findByIdAndUpdate(entry._id, { status: 'cancelled' });
    await Session.findByIdAndUpdate(sessionId, { $inc: { total_enrolled: -1 } });

    await compactQueue(sessionId);

    // Promote from waitlist if possible
    const promoted = await promoteFromWaitlist(sessionId);
    if (promoted) {
      socketService.slotAssigned(promoted.student_id, {
        queueNumber: promoted.entry.queue_number,
        assignedTime: promoted.entry.assigned_time.toISOString(),
      });
    }

    const updatedSession = await Session.findById(sessionId).select('current_serving slot_duration');
    const waitingCount = await QueueEntry.countDocuments({ session_id: sessionId, status: 'waiting' });
    socketService.queueUpdate(sessionId, {
      currentServing: updatedSession?.current_serving ?? 0,
      totalWaiting: waitingCount,
      estimatedWaitMinutes: waitingCount * (updatedSession?.slot_duration ?? 15),
    });

    res.json({ status: 'success', data: { message: 'Entry cancelled' } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};
