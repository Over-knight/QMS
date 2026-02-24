import mongoose, { Schema, Document, Types } from 'mongoose';

export interface INotification extends Document {
  _id: Types.ObjectId;
  student_id: Types.ObjectId;
  entry_id?: Types.ObjectId;
  message: string;
  type: 'confirmation' | 'reminder' | 'alert' | 'promotion';
  sent_at: Date;
  read_at?: Date;
  delivery_status: 'sent' | 'delivered' | 'failed';
}

const NotificationSchema = new Schema<INotification>(
  {
    student_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    entry_id: { type: Schema.Types.ObjectId, ref: 'QueueEntry' },
    message: { type: String, required: true },
    type: {
      type: String,
      enum: ['confirmation', 'reminder', 'alert', 'promotion'],
      required: true,
    },
    sent_at: { type: Date, default: Date.now },
    read_at: { type: Date },
    delivery_status: {
      type: String,
      enum: ['sent', 'delivered', 'failed'],
      default: 'sent',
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

NotificationSchema.index({ student_id: 1, sent_at: -1 });

export default mongoose.model<INotification>('Notification', NotificationSchema);
