import Session from '../models/Session';
import QueueEntry from '../models/QueueEntry';
import NoShowWaitlist from '../models/NoShowWaitlist';
import Notification from '../models/Notification';

export type JoinResult =
  | { type: 'slot'; entry: { id: string; queue_number: number; assigned_time: Date; session_id: string } }
  | { type: 'waitlist'; position: number };

/**
 * Compute assigned time for a slot: session date + start_time + (queue_number - 1) * slot_duration minutes.
 */
function assignedTimeForSlot(
  sessionDate: Date,
  startTime: Date,
  slotDurationMinutes: number,
  queueNumber: number
): Date {
  const start = new Date(sessionDate);
  start.setHours(startTime.getHours(), startTime.getMinutes(), startTime.getSeconds(), 0);
  const minutes = (queueNumber - 1) * slotDurationMinutes;
  return new Date(start.getTime() + minutes * 60 * 1000);
}

/**
 * Student joins queue.
 * If session is full, adds to NoShowWaitlist.
 */
export async function joinQueue(
  sessionId: string,
  studentId: string,
  _priorityLevel?: 'routine' | 'urgent' | 'emergency'
): Promise<JoinResult> {
  const session = await Session.findById(sessionId);
  if (!session) throw new Error('Session not found');

  // Check for existing entry
  const existingEntry = await QueueEntry.findOne({
    session_id: sessionId,
    student_id: studentId,
    status: { $nin: ['cancelled', 'no_show'] },
  });
  if (existingEntry) throw new Error('You are already in this queue');

  // Check for existing waitlist entry
  const existingWaitlist = await NoShowWaitlist.findOne({
    session_id: sessionId,
    student_id: studentId,
    status: 'waiting',
  });
  if (existingWaitlist) throw new Error('You are already on the waitlist');

  const count = session.total_enrolled;
  const capacity = session.capacity;

  if (count >= capacity) {
    // Add to waitlist
    const waitlistCount = await NoShowWaitlist.countDocuments({
      session_id: sessionId,
      status: 'waiting',
    });
    await NoShowWaitlist.create({
      session_id: sessionId,
      student_id: studentId,
      status: 'waiting',
    });
    return { type: 'waitlist', position: waitlistCount + 1 };
  }

  // Determine queue number
  const lastEntry = await QueueEntry.findOne({
    session_id: sessionId,
    status: { $in: ['waiting', 'serving'] },
  }).sort({ queue_number: -1 });
  const queueNumber = lastEntry ? lastEntry.queue_number + 1 : 1;

  const sessionDate = new Date(session.date);
  sessionDate.setHours(0, 0, 0, 0);
  const assignedTime = assignedTimeForSlot(sessionDate, session.start_time, session.slot_duration, queueNumber);

  const entry = await QueueEntry.create({
    session_id: sessionId,
    student_id: studentId,
    queue_number: queueNumber,
    assigned_time: assignedTime,
    priority_level: 'routine',
    status: 'waiting',
  });

  await Session.findByIdAndUpdate(sessionId, { $inc: { total_enrolled: 1 } });

  // Create notification
  await Notification.create({
    student_id: studentId,
    entry_id: entry._id,
    message: `You are in the queue for ${session.title}. Queue number: ${queueNumber}. Estimated time: ${assignedTime.toLocaleString()}.`,
    type: 'confirmation',
  });

  return {
    type: 'slot',
    entry: {
      id: String(entry._id),
      queue_number: entry.queue_number,
      assigned_time: entry.assigned_time,
      session_id: String(entry.session_id),
    },
  };
}

/**
 * Renumber all waiting/serving entries to 1, 2, 3, ... (no gaps) and update assigned_time.
 */
export async function compactQueue(sessionId: string): Promise<void> {
  const session = await Session.findById(sessionId).select('date start_time slot_duration current_serving');
  if (!session) return;

  const entries = await QueueEntry.find({
    session_id: sessionId,
    status: { $in: ['waiting', 'serving'] },
  })
    .sort({ queue_number: 1 })
    .select('_id queue_number status');

  if (entries.length === 0) return;

  const sessionDate = new Date(session.date);
  sessionDate.setHours(0, 0, 0, 0);

  for (let i = 0; i < entries.length; i++) {
    const newNumber = i + 1;
    const assignedTime = assignedTimeForSlot(sessionDate, session.start_time, session.slot_duration, newNumber);
    await QueueEntry.findByIdAndUpdate(entries[i]._id, {
      queue_number: newNumber,
      assigned_time: assignedTime,
    });
  }

  const servingEntry = entries.find((e) => e.status === 'serving');
  const newCurrentServing = servingEntry ? entries.indexOf(servingEntry) + 1 : 0;
  if (session.current_serving !== newCurrentServing) {
    await Session.findByIdAndUpdate(sessionId, { current_serving: newCurrentServing });
  }
}

