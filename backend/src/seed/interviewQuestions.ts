import interviewQuestionData from "./interviewQuestions.json";
import InterviewQuestion, {
  type IInterviewQuestion,
} from "../models/interview/InterviewQuestion";

type InterviewQuestionSeed = Pick<
  IInterviewQuestion,
  | "title"
  | "description"
  | "subject"
  | "difficulty"
  | "examples"
  | "constraints"
  | "tags"
  | "functionName"
  | "starterCode"
  | "solutions"
  | "testCases"
  | "isActive"
>;

const questions = interviewQuestionData as InterviewQuestionSeed[];

export async function seedInterviewQuestions() {
  for (const question of questions) {
    await InterviewQuestion.updateOne(
      { title: question.title, subject: question.subject },
      { $set: question },
      { upsert: true, runValidators: true },
    );
  }

  console.log("Interview questions synchronized from JSON");
}
