import { API_BASE_URL } from "./auth";

export type RunLanguage = "c" | "cpp" | "java" | "javascript" | "python";

export type RunResult = {
  stdout: string;
  stderr: string;
  compileOutput: string;
  status: string;
  executionTime: string | null;
  memory: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function executeCode(
  code: string,
  language: RunLanguage,
  stdin: string,
): Promise<RunResult> {
  const response = await fetch(`${API_BASE_URL}/api/code/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({ code, language, stdin }),
  });

  const data: unknown = await response.json();

  if (!response.ok) {
    const message =
      isRecord(data) && typeof data.message === "string"
        ? data.message
        : "Code execution failed";
    throw new Error(message);
  }

  if (
    !isRecord(data) ||
    typeof data.stdout !== "string" ||
    typeof data.stderr !== "string" ||
    typeof data.compileOutput !== "string" ||
    typeof data.status !== "string"
  ) {
    throw new Error("The execution service returned an invalid response");
  }

  return {
    stdout: data.stdout,
    stderr: data.stderr,
    compileOutput: data.compileOutput,
    status: data.status,
    executionTime:
      typeof data.executionTime === "string" ? data.executionTime : null,
    memory: typeof data.memory === "number" ? data.memory : null,
  };
}
