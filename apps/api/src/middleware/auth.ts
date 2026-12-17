import { createClerkClient, verifyToken } from "@clerk/backend";
import type { NextFunction, Request, Response } from "express";
import type { ApiEnv } from "../config/env";
import { AppError } from "../lib/errors";
import type { SubscriptionDocument, UserDocument } from "../models";
import { syncAuthenticatedUser, type AuthenticatedClerkIdentity } from "../services/user.service";

export interface AuthContext {
  clerkId: string;
  userId: string;
  user: UserDocument;
  subscription: SubscriptionDocument;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export type TokenVerifier = (token: string) => Promise<AuthenticatedClerkIdentity>;

export function createClerkTokenVerifier(env: ApiEnv): TokenVerifier {
  const clerkClient = createClerkClient({
    secretKey: env.CLERK_SECRET_KEY,
    publishableKey: env.CLERK_PUBLISHABLE_KEY
  });

  return async (token: string): Promise<AuthenticatedClerkIdentity> => {
    const payload = await verifyToken(token, {
      secretKey: env.CLERK_SECRET_KEY,
      ...(env.CLERK_JWT_KEY ? { jwtKey: env.CLERK_JWT_KEY } : {})
    });

    const clerkId = payload.sub;
    if (!clerkId) {
      throw AppError.unauthorized("Invalid authentication token: missing subject");
    }

    const clerkUser = await clerkClient.users.getUser(clerkId);
    const primaryEmail =
      clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)
        ?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress;

    const fullName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ").trim();

    return {
      clerkId,
      email: primaryEmail,
      fullName: fullName.length > 0 ? fullName : undefined,
      avatarUrl: clerkUser.imageUrl
    };
  };
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const [scheme, token] = authorizationHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token?.trim()) {
    return null;
  }
  return token.trim();
}

export interface AuthMiddlewareOptions {
  verifyBearerToken: TokenVerifier;
  syncUser?: typeof syncAuthenticatedUser;
}

/**
 * Verifies the Clerk Bearer JWT and populates `req.auth` with the resolved DB user.
 * Never trusts client-supplied user IDs.
 */
export function createRequireAuthMiddleware(options: AuthMiddlewareOptions) {
  const syncUser = options.syncUser ?? syncAuthenticatedUser;

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.header("authorization"));
    if (!token) {
      next(AppError.unauthorized("Missing or malformed Bearer authorization token"));
      return;
    }

    try {
      const identity = await options.verifyBearerToken(token);
      const { user, subscription } = await syncUser(identity);

      req.auth = {
        clerkId: identity.clerkId,
        userId: String(user._id),
        user,
        subscription
      };
      next();
    } catch (err) {
      if (err instanceof AppError) {
        next(err);
        return;
      }
      next(AppError.unauthorized("Invalid or expired authentication token"));
    }
  };
}
