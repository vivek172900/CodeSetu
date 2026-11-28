import { Router } from "express";

const router = Router();

router.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "CodeSetu backend is running",
    service: "CodeSetu API",
    timestamp: new Date().toISOString(),
  });
});

export default router;
