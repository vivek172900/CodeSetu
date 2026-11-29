import mongoose, { Document, Schema } from "mongoose";

export interface IInterviewQuestionSelection extends Document {
  session: mongoose.Types.ObjectId;
  question: mongoose.Types.ObjectId;
  selectedBy: mongoose.Types.ObjectId;
}

const interviewQuestionSelectionSchema =
  new Schema<IInterviewQuestionSelection>(
    {
      session: {
        type: Schema.Types.ObjectId,
        ref: "InterviewSession",
        required: true,
        unique: true,
      },
      question: {
        type: Schema.Types.ObjectId,
        ref: "InterviewQuestion",
        required: true,
      },
      selectedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    },
    {
      timestamps: true,
    },
  );

export default mongoose.model<IInterviewQuestionSelection>(
  "InterviewQuestionSelection",
  interviewQuestionSelectionSchema,
);
