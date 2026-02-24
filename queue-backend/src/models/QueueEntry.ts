import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IQueueEntry extends Document {
  _id: Types.ObjectId;
  session_id: Types.ObjectId;
  student_id: Types.ObjectId;
  queue_number: number;
  assigned_time: Date;
  priority_level: 'routine' | 'urgent' | 'emergency';
  status: 'waiting' | 'serving' | 'completed' | 'no_show' | 'cancelled';
  reminder_sent: boolean;
  joined_at: Date;
  served_at?: Date;
}

const QueueEntrySchema = new Schema<IQueueEntry>(
  {
    session_id: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    student_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    queue_number: { type: Number, required: true },
    assigned_time: { type: Date, required: true },
    priority_level: {
      type: String,
      enum: ['routine', 'urgent', 'emergency'],
      default: 'routine',
    },
    status: {
      type: String,
      enum: ['waiting', 'serving', 'completed', 'no_show', 'cancelled'],
      default: 'waiting',
    },
    reminder_sent: { type: Boolean, default: false },
    joined_at: { type: Date, default: Date.now },
    served_at: { type: Date },
  },
  {
    timestamps: false,
    toJSON: {
      virtuals: true,
      transform(_doc: any, ret: any) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
      },
    },
    toObject: {
      virtuals: true,
      transform(_doc: any, ret: any) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
      },
    },
  }
);

// A student can only have one active entry per session
QueueEntrySchema.index({ session_id: 1, student_id: 1 });
// Fast queue ordering
QueueEntrySchema.index({ session_id: 1, queue_number: 1 });

// Virtual populate for student
QueueEntrySchema.virtual('student', {
  ref: 'User',
  localField: 'student_id',
  foreignField: '_id',
  justOne: true,
});

// Virtual populate for session
QueueEntrySchema.virtual('session', {
  ref: 'Session',
  localField: 'session_id',
  foreignField: '_id',
  justOne: true,
});

export default mongoose.model<IQueueEntry>('QueueEntry', QueueEntrySchema);
