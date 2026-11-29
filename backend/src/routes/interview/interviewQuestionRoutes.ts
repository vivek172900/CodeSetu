import { Router } from "express";
import {
  getOptimalExpectedResults,
  listInterviewQuestions,
} from "../../controllers/interviewQuestionController";
import { requireAuth } from "../../middleware/auth.middleware";

const router = Router();

router.get("/", requireAuth, listInterviewQuestions);
router.post("/:questionId/expected-results", requireAuth, getOptimalExpectedResults);

export default router;
