import type { Prisma } from "../../generated/prisma/client.js";

/**
 * User fields that are safe to return to clients. Password hashes, session
 * hashes and other sensitive fields are intentionally excluded.
 */
export const safeUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phoneNumber: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{
  select: typeof safeUserSelect;
}>;

export type PublicUser = SafeUser & {
  emailVerified: boolean;
};

export type RegisterResult = {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phoneNumber: string | null;
    emailVerifiedAt: Date | null;
    createdAt: Date;
  };
  verificationEmailDelivered: boolean;
};

export function toPublicUser(user: SafeUser): PublicUser {
  return {
    ...user,
    emailVerified: user.emailVerifiedAt !== null,
  };
}
