import Session from '../models/Session';
import QueueEntry from '../models/QueueEntry';
import Service from '../models/Service';

/**
 * Calculate the average service time (in minutes) by looking at
 * the last 5 completed sessions for a given service.
 *
 * Formula: mean of (completedAt − calledAt) for all completed entries
 * across those sessions.
 *
 * Falls back to service.avgServiceTime if no historical data exists.
 */
export const calcDynamicAvgServiceTime = async (serviceId: string): Promise<number> => {
  try {
    // Find the last 5 closed sessions for this service
    const recentSessions = await Session.find({
      service: serviceId,
      status: 'Closed',
    })
      .sort({ endTime: -1 })
      .limit(5)
      .select('_id');

    if (recentSessions.length === 0) {
      // No history — use the static default on the service doc
      const svc = await Service.findById(serviceId);
      return svc?.avgServiceTime || 10;
    }

    const sessionIds = recentSessions.map((s) => s._id);

    // Get all completed entries that have both calledAt and completedAt
    const entries = await QueueEntry.find({
      session: { $in: sessionIds },
      status: 'Completed',
      calledAt: { $ne: null },
      completedAt: { $ne: null },
    }).select('calledAt completedAt');

    if (entries.length === 0) {
      const svc = await Service.findById(serviceId);
      return svc?.avgServiceTime || 10;
    }

    const totalMs = entries.reduce(
      (sum, e) => sum + (e.completedAt!.getTime() - e.calledAt!.getTime()),
      0
    );

    const avgMinutes = totalMs / entries.length / 60000;

    // Sanity clamp: at least 1 minute, at most 120 minutes
    return Math.max(1, Math.min(120, Math.round(avgMinutes * 10) / 10));
  } catch {
    return 10; // safe fallback
  }
};
