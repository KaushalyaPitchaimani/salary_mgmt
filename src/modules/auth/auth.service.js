
import argon2 from "argon2";
import { randomUUID } from "node:crypto";

import {
  findUserByEmail,
  createRefreshSession,
} from "../../repositories/user.repository.js";

import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  generateTokenFamilyId,
} from "../../utils/token.js";

import { AppError } from "../../utils/appError.js";

const REFRESH_TOKEN_DAYS = Number(
  process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS || 30
);

export const loginUser = async ({
  email,
  password,
  userAgent,
  ip,
}) => {
  // 1. Find user by email
  const user = await findUserByEmail(email);

  // 2. Reject invalid credentials
  if (!user) {
    throw new AppError(
      "Invalid email or password",
      401
    );
  }

  // 3. Check account status
  if (user.status !== "active") {
    throw new AppError(
      "Your account is not active",
      403
    );
  }

  // 4. Verify password
  const isPasswordValid = await argon2.verify(
    user.password_hash,
    password
  );

  if (!isPasswordValid) {
    throw new AppError(
      "Invalid email or password",
      401
    );
  }

  // 5. Generate access token
  const accessToken = generateAccessToken({
    id: user.id,
    role: user.role,
  });

  // 6. Generate refresh token
  const refreshToken = generateRefreshToken();

  const tokenHash = hashToken(refreshToken);

  const familyId = generateTokenFamilyId();

  const expiresAt = new Date(
    Date.now() +
      REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000
  );

  // 7. Save refresh session in database
  await createRefreshSession({
    id: randomUUID(),
    userId: user.id,
    tokenHash,
    familyId,
    expiresAt,
    userAgent: userAgent || null,
    ip: ip || null,
  });

  // 8. Return safe response data
  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
    },
  };
};
