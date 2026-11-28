import { Request, Response } from "express";
import mongoose, { Types } from "mongoose";
import Project from "../models/Project";

type ItemType = "file" | "folder";

const languageByExtension: Record<string, string> = {
  c: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  css: "css",
  html: "html",
  htm: "html",
  h: "c",
  hpp: "cpp",
  java: "java",
  js: "javascript",
  json: "json",
  jsx: "javascript",
  md: "markdown",
  py: "python",
  ts: "typescript",
  tsx: "typescript",
};

function languageFromName(name: string) {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return languageByExtension[extension] ?? "plaintext";
}

function validName(name: unknown): name is string {
  return typeof name === "string" && name.trim().length > 0;
}

export async function createFile(req: Request, res: Response) {
  try {
    const { projectId } = req.params;
    const { name, type = "file", parentId = null, content = "" } = req.body as {
      name?: unknown;
      type?: unknown;
      parentId?: unknown;
      content?: unknown;
    };

    if (!validName(name)) {
      return res.status(400).json({ message: "Name is required" });
    }

    if (type !== "file" && type !== "folder") {
      return res.status(400).json({ message: "Invalid item type" });
    }

    let fileContent = "";
    if (type === "file") {
      if (typeof content !== "string") {
        return res
          .status(400)
          .json({ message: "File content must be a string" });
      }

      if (content.length > 50000) {
        return res.status(413).json({ message: "File content is too large" });
      }

      fileContent = content;
    }

    if (!mongoose.isValidObjectId(projectId)) {
      return res.status(400).json({ message: "Invalid project ID" });
    }

    if (
      parentId !== null &&
      (typeof parentId !== "string" || !mongoose.isValidObjectId(parentId))
    ) {
      return res.status(400).json({ message: "Invalid parent folder ID" });
    }

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    const parentObjectId = parentId ? new Types.ObjectId(parentId) : null;
    if (parentObjectId) {
      const parent = project.files.find(
        (item) => item._id.toString() === parentObjectId.toString(),
      );
      if (!parent || parent.type !== "folder") {
        return res.status(400).json({ message: "Parent folder not found" });
      }
    }

    const normalizedName = name.trim();
    const duplicate = project.files.some(
      (item) =>
        item.name.toLowerCase() === normalizedName.toLowerCase() &&
        (item.parentId?.toString() ?? "") ===
          (parentObjectId?.toString() ?? ""),
    );
    if (duplicate) {
      return res
        .status(409)
        .json({ message: "An item with this name already exists" });
    }

    project.files.push({
      _id: new Types.ObjectId(),
      name: normalizedName,
      language: type === "file" ? languageFromName(normalizedName) : "plaintext",
      content: fileContent,
      type,
      parentId: parentObjectId,
    });
    await project.save();

    const item = project.files[project.files.length - 1];
    if (!item) {
      throw new Error("Created item was not returned by MongoDB");
    }

    return res.status(201).json({ message: "Created successfully", item });
  } catch (error) {
    console.error("Create file/folder error:", error);
    return res.status(500).json({ message: "Failed to create item" });
  }
}

export async function renameFile(req: Request, res: Response) {
  try {
    const { projectId, fileId } = req.params;
    const { name } = req.body as { name?: unknown };

    if (!validName(name)) {
      return res.status(400).json({ message: "Name is required" });
    }
    if (
      !mongoose.isValidObjectId(projectId) ||
      !mongoose.isValidObjectId(fileId)
    ) {
      return res.status(400).json({ message: "Invalid project or item ID" });
    }

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    const item = project.files.find(
      (file) => file._id.toString() === fileId,
    );
    if (!item) {
      return res.status(404).json({ message: "Item not found" });
    }

    const normalizedName = name.trim();
    const duplicate = project.files.some(
      (file) =>
        file._id.toString() !== fileId &&
        file.name.toLowerCase() === normalizedName.toLowerCase() &&
        (file.parentId?.toString() ?? "") ===
          (item.parentId?.toString() ?? ""),
    );
    if (duplicate) {
      return res
        .status(409)
        .json({ message: "An item with this name already exists" });
    }

    item.name = normalizedName;
    if (item.type === "file") {
      item.language = languageFromName(normalizedName);
    }
    await project.save();

    return res.json({ message: "Renamed successfully", item });
  } catch (error) {
    console.error("Rename file/folder error:", error);
    return res.status(500).json({ message: "Failed to rename item" });
  }
}

export async function deleteFile(req: Request, res: Response) {
  try {
    const { projectId, fileId } = req.params;
    if (
      !mongoose.isValidObjectId(projectId) ||
      !mongoose.isValidObjectId(fileId)
    ) {
      return res.status(400).json({ message: "Invalid project or item ID" });
    }

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    const item = project.files.find(
      (file) => file._id.toString() === fileId,
    );
    if (!item) {
      return res.status(404).json({ message: "Item not found" });
    }

    const idsToDelete = new Set([fileId]);
    let hasNewDescendants = true;
    while (hasNewDescendants) {
      hasNewDescendants = false;
      for (const file of project.files) {
        const parentId = file.parentId?.toString();
        if (parentId && idsToDelete.has(parentId)) {
          const id = file._id.toString();
          if (!idsToDelete.has(id)) {
            idsToDelete.add(id);
            hasNewDescendants = true;
          }
        }
      }
    }

    project.files = project.files.filter(
      (file) => !idsToDelete.has(file._id.toString()),
    ) as typeof project.files;
    await project.save();

    return res.json({
      message: "Deleted successfully",
      deletedIds: Array.from(idsToDelete),
    });
  } catch (error) {
    console.error("Delete file/folder error:", error);
    return res.status(500).json({ message: "Failed to delete item" });
  }
}
