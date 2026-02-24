import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISession extends Document {
  _id: Types.ObjectId;
  title: string;
  department_id: Types.ObjectId;
  created_by: Types.ObjectId;
  date: Date;
  start_time: Date;
  capacity: number;
  slot_duration: number; // minutes
  visibility: 'OPEN' | 'RESTRICTED';
  priority_enabled: boolean;
  state: 'DRAFT' | 'OPEN' | 'ACTIVE' | 'PAUSED' | 'CLOSED';
  total_enrolled: number;
  current_serving: number; // queue_number currently being served (0 = none)
  created_at: Date;
}

const SessionSchema = new Schema<ISession>(
  {
    title: { type: String, required: true, trim: true },
    department_id: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    created_by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true },
    start_time: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 1 },
    slot_duration: { type: Number, required: true, default: 15 },
    visibility: { type: String, enum: ['OPEN', 'RESTRICTED'], default: 'OPEN' },
    priority_enabled: { type: Boolean, default: false },
    state: {
      type: String,
      enum: ['DRAFT', 'OPEN', 'ACTIVE', 'PAUSED', 'CLOSED'],
      default: 'DRAFT',
    },
    total_enrolled: { type: Number, default: 0 },
    current_serving: { type: Number, default: 0 },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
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

// Virtual populate for department
SessionSchema.virtual('department', {
  ref: 'Department',
  localField: 'department_id',
  foreignField: '_id',
  justOne: true,
});

export default mongoose.model<ISession>('Session', SessionSchema);
