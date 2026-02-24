import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IQueueEntry extends Document {
  session: Types.ObjectId;
  user: Types.ObjectId;
  status: 'Waiting' | 'Called' | 'Serving' | 'Completed' | 'No-Show';
  position: number;
  waitlist: boolean;
  calledAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const QueueEntrySchema = new Schema<IQueueEntry>(
  {
    session: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['Waiting', 'Called', 'Serving', 'Completed', 'No-Show'],
      default: 'Waiting',
    },
    position: { type: Number, required: true },
    waitlist: { type: Boolean, default: false },
    calledAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

// Compound index: a user can only join a session once
QueueEntrySchema.index({ session: 1, user: 1 }, { unique: true });
// Fast lookup for queue ordering
QueueEntrySchema.index({ session: 1, position: 1 });

export default mongoose.model<IQueueEntry>('QueueEntry', QueueEntrySchema);
