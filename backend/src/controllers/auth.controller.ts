import { randomBytes, scrypt, timingSafeEqual } from "crypto";
import { Request, Response } from "express";
import User from "../models/User";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_SECONDS,
  SessionUser,
} from "../services/authToken.service";

const PASSWORD_HASH_BYTES = 64;

function derivePasswordHash(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, PASSWORD_HASH_BYTES, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: SESSION_DURATION_SECONDS * 1000,
    path: "/",
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

function publicUser(user: { _id: unknown; username: string; email: string }) {
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
  };
}

function setUserSession(
  res: Response,
  user: { _id: unknown; username: string; email: string },
) {
  const identity = publicUser(user);
  const { token, expiresAt } = createSessionToken(identity);
  setSessionCookie(res, token);
  return {
    user: identity,
    expiresAt: new Date(expiresAt * 1000).toISOString(),
  };
}

export async function signup(req: Request, res: Response) {
  const { username, email, password } = req.body as {
    username?: unknown;
    email?: unknown;
    password?: unknown;
  };

  if (
    typeof username !== "string" ||
    username.trim().length < 2 ||
    username.trim().length > 32
  ) {
    return res
      .status(400)
      .json({ message: "Name must be between 2 and 32 characters" });
  }
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res
      .status(400)
      .json({ message: "Password must be between 8 and 128 characters" });
  }

  try {
    const salt = randomBytes(16).toString("hex");
    const passwordHash = (await derivePasswordHash(password, salt)).toString(
      "hex",
    );
    const user = await User.create({
      username: username.trim(),
      email: email.trim().toLowerCase(),
      passwordHash: `${salt}:${passwordHash}`,
    });

    return res.status(201).json(setUserSession(res, user));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return res.status(409).json({ message: "An account already uses this email" });
    }
    console.error("Signup failed:", error);
    return res.status(500).json({ message: "Could not create your account" });
  }
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body as {
    email?: unknown;
    password?: unknown;
  };
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    typeof password !== "string" ||
    password.length > 128
  ) {
    return res.status(400).json({ message: "Enter your email and password" });
  }

  try {
    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+passwordHash");
    if (!user) {
      return res.status(401).json({ message: "Email or password is incorrect" });
    }

    const [salt, storedHash] = user.passwordHash.split(":");
    if (!salt || !storedHash) {
      throw new Error("Stored password hash has an invalid format");
    }

    const expectedHash = Buffer.from(storedHash, "hex");
    const actualHash = await derivePasswordHash(password, salt);
    if (
      actualHash.length !== expectedHash.length ||
      !timingSafeEqual(actualHash, expectedHash)
    ) {
      return res.status(401).json({ message: "Email or password is incorrect" });
    }

    return res.json(setUserSession(res, user));
  } catch (error) {
    console.error("Login failed:", error);
    return res.status(500).json({ message: "Could not sign in" });
  }
}

export function getSession(_req: Request, res: Response) {
  const user = res.locals.sessionUser as SessionUser;
  return res.json({
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
    },
    expiresAt: new Date(user.exp * 1000).toISOString(),
  });
}

export function logout(_req: Request, res: Response) {
  clearSessionCookie(res);
  return res.status(204).end();
}