/**
 * Promote first waiting student from no_show_waitlist: assign slot, create queue_entry.
 */
export async function promoteFromWaitlist(sessionId: string): Promise<{
  entry: { id: string; queue_number: number; assigned_time: Date; student_id: string };
  student_id: string;
} | null> {
  const first = await NoShowWaitlist.findOne({
    session_id: sessionId,
    status: 'waiting',
  }).sort({ joined_at: 1 });
  if (!first) return null;

  const session = await Session.findById(sessionId);
  if (!session) return null;

  const sessionDate = new Date(session.date);
  sessionDate.setHours(0, 0, 0, 0);

  const lastEntry = await QueueEntry.findOne({
    session_id: sessionId,
    status: { $in: ['waiting', 'serving'] },
  }).sort({ queue_number: -1 });
  const queueNumber = lastEntry ? lastEntry.queue_number + 1 : 1;

  const assignedTime = assignedTimeForSlot(sessionDate, session.start_time, session.slot_duration, queueNumber);

  const entry = await QueueEntry.create({
    session_id: sessionId,
    student_id: first.student_id,
    queue_number: queueNumber,
    assigned_time: assignedTime,
    priority_level: 'routine',
    status: 'waiting',
  });

  await NoShowWaitlist.findByIdAndUpdate(first._id, { status: 'promoted', promoted_at: new Date() });
  await Session.findByIdAndUpdate(sessionId, { $inc: { total_enrolled: 1 } });

  await Notification.create({
    student_id: first.student_id,
    entry_id: entry._id,
    message: `You have been promoted from the waitlist for ${session.title}. Your queue number is ${queueNumber}. Estimated time: ${assignedTime.toLocaleString()}.`,
    type: 'promotion',
  });

  return {
    entry: {
      id: String(entry._id),
      queue_number: entry.queue_number,
      assigned_time: entry.assigned_time,
      student_id: String(first.student_id),
    },
    student_id: String(first.student_id),
  };
}

/**
 * Admin sets priority on a queue entry. When priority_enabled and level is urgent/emergency,
 * reorders the queue: emergency = move to front (#1), urgent = move to #2.
 */
export async function setEntryPriority(
  sessionId: string,
  entryId: string,
  priorityLevel: 'routine' | 'urgent' | 'emergency'
): Promise<void> {
  const session = await Session.findById(sessionId).select('priority_enabled date start_time slot_duration current_serving');
  if (!session) throw new Error('Session not found');

  if (!session.priority_enabled) {
    await QueueEntry.findOneAndUpdate(
      { _id: entryId, session_id: sessionId },
      { priority_level: priorityLevel }
    );
    return;
  }

  const entry = await QueueEntry.findOne({
    _id: entryId,
    session_id: sessionId,
    status: { $in: ['waiting', 'serving'] },
  });
  if (!entry) throw new Error('Queue entry not found');

  await QueueEntry.findByIdAndUpdate(entryId, { priority_level: priorityLevel });

  if (priorityLevel === 'routine') return;

  const entries = await QueueEntry.find({
    session_id: sessionId,
    status: { $in: ['waiting', 'serving'] },
  })
    .sort({ queue_number: 1 })
    .select('_id queue_number status');

  if (entries.length <= 1) return;

  const sessionDate = new Date(session.date);
  sessionDate.setHours(0, 0, 0, 0);

  const targetIndex = entries.findIndex((e) => String(e._id) === entryId);
  if (targetIndex < 0) return;

  const target = entries[targetIndex];
  const others = entries.filter((_: any, i: number) => i !== targetIndex);

  const newOrder = priorityLevel === 'emergency'
    ? [target, ...others]
    : [others[0], target, ...others.slice(1)];

  for (let i = 0; i < newOrder.length; i++) {
    const newNumber = i + 1;
    const assignedTime = assignedTimeForSlot(sessionDate, session.start_time, session.slot_duration, newNumber);
    await QueueEntry.findByIdAndUpdate(newOrder[i]._id, {
      queue_number: newNumber,
      assigned_time: assignedTime,
    });
  }

  const servingIndex = newOrder.findIndex((e: any) => e.status === 'serving');
  const newCurrentServing = servingIndex >= 0 ? servingIndex + 1 : 0;
  await Session.findByIdAndUpdate(sessionId, { current_serving: newCurrentServing });
}
