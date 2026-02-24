import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IUser extends Document {
  _id: Types.ObjectId;
  matric_number?: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone?: string;
  role: 'student' | 'dept_admin' | 'lecturer' | 'superadmin';
  department_id?: Types.ObjectId;
  faculty?: string;
  department?: string; // student's course/programme name (for RESTRICTED filtering)
  is_verified: boolean;
  created_at: Date;
}

const UserSchema = new Schema<IUser>(
  {
    matric_number: { type: String, unique: true, sparse: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password_hash: { type: String, required: true },
    full_name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    role: {
      type: String,
      enum: ['student', 'dept_admin', 'lecturer', 'superadmin'],
      default: 'student',
    },
    department_id: { type: Schema.Types.ObjectId, ref: 'Department' },
    faculty: { type: String, trim: true },
    department: { type: String, trim: true },
    is_verified: { type: Boolean, default: false },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform(_doc: any, ret: any) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        delete ret.password_hash;
      },
    },
    toObject: {
      virtuals: true,
      transform(_doc: any, ret: any) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        delete ret.password_hash;
      },
    },
  }
);

export default mongoose.model<IUser>('User', UserSchema);
