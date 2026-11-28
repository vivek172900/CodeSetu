
import mongoose, { Schema, Document, Types } from "mongoose";

export interface IProjectFile {
  _id: Types.ObjectId;
  name: string;
  language: string;
  content: string;
  type: "file" | "folder";
  parentId: Types.ObjectId | null;
}

export interface IProject extends Document {
  name: string;
  files: IProjectFile[];
  createdAt: Date;
  updatedAt: Date;
}

const projectFileSchema = new Schema<IProjectFile>(
  {
    name: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      default: "plaintext",
    },
    content: {
      type: String,
      default: "",
    },
    type: {
      type: String,
      enum: ["file", "folder"],
      default: "file",
      required: true,
    },
    parentId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
  },
  { _id: true }
);

const projectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    files: {
      type: [projectFileSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IProject>(
  "Project",
  projectSchema
);
