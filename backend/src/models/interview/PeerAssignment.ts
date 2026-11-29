import mongoose, { Document, Schema } from "mongoose";

export interface IPeerAssignment extends Document {
  slotId: mongoose.Types.ObjectId;
  sessionId: mongoose.Types.ObjectId | null;
  interviewerId: mongoose.Types.ObjectId;
  candidateId: mongoose.Types.ObjectId | null;
  participantIds: mongoose.Types.ObjectId[];
  roomId?: string;
  status: "ASSIGNED" | "UNMATCHED";
}

const peerAssignmentSchema = new Schema<IPeerAssignment>(
  {
    slotId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "InterviewSlot",
    },
    sessionId: {
      type: Schema.Types.ObjectId,
      default: null,
      ref: "InterviewSession",
    },
    interviewerId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    candidateId: {
      type: Schema.Types.ObjectId,
      default: null,
      ref: "User",
    },
    participantIds: [
      {
        type: Schema.Types.ObjectId,
        required: true,
        ref: "User",
      },
    ],
    roomId: {
      type: String,
    },
    status: {
      type: String,
      enum: ["ASSIGNED", "UNMATCHED"],
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

peerAssignmentSchema.index({ sessionId: 1 });
peerAssignmentSchema.index(
  { slotId: 1, participantIds: 1 },
  { unique: true },
);
peerAssignmentSchema.index(
  { roomId: 1 },
  { unique: true, sparse: true, name: "roomId_1_sparse" },
);

export default mongoose.model<IPeerAssignment>(
  "PeerAssignment",
  peerAssignmentSchema,
);
