import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { type IUser, UserModel, type UserRole, type UserStats } from '../models/index.js';
import { ApiError } from '../utils/apiError.js';
import { signAccessToken } from '../utils/jwt.js';
import type { LoginInput, SignupInput } from '../validators/auth.validator.js';
import { assertDatabaseReady } from './match.service.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  handle: string;
  role: UserRole;
  avatarUrl?: string;
  stats: UserStats;
  createdAt: Date;
  updatedAt: Date;
}

export const toPublicUser = (user: IUser & { _id: unknown }): PublicUser => {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    handle: user.handle,
    role: user.role,
    ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
    stats: user.stats,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

const generateHandle = (email: string): string => {
  const localPart = email.split('@')[0] ?? 'fan';
  const cleaned = localPart
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 20);
  const base = cleaned.length >= 3 ? cleaned : `fan_${cleaned}`.slice(0, 20);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}_${suffix}`.slice(0, 30);
};

export const signupUser = async (input: SignupInput): Promise<{ user: PublicUser }> => {
  assertDatabaseReady();

  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await UserModel.exists({ email: normalizedEmail });
  if (existing) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, env.bcryptSaltRounds);
  const handle = generateHandle(normalizedEmail);

  try {
    // Always force default role 'fan' — never trust client-provided role during signup
    const created = await UserModel.create({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      handle,
      role: 'fan',
    });

    const userObj = created.toObject() as unknown as IUser & { _id: unknown };
    return {
      user: toPublicUser({
        ...userObj,
        _id: created._id,
      }),
    };
  } catch (error) {
    const mongoError = error as { code?: number };
    if (mongoError.code === 11000) {
      throw ApiError.conflict('An account with this email already exists');
    }
    throw error;
  }
};

export const loginUser = async (
  input: LoginInput
): Promise<{ token: string; user: PublicUser }> => {
  assertDatabaseReady();

  const normalizedEmail = input.email.trim().toLowerCase();
  const user = await UserModel.findOne({ email: normalizedEmail }).select('+passwordHash').lean();

  if (!user || !user.passwordHash) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isPasswordValid) {
    throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const publicUser = toPublicUser(user as IUser & { _id: unknown });
  const token = signAccessToken({
    userId: publicUser.id,
    role: publicUser.role,
  });

  return { token, user: publicUser };
};

export const getCurrentUser = async (userId: string): Promise<{ user: PublicUser }> => {
  assertDatabaseReady();

  if (!mongoose.isValidObjectId(userId)) {
    throw ApiError.unauthorized('Invalid user identifier in token', 'INVALID_TOKEN');
  }

  const user = await UserModel.findById(userId).lean();
  if (!user) {
    throw ApiError.notFound('Authenticated user not found');
  }

  return {
    user: toPublicUser(user as IUser & { _id: unknown }),
  };
};
