import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISessionLog extends Document {
  _id: Types.ObjectId;
  session_id: Types.ObjectId;
  admin_id: Types.ObjectId;
  action: string; // called | skipped | paused | resumed | closed | state_changed | completed
  metadata?: Record<string, unknown>;
  timestamp: Date;
}

const SessionLogSchema = new Schema<ISessionLog>(
  {
    session_id: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    admin_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
    timestamp: { type: Date, default: Date.now },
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

SessionLogSchema.index({ session_id: 1, timestamp: -1 });

export default mongoose.model<ISessionLog>('SessionLog', SessionLogSchema);
