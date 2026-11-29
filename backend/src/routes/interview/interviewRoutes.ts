import { Router } from "express";
import {
  cancelSlotRegistration,
  completeSession,
  generateSlots,
  getAvailableSlots,
  getMyRegistrations,
  getMySessions,
  getPlatformStatus,
  getRoomDetails,
  joinSlot,
  registerForSlot,
  startSession,
  scheduleRecruiterSession,
} from "../../controllers/interviewController";
import { requireAuth } from "../../middleware/auth.middleware";

const router = Router();

router.get("/status", getPlatformStatus);
router.post("/slots/generate", generateSlots);
router.get("/slots", getAvailableSlots);
router.post("/slots/:slotId/register", requireAuth, registerForSlot);
router.delete("/slots/:slotId/register", requireAuth, cancelSlotRegistration);
router.get("/my-registrations", requireAuth, getMyRegistrations);
router.get("/my-sessions", requireAuth, getMySessions);
router.post("/sessions/recruiter", requireAuth, scheduleRecruiterSession);
router.post("/slots/:slotId/join", requireAuth, joinSlot);
router.get("/sessions/:sessionId/room", requireAuth, getRoomDetails);
router.post("/sessions/:sessionId/start", requireAuth, startSession);
router.post("/sessions/:sessionId/complete", requireAuth, completeSession);

export default router;
