import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISession extends Document {
  service: Types.ObjectId;
  startTime: Date;
  endTime: Date;
  capacity: number;
  status: 'Open' | 'Closed';
  createdAt: Date;
  updatedAt: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['Open', 'Closed'], default: 'Open' },
  },
  { timestamps: true }
);

export default mongoose.model<ISession>('Session', SessionSchema);
