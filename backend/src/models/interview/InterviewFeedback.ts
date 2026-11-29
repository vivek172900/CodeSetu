import mongoose, { Document, Schema } from "mongoose";

export interface IInterviewFeedback extends Document {
  sessionId: mongoose.Types.ObjectId;
  fromUserId: mongoose.Types.ObjectId;
  toUserId: mongoose.Types.ObjectId;
  rating: number;
  communication: number;
  problemSolving: number;
  technicalKnowledge?: number;
  interviewingSkills?: number;
  comments: string;
  comment?: string;
  createdAt: Date;
  updatedAt: Date;
}

const feedbackSchema = new Schema<IInterviewFeedback>(
  {
    sessionId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "InterviewSession",
    },
    fromUserId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    toUserId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    communication: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    problemSolving: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    technicalKnowledge: {
      type: Number,
      min: 1,
      max: 5,
    },
    interviewingSkills: {
      type: Number,
      min: 1,
      max: 5,
    },
    comments: {
      type: String,
      maxlength: 1000,
      default: "",
    },
    comment: {
      type: String,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  },
);

feedbackSchema.index(
  { sessionId: 1, fromUserId: 1 },
  { unique: true },
);
feedbackSchema.index({ toUserId: 1, createdAt: -1 });

export default mongoose.model<IInterviewFeedback>(
  "InterviewFeedback",
  feedbackSchema,
);
