import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ICourse extends Document {
  _id: Types.ObjectId;
  name: string;
}

const CourseSchema = new Schema<ICourse>(
  {
    name: { type: String, required: true, unique: true, trim: true },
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

export default mongoose.model<ICourse>('Course', CourseSchema);
