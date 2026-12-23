import mongoose, { type HydratedDocument, type Model, Schema } from 'mongoose';

export type UserRole = 'fan' | 'admin';

export interface UserStats {
  totalPredictions: number;
  correctPredictions: number;
  points: number;
}

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  handle: string;
  role: UserRole;
  avatarUrl?: string;
  stats: UserStats;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const userStatsSchema = new Schema<UserStats>(
  {
    totalPredictions: { type: Number, default: 0, min: 0 },
    correctPredictions: { type: Number, default: 0, min: 0 },
    points: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const sanitizeTransform = (_doc: unknown, ret: Record<string, unknown>) => {
  ret.id = String(ret._id);
  delete ret._id;
  delete ret.passwordHash;
  return ret;
};

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true,
      minlength: [2, 'User name must be at least 2 characters'],
      maxlength: [80, 'User name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    handle: {
      type: String,
      required: [true, 'Handle is required'],
      unique: true,
      lowercase: true,
      trim: true,
      minlength: [3, 'Handle must be at least 3 characters'],
      maxlength: [30, 'Handle cannot exceed 30 characters'],
      match: [
        /^[a-z0-9_]+$/,
        'Handle may only contain lowercase letters, numbers, and underscores',
      ],
    },
    role: {
      type: String,
      enum: ['fan', 'admin'],
      default: 'fan',
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    stats: {
      type: userStatsSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: sanitizeTransform,
    },
    toObject: {
      transform: sanitizeTransform,
    },
  }
);

userSchema.index({ role: 1 });
userSchema.index({ 'stats.points': -1 });

export const UserModel: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', userSchema);
