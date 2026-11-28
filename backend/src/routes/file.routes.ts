import { Router } from "express";
import {
  createFile,
  deleteFile,
  renameFile,
} from "../controllers/file.controller";

const router = Router();

router.post("/:projectId/files", createFile);
router.patch("/:projectId/files/:fileId", renameFile);
router.delete("/:projectId/files/:fileId", deleteFile);

export default router;
