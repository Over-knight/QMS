import cron from 'node-cron';
import QueueEntry from '../models/QueueEntry';
import Session from '../models/Session';
import Notification from '../models/Notification';
import * as socketService from '../services/socket.service';

/**
 * Start background cron jobs.
 *
 * Runs every minute and checks all ACTIVE sessions.
 * For students ≤ 3 positions away from being served,
 * emits a socket "your_turn_soon" event and creates a
 * Notification record.
 */
export const startCronJobs = (): void => {
  // ─── Reminder job: runs every minute ───────────────────
  cron.schedule('* * * * *', async () => {
    try {
      const activeSessions = await Session.find({ state: 'ACTIVE' }).select('_id slot_duration current_serving');

      for (const session of activeSessions) {
        const sessionId = String(session._id);
        const currentServing = session.current_serving ?? 0;

        // Find waiting entries within 3 positions of current serving
        const nearbyEntries = await QueueEntry.find({
          session_id: sessionId,
          status: 'waiting',
          queue_number: { $gt: currentServing, $lte: currentServing + 3 },
          reminder_sent: false,
        }).select('_id student_id queue_number');

        for (const entry of nearbyEntries) {
          const positionsAway = entry.queue_number - currentServing;
          const estMinutes = positionsAway * (session.slot_duration ?? 15);

          const message =
            positionsAway <= 1
              ? "You're next! Please head to the counter."
              : `You're ${positionsAway} away — approximately ${Math.round(estMinutes)} min.`;

          // Emit socket event
          socketService.yourTurnSoon(sessionId, String(entry.student_id), {
            positionsAhead: positionsAway,
            estimatedMinutes: Math.round(estMinutes),
          });

          // Create notification record
          await Notification.create({
            student_id: entry.student_id,
            entry_id: entry._id,
            message,
            type: 'reminder',
          });

          // Mark as reminded so we don't send again
          await QueueEntry.findByIdAndUpdate(entry._id, { reminder_sent: true });
        }
      }
    } catch (error) {
      console.error('Cron reminder error:', error);
    }
  });

  console.log('Cron jobs started (queue reminders every minute)');
};
