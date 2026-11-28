
import mongoose, { Schema, Document, Types } from "mongoose";

export interface IProjectFile {
  _id: Types.ObjectId;
  name: string;
  language: string;
  content: string;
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
      required: true,
    },
    content: {
      type: String,
      default: "",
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
