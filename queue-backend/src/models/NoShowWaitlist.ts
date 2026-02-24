import mongoose, { Schema, Document, Types } from 'mongoose';

export interface INoShowWaitlist extends Document {
  _id: Types.ObjectId;
  session_id: Types.ObjectId;
  student_id: Types.ObjectId;
  joined_at: Date;
  promoted_at?: Date;
  status: 'waiting' | 'promoted' | 'expired';
}

const NoShowWaitlistSchema = new Schema<INoShowWaitlist>(
  {
    session_id: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    student_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    joined_at: { type: Date, default: Date.now },
    promoted_at: { type: Date },
    status: {
      type: String,
      enum: ['waiting', 'promoted', 'expired'],
      default: 'waiting',
    },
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

NoShowWaitlistSchema.index({ session_id: 1, student_id: 1 });
NoShowWaitlistSchema.index({ session_id: 1, status: 1, joined_at: 1 });

// Virtual populate for session
NoShowWaitlistSchema.virtual('session', {
  ref: 'Session',
  localField: 'session_id',
  foreignField: '_id',
  justOne: true,
});

export default mongoose.model<INoShowWaitlist>('NoShowWaitlist', NoShowWaitlistSchema);
