import { createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE_NAME = "codeSetu_session";
export const SESSION_DURATION_SECONDS = 2 * 60 * 60;

export type SessionUser = {
  id: string;
  username: string;
  email: string;
  exp: number;
};

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters");
  }
  return secret;
}

function base64UrlEncode(value: string) {
  return Buffer.from(value).toString("base64url");
}

export function createSessionToken(user: {
  id: string;
  username: string;
  email: string;
}) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    sub: user.id,
    username: user.username,
    email: user.email,
    iat: issuedAt,
    exp: issuedAt + SESSION_DURATION_SECONDS,
  };
  const unsignedToken = `${base64UrlEncode(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  )}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signature = createHmac("sha256", getJwtSecret())
    .update(unsignedToken)
    .digest("base64url");

  return { token: `${unsignedToken}.${signature}`, expiresAt: payload.exp };
}

export function verifySessionToken(token: string): SessionUser | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

  try {
    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    ) as { alg?: unknown; typ?: unknown };
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;

    const unsignedToken = `${encodedHeader}.${encodedPayload}`;
    const expectedSignature = createHmac("sha256", getJwtSecret())
      .update(unsignedToken)
      .digest();
    const actualSignature = Buffer.from(encodedSignature, "base64url");

    if (
      actualSignature.length !== expectedSignature.length ||
      !timingSafeEqual(actualSignature, expectedSignature)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Record<string, unknown>;

    if (
      typeof payload.sub !== "string" ||
      typeof payload.username !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return {
      id: payload.sub,
      username: payload.username,
      email: payload.email,
      exp: payload.exp,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes("JWT_SECRET")) {
      throw error;
    }
    return null;
  }
}

export function validateJwtConfiguration() {
  getJwtSecret();
}
