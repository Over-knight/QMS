import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IService extends Document {
  department: Types.ObjectId;
  name: string;
  type: 'Queue' | 'Appointment';
  avgServiceTime: number; // in minutes, used for wait-time estimates
  createdAt: Date;
  updatedAt: Date;
}

const ServiceSchema = new Schema<IService>(
  {
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['Queue', 'Appointment'], default: 'Queue' },
    avgServiceTime: { type: Number, default: 10 }, // default 10 min
  },
  { timestamps: true }
);

export default mongoose.model<IService>('Service', ServiceSchema);
