import { Request, Response } from "express";
import { runCode } from "../services/codeRunner.service";

export async function executeCode(req: Request, res: Response) {
  try {
    const { code, language, stdin } = req.body;

    if (typeof code !== "string" || !code.trim()) {
      return res.status(400).json({
        message: "Code is required",
      });
    }

    if (code.length > 50000) {
      return res.status(413).json({
        message: "Code size limit exceeded",
      });
    }

    if (typeof language !== "string") {
      return res.status(400).json({
        message: "Language is required",
      });
    }

    const result = await runCode({
      code,
      language,
      stdin,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error("Code execution error:", error);

    return res.status(500).json({
      message: error instanceof Error ? error.message : "Code execution failed",
    });
  }
}
