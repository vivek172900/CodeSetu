import mongoose, { Document, Schema } from "mongoose";
import {
  INTERVIEW_SUBJECTS,
  type InterviewSubject,
} from "../../utils/interviewConstants";

export interface IInterviewQuestion extends Document {
  title: string;
  description: string;
  subject: InterviewSubject;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  examples: {
    input: string;
    output: string;
    explanation?: string;
  }[];
  constraints: string[];
  tags: string[];
  functionName?: string;
  starterCode?: string;
  solutions: {
    title: string;
    approach: string;
    code: string;
    dryRun: string;
    timeComplexity: string;
    spaceComplexity: string;
  }[];
  testCases: {
    input: unknown[];
  }[];
  isActive: boolean;
}

const questionSchema = new Schema<IInterviewQuestion>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
    },
    subject: {
      type: String,
      required: true,
      enum: INTERVIEW_SUBJECTS,
    },
    difficulty: {
      type: String,
      required: true,
      enum: ["EASY", "MEDIUM", "HARD"],
    },
    examples: [
      {
        input: String,
        output: String,
        explanation: String,
      },
    ],
    constraints: [String],
    tags: [String],
    functionName: String,
    starterCode: String,
    solutions: [
      {
        title: { type: String, required: true },
        approach: { type: String, required: true },
        code: { type: String, required: true },
        dryRun: { type: String, required: true },
        timeComplexity: { type: String, required: true },
        spaceComplexity: { type: String, required: true },
      },
    ],
    testCases: [
      {
        input: {
          type: [Schema.Types.Mixed],
          default: [],
        },
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

questionSchema.index({ subject: 1, difficulty: 1, isActive: 1 });

export default mongoose.model<IInterviewQuestion>(
  "InterviewQuestion",
  questionSchema,
);
