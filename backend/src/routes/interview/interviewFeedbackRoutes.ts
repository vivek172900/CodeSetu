import { Router } from "express";
import {
  getInterviewHistory,
  getReceivedFeedback,
  submitFeedback,
} from "../../controllers/interviewFeedbackController";
import { requireAuth } from "../../middleware/auth.middleware";

const router = Router();

router.post("/:sessionId/feedback", requireAuth, submitFeedback);
router.get("/my-feedback", requireAuth, getReceivedFeedback);
router.get("/my-history", requireAuth, getInterviewHistory);

export default router;
