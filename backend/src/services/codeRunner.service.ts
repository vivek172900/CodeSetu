const JUDGE0_URL = (process.env.JUDGE0_URL ?? "https://ce.judge0.com").replace(
  /\/+$/,
  "",
);

const languageIds: Record<string, number> = {
  c: 50,
  javascript: 63,
  python: 71,
  java: 62,
  cpp: 54,
};

function getJudgeHeaders() {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (process.env.JUDGE0_AUTH_TOKEN) {
    headers["X-Auth-Token"] = process.env.JUDGE0_AUTH_TOKEN;
  }

  return headers;
}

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

  const submissionResponse = await fetch(
    `${JUDGE0_URL}/submissions?base64_encoded=false&wait=false`,
    {
      method: "POST",
      headers: getJudgeHeaders(),
      body: JSON.stringify({
        source_code: code,
        language_id: languageId,
        stdin,
        cpu_time_limit: 3,
        wall_time_limit: 5,
        memory_limit: 128000,
      }),
    },
  );

  if (!submissionResponse.ok) {
    const errorText = await submissionResponse.text();
    console.error("Judge0 submission failed:", errorText);
    throw new Error("The code execution service rejected the request");
  }

  const submission = (await submissionResponse.json()) as { token?: string };
  if (!submission.token) {
    throw new Error("The code execution service did not return a submission token");
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 750));

    const resultResponse = await fetch(
      `${JUDGE0_URL}/submissions/${submission.token}?base64_encoded=false`,
      {
        headers: getJudgeHeaders(),
      },
    );

    if (!resultResponse.ok) {
      const errorText = await resultResponse.text();
      console.error("Judge0 result retrieval failed:", errorText);
      throw new Error("Could not retrieve the execution result");
    }

    const result = await resultResponse.json();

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
    stderr: "",
    compileOutput: "",
    status: "Timeout",
    executionTime: null,
    memory: null,
  };
}
