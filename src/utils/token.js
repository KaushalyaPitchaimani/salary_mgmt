
import jwt from "jsonwebtoken";

import {
  randomBytes,
  createHash,
  randomUUID,
} from "node:crypto";

export const generateAccessToken = (user) => {
  if (!process.env.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is missing");
  }

  return jwt.sign(
    {
      role: user.role,
    },
    process.env.JWT_ACCESS_SECRET,
    {
      subject: user.id,
      expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
      issuer: "salary-management-api",
      audience: "salary-management-client",
    }
  );
};

export const generateRefreshToken = () => {
  return randomBytes(32).toString("base64url");
};

export const hashToken = (token) => {
  return createHash("sha256")
    .update(token)
    .digest("hex");
};

export const generateTokenFamilyId = () => {
  return randomUUID();
};
