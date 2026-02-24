import cron from 'node-cron';
import { Server } from 'socket.io';
import QueueEntry from '../models/QueueEntry';
import Session from '../models/Session';
import { calcDynamicAvgServiceTime } from '../utils/avgServiceTime';

/**
 * Start background cron jobs.
 *
 * Runs every minute and checks all open sessions.
 * For students who are ≤ 3 positions away from being called,
 * emit a Socket.io "reminder" event so the frontend can show
 * a heads-up notification ("You're almost up — head to the counter!").
 */
export const startCronJobs = (io: Server): void => {
  // ─── Reminder job: runs every minute ───────────────────
  cron.schedule('* * * * *', async () => {
    try {
      const openSessions = await Session.find({ status: 'Open' }).select('_id service');

      for (const session of openSessions) {
        const sessionId = String(session._id);

        // Find the lowest position currently Waiting (next to be called)
        const nextWaiting = await QueueEntry.findOne({
          session: sessionId,
          status: 'Waiting',
          waitlist: false,
        })
          .sort({ position: 1 })
          .select('position');

        if (!nextWaiting) continue;

        const basePos = nextWaiting.position;
        const avgTime = await calcDynamicAvgServiceTime(String(session.service));

        // Find students within 3 positions of being called and still Waiting
        const nearbyEntries = await QueueEntry.find({
          session: sessionId,
          status: 'Waiting',
          waitlist: false,
          position: { $gte: basePos, $lte: basePos + 2 },
        }).select('_id user position');

        for (const entry of nearbyEntries) {
          const positionsAway = entry.position - basePos;
          const estMinutes = positionsAway * avgTime;

          // Emit a personal reminder to the user's socket room
          io.to(`user:${entry.user}`).emit('queueReminder', {
            sessionId,
            entryId: entry._id,
            positionsAway,
            estWaitMinutes: Math.round(estMinutes),
            message:
              positionsAway === 0
                ? "You're next! Please head to the counter."
                : `You're ${positionsAway} away — approximately ${Math.round(estMinutes)} min.`,
          });
        }
      }
    } catch (error) {
      console.error('Cron reminder error:', error);
    }
  });

  console.log('Cron jobs started (queue reminders every minute)');
};
