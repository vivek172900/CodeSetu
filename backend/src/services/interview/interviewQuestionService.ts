import InterviewQuestion from "../../models/interview/InterviewQuestion";
import {
  INTERVIEW_SUBJECTS,
  type InterviewSubject,
} from "../../utils/interviewConstants";

export type InterviewQuestionDifficulty = "EASY" | "MEDIUM" | "HARD";

const QUESTION_DIFFICULTIES: InterviewQuestionDifficulty[] = [
  "EASY",
  "MEDIUM",
  "HARD",
];

export function isInterviewQuestionSubject(
  subject: string,
): subject is InterviewSubject {
  return INTERVIEW_SUBJECTS.includes(subject as InterviewSubject);
}

export function isInterviewQuestionDifficulty(
  difficulty: string,
): difficulty is InterviewQuestionDifficulty {
  return QUESTION_DIFFICULTIES.includes(
    difficulty as InterviewQuestionDifficulty,
  );
}

export async function getInterviewQuestions(
  subject: InterviewSubject,
  difficulty?: InterviewQuestionDifficulty,
  requireBuiltInTests = false,
) {
  const filter = {
    subject,
    isActive: true,
    ...(difficulty ? { difficulty } : {}),
    ...(requireBuiltInTests
      ? {
          functionName: { $type: "string", $ne: "" },
          "testCases.0": { $exists: true },
        }
      : {}),
  };

  return InterviewQuestion.find(filter)
    .select(
      "title subject difficulty description examples constraints tags functionName starterCode solutions testCases",
    )
    .sort({ difficulty: 1, title: 1 })
    .lean();
}
