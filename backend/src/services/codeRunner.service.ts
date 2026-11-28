const JUDGE0_URL = process.env.JUDGE0_URL ?? "https://ce.judge0.com";

const languageIds: Record<string, number> = {
  javascript: 63,
  python: 71,
  java: 62,
  cpp: 54,
};

export interface RunCodeInput {
  code: string;
  language: string;
  stdin?: string;
}

export async function runCode({ code, language, stdin = "" }: RunCodeInput) {
  const languageId = languageIds[language];

  if (!languageId) {
    throw new Error(`Execution is not supported for ${language}`);
  }

  // Submit code to Judge0
  const submissionResponse = await fetch(
    `${JUDGE0_URL}/submissions?base64_encoded=false&wait=false`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source_code: code,
        language_id: languageId,
        stdin,
        cpu_time_limit: 2,
        memory_limit: 128000,
      }),
    },
  );

  if (!submissionResponse.ok) {
    throw new Error("Failed to submit code to Judge0");
  }

  const submission = (await submissionResponse.json()) as {
    token: string;
  };

  // Poll until execution finishes
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 700));

    const resultResponse = await fetch(
      `${JUDGE0_URL}/submissions/${submission.token}?base64_encoded=false`,
      {
        headers: {
          Accept: "application/json",
        },
      },
    );

    if (!resultResponse.ok) {
      throw new Error("Failed to retrieve execution result");
    }

    const result = await resultResponse.json();

    // Status 1 = In Queue
    // Status 2 = Processing
    if (result.status?.id > 2) {
      return {
        stdout: result.stdout ?? "",
        stderr: result.stderr ?? "",
        compileOutput: result.compile_output ?? "",
        status: result.status.description,
        executionTime: result.time,
        memory: result.memory,
      };
    }
  }

  return {
    stdout: "",
    stderr: "Execution timed out while waiting for the result.",
    compileOutput: "",
    status: "Timeout",
  };
}
