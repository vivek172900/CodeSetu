import { Router } from "express";

const router = Router();

router.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "codeSetu backend is running",
    service: "codeSetu API",
    timestamp: new Date().toISOString(),
  });
});

export default router;
