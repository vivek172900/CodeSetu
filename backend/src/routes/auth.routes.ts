import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  getSession,
  login,
  logout,
  signup,
} from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth.middleware";

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many sign-in attempts. Try again later." },
});
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many signup attempts. Try again later." },
});

router.post("/signup", signupLimiter, signup);
router.post("/login", loginLimiter, login);
router.get("/session", requireAuth, getSession);
router.post("/logout", logout);

export default router;
