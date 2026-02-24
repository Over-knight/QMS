import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { AuthRequest } from '../middleware/auth.middleware';
import Department from '../models/Department';
import Session from '../models/Session';
import QueueEntry from '../models/QueueEntry';
import SessionLog from '../models/SessionLog';
import User from '../models/User';
import Course from '../models/Course';
import { compactQueue, promoteFromWaitlist, setEntryPriority } from '../services/queue.service';
import * as socketService from '../services/socket.service';

const SALT_ROUNDS = 12;

const VALID_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['OPEN'],
  OPEN: ['ACTIVE', 'CLOSED'],
  ACTIVE: ['PAUSED', 'CLOSED'],
  PAUSED: ['ACTIVE'],
  CLOSED: [],
};

function canAccessSession(user: any, session: any): boolean {
  if (user.role === 'superadmin') return true;
  if (user.role === 'lecturer' && String(session.created_by) === String(user._id)) return true;
  if (user.role === 'dept_admin' && String(session.department_id) === String(user.department_id)) return true;
  return false;
}

// ═══════════════════════════════════════════════════════════
// DEPARTMENTS (admin)
// ═══════════════════════════════════════════════════════════
export const listDepartments = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    let departments;
    if (user.role === 'lecturer') {
      if (!user.department_id) {
        res.status(403).json({ status: 'error', message: 'Lecturer has no department assigned.' });
        return;
      }
      departments = await Department.find({ _id: user.department_id }).sort({ name: 1 });
    } else {
      departments = await Department.find().sort({ name: 1 });
    }
    res.json({ status: 'success', data: { departments } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// SESSION CRUD
// ═══════════════════════════════════════════════════════════
export const listSessions = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!._id;
    const sessions = await Session.find({ created_by: userId })
      .populate('department')
      .sort({ date: -1, created_at: -1 });
    res.json({ status: 'success', data: { sessions } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

export const createSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const { title, department_id, date, start_time, capacity, slot_duration, visibility, priority_enabled } = req.body;

    if (!title?.trim() || !department_id || !date || !start_time || capacity == null || slot_duration == null) {
      res.status(400).json({ status: 'error', message: 'title, department_id, date, start_time, capacity, slot_duration are required' });
      return;
    }

    if (user.role === 'lecturer' && String(user.department_id) !== department_id) {
      res.status(403).json({ status: 'error', message: 'Lecturer can only create sessions for their department' });
      return;
    }
    if (user.role === 'dept_admin' && String(user.department_id) !== department_id) {
      res.status(403).json({ status: 'error', message: 'You can only create sessions for your department' });
      return;
    }

    const vis = user.role === 'lecturer'
      ? (visibility === 'OPEN' ? 'OPEN' : 'RESTRICTED')
      : (visibility === 'RESTRICTED' ? 'RESTRICTED' : 'OPEN');

    const startTimeStr = start_time.includes(':') && start_time.length <= 5 ? start_time + ':00' : start_time;
    const startTimeDate = new Date(`${date}T${startTimeStr}`);
    if (isNaN(startTimeDate.getTime())) {
      res.status(400).json({ status: 'error', message: 'Invalid start_time format (use HH:mm or HH:mm:ss)' });
      return;
    }

    const session = await Session.create({
      title: title.trim(),
      department_id,
      created_by: user._id,
      date: new Date(date),
      start_time: startTimeDate,
      capacity: Number(capacity),
      slot_duration: Number(slot_duration),
      visibility: vis,
      priority_enabled: Boolean(priority_enabled),
    });

    const populated = await Session.findById(session._id).populate('department');
    res.status(201).json({ status: 'success', data: { session: populated } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

export const getSessionById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const session = await Session.findById(id).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }
    res.json({ status: 'success', data: { session } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── PATCH /admin/sessions/:id/state — transition state ─
export const updateSessionState = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { state: newState } = req.body;
    if (!newState) {
      res.status(400).json({ status: 'error', message: 'state is required' });
      return;
    }

    const session = await Session.findById(id);
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }

    const allowed = VALID_TRANSITIONS[session.state];
    if (!allowed || !allowed.includes(newState)) {
      res.status(400).json({
        status: 'error',
        message: `Invalid transition: ${session.state} → ${newState}. Allowed: ${allowed?.join(', ') || 'none'}`,
      });
      return;
    }

    await Session.findByIdAndUpdate(id, { state: newState });
    await SessionLog.create({
      session_id: id,
      admin_id: req.user!._id,
      action: 'state_changed',
      metadata: { from: session.state, to: newState },
    });

    const updated = await Session.findById(id).populate('department');
    res.json({ status: 'success', data: { session: updated } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── DELETE /admin/sessions/:id — only if DRAFT ─
export const deleteSession = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const session = await Session.findById(id);
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }
    if (session.state !== 'DRAFT') {
      res.status(400).json({ status: 'error', message: 'Can only delete sessions in DRAFT state' });
      return;
    }
    await Session.findByIdAndDelete(id);
    res.json({ status: 'success', data: { deleted: true } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ═══════════════════════════════════════════════════════════
// QUEUE MANAGEMENT
// ═══════════════════════════════════════════════════════════

// ─── GET /admin/sessions/:id/queue — admin: full queue list ─
export const getSessionQueue = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sessionId = req.params.id as string;
    const session = await Session.findById(sessionId).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }

    const entries = await QueueEntry.find({ session_id: sessionId })
      .sort({ queue_number: 1 })
      .populate('student');

    res.json({
      status: 'success',
      data: {
        session: {
          id: String(session._id),
          title: session.title,
          current_serving: session.current_serving ?? 0,
          state: session.state,
        },
        entries,
      },
    });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── POST /admin/sessions/:id/queue/next — call next student ─
export const callNext = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sessionId = req.params.id as string;
    const session = await Session.findById(sessionId).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }
    if (session.state !== 'ACTIVE') {
      res.status(400).json({ status: 'error', message: 'Session must be ACTIVE to call next' });
      return;
    }

    const currentServing = session.current_serving ?? 0;
    const now = new Date();

    // Find next waiting entry
    const nextEntry = await QueueEntry.findOne({
      session_id: sessionId,
      status: 'waiting',
      queue_number: { $gt: currentServing },
    }).sort({ queue_number: 1 });

    if (!nextEntry) {
      res.status(400).json({ status: 'error', message: 'No one waiting in queue' });
      return;
    }

    // Auto-complete previous serving entry
    const previousServing = await QueueEntry.findOne({
      session_id: sessionId,
      status: 'serving',
    });
    if (previousServing) {
      await QueueEntry.findByIdAndUpdate(previousServing._id, { status: 'completed', served_at: now });
    }

    // Update next entry to serving
    await QueueEntry.findByIdAndUpdate(nextEntry._id, { status: 'serving' });
    await Session.findByIdAndUpdate(sessionId, { current_serving: nextEntry.queue_number });
    await SessionLog.create({
      session_id: sessionId,
      admin_id: req.user!._id,
      action: 'called',
      metadata: { queue_number: nextEntry.queue_number, student_id: String(nextEntry.student_id) },
    });

    const waitingCount = await QueueEntry.countDocuments({ session_id: sessionId, status: 'waiting' });
    socketService.queueUpdate(sessionId, {
      currentServing: nextEntry.queue_number,
      totalWaiting: waitingCount,
      estimatedWaitMinutes: waitingCount * session.slot_duration,
    });

    // Notify student 3 positions ahead
    const threeAhead = await QueueEntry.findOne({
      session_id: sessionId,
      status: 'waiting',
      queue_number: nextEntry.queue_number + 3,
    });
    if (threeAhead) {
      socketService.yourTurnSoon(sessionId, String(threeAhead.student_id), {
        positionsAhead: 3,
        estimatedMinutes: 3 * session.slot_duration,
      });
    }

    res.json({
      status: 'success',
      data: { currentServing: nextEntry.queue_number, student_id: String(nextEntry.student_id) },
    });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── POST /admin/sessions/:id/queue/complete — mark current as done ─
export const markCurrentDone = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sessionId = req.params.id as string;
    const session = await Session.findById(sessionId).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }
    if (session.state !== 'ACTIVE') {
      res.status(400).json({ status: 'error', message: 'Session must be ACTIVE' });
      return;
    }

    const servingEntry = await QueueEntry.findOne({ session_id: sessionId, status: 'serving' });
    if (!servingEntry) {
      res.status(400).json({ status: 'error', message: 'No one is currently being served' });
      return;
    }

    await QueueEntry.findByIdAndUpdate(servingEntry._id, { status: 'completed', served_at: new Date() });
    await Session.findByIdAndUpdate(sessionId, { current_serving: 0 });
    await SessionLog.create({
      session_id: sessionId,
      admin_id: req.user!._id,
      action: 'completed',
      metadata: { queue_number: servingEntry.queue_number, student_id: String(servingEntry.student_id) },
    });

    const waitingCount = await QueueEntry.countDocuments({ session_id: sessionId, status: 'waiting' });
    socketService.queueUpdate(sessionId, {
      currentServing: 0,
      totalWaiting: waitingCount,
      estimatedWaitMinutes: waitingCount * session.slot_duration,
    });

    res.json({ status: 'success', data: { message: 'Marked as done', queue_number: servingEntry.queue_number } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── POST /admin/sessions/:id/queue/skip — skip/no-show a student ─
export const skipStudent = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sessionId = req.params.id as string;
    const { queue_number: queueNumber } = req.body;
    const session = await Session.findById(sessionId).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }
    if (!queueNumber) {
      res.status(400).json({ status: 'error', message: 'queue_number is required' });
      return;
    }

    const entry = await QueueEntry.findOne({
      session_id: sessionId,
      queue_number: queueNumber,
      status: { $in: ['waiting', 'serving'] },
    });
    if (!entry) {
      res.status(404).json({ status: 'error', message: 'Queue entry not found' });
      return;
    }

    await QueueEntry.findByIdAndUpdate(entry._id, { status: 'no_show' });
    await Session.findByIdAndUpdate(sessionId, { $inc: { total_enrolled: -1 } });
    await SessionLog.create({
      session_id: sessionId,
      admin_id: req.user!._id,
      action: 'skipped',
      metadata: { queue_number: queueNumber, student_id: String(entry.student_id) },
    });

    await compactQueue(sessionId);

    socketService.studentNoShow(String(session.department_id), {
      sessionId,
      queueNumber,
      studentId: String(entry.student_id),
    });

    // Promote from waitlist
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

    res.json({ status: 'success', data: { skipped: queueNumber, promoted: !!promoted } });
  } catch (error: any) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// ─── PATCH /admin/sessions/:id/queue/entries/:entryId/priority ─
export const setEntryPriorityHandler = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const sessionId = req.params.id as string;
    const entryId = req.params.entryId as string;
    const { priority_level: priorityLevel } = req.body;

    if (!priorityLevel || !['routine', 'urgent', 'emergency'].includes(priorityLevel)) {
      res.status(400).json({ status: 'error', message: 'priority_level must be routine, urgent, or emergency' });
      return;
    }

    const session = await Session.findById(sessionId).populate('department');
    if (!session) {
      res.status(404).json({ status: 'error', message: 'Session not found' });
      return;
    }
    if (!canAccessSession(req.user!, session)) {
      res.status(403).json({ status: 'error', message: 'Access denied' });
      return;
    }
    if (session.state !== 'ACTIVE' && session.state !== 'OPEN') {
      res.status(400).json({ status: 'error', message: 'Session must be OPEN or ACTIVE' });
      return;
    }

    await setEntryPriority(sessionId, entryId, priorityLevel);

    const updatedSession = await Session.findById(sessionId).select('current_serving slot_duration');
    const waitingCount = await QueueEntry.countDocuments({ session_id: sessionId, status: 'waiting' });
    socketService.queueUpdate(sessionId, {
      currentServing: updatedSession?.current_serving ?? 0,
      totalWaiting: waitingCount,
      estimatedWaitMinutes: waitingCount * (updatedSession?.slot_duration ?? 15),
      message: priorityLevel !== 'routine'
        ? 'Queue order was updated (priority). Your position may have changed.'
        : undefined,
    });

    res.json({ status: 'success', data: { priority_level: priorityLevel } });
  } catch (err: any) {
    if (err.message === 'Session not found' || err.message === 'Queue entry not found') {
      res.status(404).json({ status: 'error', message: err.message });
      return;
    }
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// ═══════════════════════════════════════════════════════════
// USER MANAGEMENT (superadmin only)
// ═══════════════════════════════════════════════════════════
export const createAdminUser = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { email, password, full_name, role, department_id, course_id } = req.body;

    if (!email?.trim() || !password || !full_name?.trim() || !role) {
      res.status(400).json({ status: 'error', message: 'email, password, full_name, and role are required' });
      return;
    }
    if (role !== 'dept_admin' && role !== 'lecturer') {
      res.status(400).json({ status: 'error', message: 'role must be dept_admin or lecturer' });
      return;
    }
    if (role === 'dept_admin' && !department_id) {
      res.status(400).json({ status: 'error', message: 'department_id is required for dept_admin' });
      return;
    }
    if (role === 'lecturer' && !course_id) {
      res.status(400).json({ status: 'error', message: 'course_id is required for lecturer' });
      return;
    }

    let resolvedDepartmentId: string | null = null;
    if (role === 'dept_admin') {
      resolvedDepartmentId = department_id;
    } else if (role === 'lecturer') {
      const course = await Course.findById(course_id);
      if (!course) {
        res.status(400).json({ status: 'error', message: 'Invalid course_id' });
        return;
      }
      // Find or create department matching course name
      let dept = await Department.findOne({ name: course.name });
      if (!dept) {
        dept = await Department.create({
          name: course.name,
          description: `Course / programme: ${course.name}`,
          created_by: req.user!._id,
        });
      }
      resolvedDepartmentId = String(dept._id);
    }

    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await User.create({
      email: email.trim().toLowerCase(),
      password_hash,
      full_name: full_name.trim(),
      role,
      department_id: resolvedDepartmentId || undefined,
    });

    res.status(201).json({ status: 'success', data: { user } });
  } catch (err: any) {
    if (err.code === 11000) {
      res.status(409).json({ status: 'error', message: 'A user with this email already exists.' });
      return;
    }
    res.status(500).json({ status: 'error', message: err.message });
  }
};
