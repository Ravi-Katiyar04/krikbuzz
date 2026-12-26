import mongoose, { type HydratedDocument, type Model, Schema, type Types } from 'mongoose';

export type ChatModerationStatus = 'approved';
export type ChatModerationSource = 'gemini' | 'fallback';

export interface IChatMessage {
  match: Types.ObjectId;
  matchId: string;
  user: Types.ObjectId;
  username: string;
  handle?: string;
  message: string;
  moderationStatus: ChatModerationStatus;
  moderationSource: ChatModerationSource;
  isPinned: boolean;
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type ChatMessageDocument = HydratedDocument<IChatMessage>;

const chatMessageSchema = new Schema<IChatMessage>(
  {
    match: {
      type: Schema.Types.ObjectId,
      ref: 'Match',
      required: true,
    },
    matchId: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    username: {
      type: String,
      required: [true, 'Username is required'],
      trim: true,
      maxlength: 80,
    },
    handle: {
      type: String,
      trim: true,
      maxlength: 40,
    },
    message: {
      type: String,
      required: [true, 'Message text is required'],
      trim: true,
      minlength: [1, 'Message cannot be empty'],
      maxlength: [500, 'Message cannot exceed 500 characters'],
    },
    moderationStatus: {
      type: String,
      enum: ['approved'],
      default: 'approved',
    },
    moderationSource: {
      type: String,
      enum: ['gemini', 'fallback'],
      default: 'fallback',
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    isHidden: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  }
);

chatMessageSchema.index({ matchId: 1, createdAt: 1 });
chatMessageSchema.index({ matchId: 1, createdAt: -1 });
chatMessageSchema.index({ match: 1, isPinned: -1, createdAt: -1 });
chatMessageSchema.index({ user: 1, createdAt: -1 });

export const ChatMessageModel: Model<IChatMessage> =
  mongoose.models.ChatMessage || mongoose.model<IChatMessage>('ChatMessage', chatMessageSchema);
