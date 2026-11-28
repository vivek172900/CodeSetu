import { Request, Response } from "express";
import mongoose from "mongoose";
import Project from "../models/Project";

export async function createProject(req: Request, res: Response) {
  try {
    const { name, files } = req.body;

    if (!name || !Array.isArray(files)) {
      return res.status(400).json({
        message: "Project name and files are required",
      });
    }

    const project = await Project.create({
      name,
      files,
    });

    return res.status(201).json(project);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Could not create project",
    });
  }
}

export async function getProject(req: Request, res: Response) {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }

    const project = await Project.findById(id);

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    return res.json(project);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Could not load project",
    });
  }
}

export async function updateProject(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const { name, files } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid project ID",
      });
    }

    if (!name || !Array.isArray(files)) {
      return res.status(400).json({
        message: "Project name and files are required",
      });
    }

    const project = await Project.findByIdAndUpdate(
      id,
      { name, files },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!project) {
      return res.status(404).json({
        message: "Project not found",
      });
    }

    return res.json(project);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Could not save project",
    });
  }
}
