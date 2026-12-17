import type { UpdatePreferencesInput, UserProfileDto } from "@learntube/shared";
import {
  SubscriptionModel,
  UserModel,
  type SubscriptionDocument,
  type UserDocument
} from "../models";

export interface AuthenticatedClerkIdentity {
  clerkId: string;
  email?: string;
  fullName?: string;
  avatarUrl?: string;
}

export function mapUserToDto(
  user: UserDocument,
  subscription: SubscriptionDocument | null
): UserProfileDto {
  return {
    id: String(user._id),
    clerkId: user.clerkId,
    email: user.email,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
    preferences: {
      outputLanguage: user.preferences.outputLanguage,
      theme: user.preferences.theme
    },
    subscription: {
      plan: subscription?.plan ?? "free",
      status: subscription?.status ?? "active"
    },
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString()
  };
}

/**
 * Finds or provisions a LearnTube user and default free subscription
 * from a verified Clerk identity.
 */
export async function syncAuthenticatedUser(
  identity: AuthenticatedClerkIdentity
): Promise<{ user: UserDocument; subscription: SubscriptionDocument }> {
  let user = await UserModel.findOne({ clerkId: identity.clerkId });

  if (!user) {
    user = await UserModel.create({
      clerkId: identity.clerkId,
      email: identity.email ?? `${identity.clerkId}@users.learntube.local`,
      fullName: identity.fullName,
      avatarUrl: identity.avatarUrl
    });
  } else {
    let dirty = false;
    if (identity.email && user.email !== identity.email.toLowerCase()) {
      user.email = identity.email.toLowerCase();
      dirty = true;
    }
    if (identity.fullName !== undefined && user.fullName !== identity.fullName) {
      user.fullName = identity.fullName;
      dirty = true;
    }
    if (identity.avatarUrl !== undefined && user.avatarUrl !== identity.avatarUrl) {
      user.avatarUrl = identity.avatarUrl;
      dirty = true;
    }
    if (dirty) {
      await user.save();
    }
  }

  let subscription = await SubscriptionModel.findOne({ userId: user._id });
  if (!subscription) {
    subscription = await SubscriptionModel.create({
      userId: user._id,
      plan: "free",
      status: "active"
    });
  }

  return { user, subscription };
}

export async function updateUserPreferences(
  userId: string,
  input: UpdatePreferencesInput
): Promise<UserProfileDto | null> {
  const updateFields: Record<string, string> = {};
  if (input.outputLanguage) {
    updateFields["preferences.outputLanguage"] = input.outputLanguage;
  }
  if (input.theme) {
    updateFields["preferences.theme"] = input.theme;
  }

  const user = await UserModel.findByIdAndUpdate(
    userId,
    { $set: updateFields },
    { new: true }
  );
  if (!user) {
    return null;
  }

  const subscription = await SubscriptionModel.findOne({ userId: user._id });
  return mapUserToDto(user, subscription);
}
