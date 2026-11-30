import { Request, Response } from "express";
import mongoose from "mongoose";
import InterviewQuestion from "../models/interview/InterviewQuestion";
import InterviewSession from "../models/interview/InterviewSession";
import type { SessionUser } from "../services/authToken.service";
import {
  getInterviewQuestions,
  isInterviewQuestionDifficulty,
  isInterviewQuestionSubject,
  type InterviewQuestionDifficulty,
} from "../services/interview/interviewQuestionService";
import { calculateOptimalExpectedResult } from "../services/interview/interviewExpectedResultService";
import { getInterviewRoundState } from "../services/interview/interviewRoundService";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function listInterviewQuestions(req: Request, res: Response) {
  const rawSubject = req.query.subject;
  if (rawSubject !== undefined && typeof rawSubject !== "string") {
    return res.status(400).json({ message: "Invalid subject" });
  }

  const subject =
    typeof rawSubject === "string" ? rawSubject.toUpperCase() : "DSA";
  const rawDifficulty = req.query.difficulty;
  if (rawDifficulty !== undefined && typeof rawDifficulty !== "string") {
    return res.status(400).json({ message: "Invalid difficulty" });
  }

  if (!isInterviewQuestionSubject(subject)) {
    return res.status(400).json({ message: "Invalid subject" });
  }

  let difficulty: InterviewQuestionDifficulty | undefined;
  if (typeof rawDifficulty === "string") {
    const normalizedDifficulty = rawDifficulty.toUpperCase();
    if (!isInterviewQuestionDifficulty(normalizedDifficulty)) {
      return res.status(400).json({ message: "Invalid difficulty" });
    }
    difficulty = normalizedDifficulty;
  }

  const rawSessionId = req.query.sessionId;
  if (
    rawSessionId !== undefined &&
    (typeof rawSessionId !== "string" ||
      !mongoose.Types.ObjectId.isValid(rawSessionId))
  ) {
    return res.status(400).json({ message: "Invalid interview session ID" });
  }

  try {
    const user = res.locals.sessionUser as SessionUser | undefined;
    let canViewSolutions = false;
    let peerScoredInterview = false;

    if (typeof rawSessionId === "string" && user?.id) {
      const session = await InterviewSession.findById(rawSessionId).select(
        "participants mode questionRounds",
      );
      if (session) {
        peerScoredInterview =
          session.mode === "PEER" && session.participants.length === 2;
        const isParticipant = session.participants.some(
          (participant) => String(participant) === user.id,
        );
        const isAdminPreview =
          user.email.trim().toLowerCase() === "vivek.pandit316@gmail.com";
        const roundState = getInterviewRoundState(session);
        canViewSolutions =
          isAdminPreview ||
          (isParticipant &&
            (session.mode !== "PEER" ||
              session.participants.length !== 2 ||
              user.id === roundState?.interviewerId));
      }
    }

    const questions = await getInterviewQuestions(
      subject,
      difficulty,
      peerScoredInterview,
    );
    const visibleQuestions = canViewSolutions
      ? questions
      : questions.map((question) => {
          const { solutions, ...safeQuestion } = question;
          void solutions;
          return safeQuestion;
        });

    return res.status(200).json({
      success: true,
      questions: visibleQuestions,
    });
  } catch (error) {
    console.error("Question list error:", error);
    return res.status(500).json({
      message: "Failed to load interview questions",
    });
  }
}

export async function getOptimalExpectedResults(req: Request, res: Response) {
  const questionId = req.params.questionId;
  if (
    typeof questionId !== "string" ||
    !mongoose.Types.ObjectId.isValid(questionId)
  ) {
    return res.status(400).json({ message: "Invalid question ID" });
  }

  const inputs = isRecord(req.body) ? req.body.inputs : undefined;
  if (
    !Array.isArray(inputs) ||
    inputs.length === 0 ||
    inputs.length > 100 ||
    !inputs.every(Array.isArray)
  ) {
    return res.status(400).json({
      message: "Provide between 1 and 100 test inputs as arrays of arguments",
    });
  }

  try {
    const question = await InterviewQuestion.findOne({
      _id: questionId,
      isActive: true,
    })
      .select("functionName")
      .lean();
    if (!question) {
      return res.status(404).json({ message: "Interview question not found" });
    }

    const expectedOutputs = inputs.map((args) =>
      calculateOptimalExpectedResult(question.functionName, args),
    );
    return res.status(200).json({ success: true, expectedOutputs });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_TEST_INPUT") {
      return res.status(400).json({
        message: "One or more test inputs do not match this question",
      });
    }
    if (
      error instanceof Error &&
      error.message === "OPTIMAL_REFERENCE_UNAVAILABLE"
    ) {
      return res.status(422).json({
        message: "Expected-result reference is unavailable for this question",
      });
    }
    console.error("Calculate interview expected results error:", error);
    return res.status(500).json({
      message: "Could not calculate expected test results",
    });
  }
}
