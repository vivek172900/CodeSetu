import { NextFunction, Request, Response } from "express";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "../services/authToken.service";

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  res.setHeader("Cache-Control", "no-store");

  const sessionCookie = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  const token = sessionCookie?.slice(SESSION_COOKIE_NAME.length + 1);
  const user = token ? verifySessionToken(token) : null;

  if (!user) {
    return res.status(401).json({ message: "Please sign in to continue" });
  }

  res.locals.sessionUser = user;
  return next();
}
