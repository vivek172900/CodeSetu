import mongoose from "mongoose";
import type { InterviewDifficulty } from "../../utils/interviewConstants";

type RoundRecord = {
  question: mongoose.Types.ObjectId | string;
  roundNumber: number;
  solver: mongoose.Types.ObjectId | string;
  interviewer: mongoose.Types.ObjectId | string;
  status: "ACTIVE" | "SOLVED";
  points: number;
};

type SessionRoundRecord = {
  mode: string;
  participants: Array<mongoose.Types.ObjectId | string>;
  questionRounds?: RoundRecord[];
};

export type InterviewScore = {
  userId: string;
  points: number;
  solvedCount: number;
};

export type InterviewRoundState = {
  roundNumber: number;
  solverId: string;
  interviewerId: string;
  questionId: string | null;
  status: "WAITING" | "ACTIVE";
  scores: InterviewScore[];
};

const DIFFICULTY_POINTS: Record<InterviewDifficulty, number> = {
  EASY: 1,
  MEDIUM: 3,
  HARD: 5,
};

export function getPointsForDifficulty(difficulty: InterviewDifficulty) {
  return DIFFICULTY_POINTS[difficulty];
}

export function getInterviewRoundState(
  session: SessionRoundRecord,
): InterviewRoundState | null {
  const participants = session.participants.map(String);
  if (session.mode !== "PEER" || participants.length !== 2) return null;

  const rounds = session.questionRounds ?? [];
  const scores = participants.map((userId) => {
    const solvedRounds = rounds.filter(
      (round) => String(round.solver) === userId && round.status === "SOLVED",
    );
    return {
      userId,
      points: solvedRounds.reduce((total, round) => total + round.points, 0),
      solvedCount: solvedRounds.length,
    };
  });
  const activeRound = rounds.find((round) => round.status === "ACTIVE");
  if (activeRound) {
    return {
      roundNumber: activeRound.roundNumber,
      solverId: String(activeRound.solver),
      interviewerId: String(activeRound.interviewer),
      questionId: String(activeRound.question),
      status: "ACTIVE",
      scores,
    };
  }

  const roundNumber = rounds.length + 1;
  const solverIndex = (roundNumber - 1) % participants.length;
  return {
    roundNumber,
    solverId: participants[solverIndex]!,
    interviewerId: participants[(solverIndex + 1) % participants.length]!,
    questionId: null,
    status: "WAITING",
    scores,
  };
}
