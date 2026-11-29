"use client";

import Editor from "@monaco-editor/react";
import {
  useEffect,
  useRef,
  useState,
} from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import * as Y from "yjs";
import { MonacoBinding } from "y-monaco";
import type { Socket } from "socket.io-client";
import { API_BASE_URL } from "@/app/lib/auth";
import { executeCode, type RunLanguage } from "@/app/lib/runCode";

export type InterviewQuestion = {
  _id: string;
  title: string;
  subject: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  description: string;
  examples: {
    input: string;
    output: string;
    explanation?: string;
  }[];
  constraints: string[];
  tags: string[];
  functionName?: string;
  starterCode?: string;
  solutions?: {
    title: string;
    approach: string;
    code: string;
    dryRun: string;
    timeComplexity: string;
    spaceComplexity: string;
  }[];
  testCases?: {
    input: unknown[];
  }[];
};

type Props = {
  sessionId: string;
  subject: string;
  fixedDifficulty?: InterviewQuestion["difficulty"];
  socket: Socket | null;
  initialSelectedQuestion: InterviewQuestion | null;
  disabled: boolean;
  previewMode?: boolean;
};

type QuestionListResponse = {
  message?: string;
  questions?: InterviewQuestion[];
};

type ExpectedResultsResponse = {
  message?: string;
  expectedOutputs?: unknown[];
};

type TestResult = {
  passed: boolean;
  input: unknown[];
  actual: string;
  expected: string;
  status: string;
};

const supportedLanguages: { value: RunLanguage; label: string }[] = [
  { value: "javascript", label: "JavaScript" },
  { value: "python", label: "Python" },
  { value: "java", label: "Java" },
  { value: "cpp", label: "C++" },
];

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function isArgumentList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function inferType(value: unknown, language: RunLanguage): string {
  if (Array.isArray(value)) {
    if (language === "java") {
      if (value.every((item) => typeof item === "number")) return "int[]";
      if (value.every((item) => typeof item === "string")) return "String[]";
      if (value.every((item) => typeof item === "boolean")) return "boolean[]";
      return "Object[]";
    }
    if (language === "cpp") {
      if (value.every((item) => typeof item === "number")) return "vector<int>";
      if (value.every((item) => typeof item === "string")) return "vector<string>";
      if (value.every((item) => typeof item === "boolean")) return "vector<bool>";
      return "vector<vector<int>>";
    }
    return "object";
  }
  if (typeof value === "boolean") {
    return language === "java" ? "boolean" : language === "cpp" ? "bool" : "bool";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? "int" : "double";
  }
  if (typeof value === "string") {
    return language === "java" ? "String" : language === "cpp" ? "string" : "str";
  }
  return language === "java" ? "Object" : language === "cpp" ? "auto" : "object";
}

function inferReturnType(_question: InterviewQuestion, language: RunLanguage) {
  return language === "java" || language === "cpp" ? "int" : "number";
}

function makeStarterCode(question: InterviewQuestion, language: RunLanguage) {
  const functionName = question.functionName ?? "solution";
  const input = question.testCases?.[0]?.input ?? [];
  const args = input.map((_, index) => `arg${index + 1}`);
  const returnType = inferReturnType(question, language);

  if (language === "javascript") {
    return question.starterCode?.trim() || `function ${functionName}(${args.join(", ")}) {\n  // Write your solution here.\n}`;
  }
  if (language === "python") {
    return `def ${functionName}(${args.join(", ")}):\n    # Write your solution here.\n    pass`;
  }
  if (language === "java") {
    const parameters = input
      .map((value, index) => `${inferType(value, language)} ${args[index]}`)
      .join(", ");
    return `public ${returnType} ${functionName}(${parameters}) {\n    // Write your solution here.\n}`;
  }

  const parameters = input
    .map((value, index) => {
      const type = inferType(value, language);
      return `${type} ${args[index]}`;
    })
    .join(", ");
  return `${returnType} ${functionName}(${parameters}) {\n    // Write your solution here.\n}`;
}

function toJavaLiteral(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  if (Array.isArray(value)) {
    const itemType = inferType(value, "java");
    if (itemType === "Object[]") {
      return `new Object[]{${value.map(toJavaLiteral).join(", ")}}`;
    }
    return `new ${itemType.slice(0, -2)}[]{${value.map(toJavaLiteral).join(", ")}}`;
  }
  throw new Error("Built-in tests currently support primitive and array inputs.");
}

function toCppLiteral(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    return `{${value.map(toCppLiteral).join(", ")}}`;
  }
  throw new Error("Built-in tests currently support primitive and array inputs.");
}

export default function InterviewQuestionPanel({
  sessionId,
  subject,
  fixedDifficulty,
  socket,
  initialSelectedQuestion,
  disabled,
  previewMode = false,
}: Props) {
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [socketSelectedQuestion, setSocketSelectedQuestion] =
    useState<InterviewQuestion | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [customTestCasesJson, setCustomTestCasesJson] = useState("");
  const [testPanel, setTestPanel] = useState<"RESULTS" | "CUSTOM">("RESULTS");
  const [testRunType, setTestRunType] = useState<
    "BUILT_IN" | "CUSTOM" | null
  >(null);
  const [language, setLanguage] = useState<RunLanguage>("javascript");
  const [leftTab, setLeftTab] = useState<
    "DESCRIPTION" | "SOLUTIONS" | "QUESTIONS"
  >("DESCRIPTION");
  const [difficulty, setDifficulty] = useState("ALL");
  const effectiveDifficulty =
    fixedDifficulty ?? (difficulty === "ALL" ? undefined : difficulty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const documentRef = useRef<Y.Doc | null>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const selectedQuestion = socketSelectedQuestion ?? initialSelectedQuestion;
  const editorReadOnly = disabled && !previewMode;

  useEffect(() => {
    const controller = new AbortController();

    async function loadQuestions() {
      try {
        setLoading(true);
        setError("");

        const query = new URLSearchParams({ subject });
        if (effectiveDifficulty) query.set("difficulty", effectiveDifficulty);

        const response = await fetch(
          `${API_BASE_URL}/api/interview-questions?${query.toString()}`,
          {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        const data = (await response.json()) as QuestionListResponse;
        if (!response.ok) {
          throw new Error(data.message || "Failed to load questions");
        }

        setQuestions(data.questions ?? []);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Failed to load questions",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadQuestions();
    return () => controller.abort();
  }, [effectiveDifficulty, subject]);

  useEffect(() => {
    if (!socket) return;

    const handleQuestionSelected = (data: {
      sessionId: string;
      question: InterviewQuestion;
      language?: RunLanguage;
    }) => {
      if (data.sessionId !== sessionId) return;
      setSocketSelectedQuestion(data.question);
      const selectedLanguage = data.language ?? language;
      setLanguage(selectedLanguage);
      setLeftTab("DESCRIPTION");
      setTestResults([]);
      setTestRunType(null);
      setError("");
    };
    const handleLanguageSelected = (data: {
      sessionId: string;
      language: RunLanguage;
    }) => {
      if (data.sessionId !== sessionId) return;
      setLanguage(data.language);
    };
    const handleQuestionError = (data: { message: string }) => {
      setError(data.message);
    };
    const handleWorkspaceError = (data: { message: string }) => {
      setError(data.message);
    };

    socket.on("interview:question-selected", handleQuestionSelected);
    socket.on("interview:language-selected", handleLanguageSelected);
    socket.on("interview:question-error", handleQuestionError);
    socket.on("interview:workspace-error", handleWorkspaceError);
    return () => {
      socket.off("interview:question-selected", handleQuestionSelected);
      socket.off("interview:language-selected", handleLanguageSelected);
      socket.off("interview:question-error", handleQuestionError);
      socket.off("interview:workspace-error", handleWorkspaceError);
    };
  }, [language, sessionId, socket]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!socket || !editor || !editorReady || disabled) return;

    const model = editor.getModel();
    if (!model) return;

    const doc = new Y.Doc();
    const sharedText = doc.getText("code");
    let isSynced = false;

    const handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (!isSynced || origin === "remote") return;
      socket.emit("interview:code-update", {
        sessionId,
        update: Array.from(update),
      });
    };
    const handleSync = (data: { sessionId: string; update: number[] }) => {
      if (data.sessionId !== sessionId || !Array.isArray(data.update)) return;

      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");
      if (!bindingRef.current) {
        bindingRef.current = new MonacoBinding(
          sharedText,
          model,
          new Set([editor]),
        );
      }
      isSynced = true;
    };
    const handleRemoteUpdate = (data: {
      sessionId: string;
      update: number[];
    }) => {
      if (data.sessionId !== sessionId || !Array.isArray(data.update)) return;
      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");
    };

    documentRef.current = doc;
    doc.on("update", handleLocalUpdate);
    socket.on("interview:code-sync", handleSync);
    socket.on("interview:code-update", handleRemoteUpdate);
    if (socket.connected) {
      socket.emit("interview:code-sync-request", { sessionId });
    }

    return () => {
      socket.off("interview:code-sync", handleSync);
      socket.off("interview:code-update", handleRemoteUpdate);
      doc.off("update", handleLocalUpdate);
      bindingRef.current?.destroy();
      bindingRef.current = null;
      doc.destroy();
      if (documentRef.current === doc) documentRef.current = null;
    };
  }, [disabled, editorReady, sessionId, socket]);

  function selectQuestion(question: InterviewQuestion) {
    if (disabled && !previewMode) return;
    if (previewMode) {
      setSocketSelectedQuestion(question);
      editorRef.current?.setValue(makeStarterCode(question, language));
      setLeftTab("DESCRIPTION");
      setTestResults([]);
      setTestRunType(null);
      setError("");
      return;
    }
    if (!socket?.connected) {
      setError("Not connected to the interview server");
      return;
    }

    setError("");
    setLeftTab("DESCRIPTION");
    socket.emit("interview:select-question", {
      sessionId,
      questionId: question._id,
      language,
    });
    editorRef.current?.setValue(makeStarterCode(question, language));
  }

  function selectLanguage(nextLanguage: RunLanguage) {
    setLanguage(nextLanguage);
    if (selectedQuestion) {
      editorRef.current?.setValue(makeStarterCode(selectedQuestion, nextLanguage));
      setTestResults([]);
      setTestRunType(null);
    }
    if (!previewMode && socket?.connected) {
      socket.emit("interview:select-language", {
        sessionId,
        language: nextLanguage,
      });
    }
  }

  function handleLanguageChange(value: string) {
    const option = supportedLanguages.find((item) => item.value === value);
    if (option) selectLanguage(option.value);
  }

  async function runTestCases(
    inputs: unknown[][] =
      selectedQuestion?.testCases?.map(({ input }) => input) ?? [],
    runType: "BUILT_IN" | "CUSTOM" = "BUILT_IN",
  ) {
    const code = editorRef.current?.getValue() ?? "";
    if (!selectedQuestion?.functionName || !code.trim()) {
      setError("Select a question and add a solution before running tests.");
      return;
    }
    if (!/^[A-Za-z_$][\w$]*$/.test(selectedQuestion.functionName)) {
      setError("This question has an invalid solution function name.");
      return;
    }

    if (inputs.length === 0) {
      setError("No test cases are available for this question.");
      return;
    }

    setRunningTests(true);
    setError("");
    setTestResults([]);
    setTestRunType(runType);
    try {
      const expectedResponse = await fetch(
        `${API_BASE_URL}/api/interview-questions/${encodeURIComponent(selectedQuestion._id)}/expected-results`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputs }),
        },
      );
      const expectedData =
        (await expectedResponse.json()) as ExpectedResultsResponse;
      if (!expectedResponse.ok || !expectedData.expectedOutputs) {
        throw new Error(
          expectedData.message || "Could not calculate expected test results",
        );
      }

      const results: TestResult[] = [];
      for (const [index, input] of inputs.entries()) {
        const functionName = selectedQuestion.functionName;
        const { harness, stdin } = createTestHarness(
          code,
          functionName,
          input,
          language,
        );
        const execution = await executeCode(harness, language, stdin);
        const actualOutput = execution.stdout.trim();
        const expectedOutput = stableStringify(
          expectedData.expectedOutputs[index],
        );
        const actualValue = (() => {
          try {
            return stableStringify(
              JSON.parse(actualOutput.replace(/,\s+/g, ",")) as unknown,
            );
          } catch {
            return actualOutput;
          }
        })();
        const passed =
          execution.status === "Accepted" && actualValue === expectedOutput;
        results.push({
          passed,
          input,
          actual:
            execution.status === "Accepted"
              ? actualOutput || "(no output)"
              : execution.stderr ||
                execution.compileOutput ||
                execution.status,
          expected: expectedOutput,
          status: execution.status,
        });
        setTestResults([...results]);
        if (execution.status !== "Accepted") break;
      }
    } catch (testError) {
      setError(
        testError instanceof Error
          ? testError.message
          : "Could not run the test cases",
      );
    } finally {
      setRunningTests(false);
    }
  }

  async function runCustomTests() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(customTestCasesJson);
    } catch {
      setError("Custom test cases must be valid JSON.");
      return;
    }

    if (
      !Array.isArray(parsed) ||
      parsed.length === 0 ||
      !parsed.every(isArgumentList)
    ) {
      setError(
        "Enter a JSON array where each item contains the function arguments for one test case.",
      );
      return;
    }

    await runTestCases(parsed, "CUSTOM");
  }

  function createTestHarness(
    solution: string,
    functionName: string,
    input: unknown[],
    selectedLanguage: RunLanguage,
  ) {
    if (selectedLanguage === "javascript") {
      return {
        harness: [
          solution,
          "",
          'const __input = JSON.parse(require("fs").readFileSync(0, "utf8"));',
          `const __result = ${functionName}(...__input);`,
          "process.stdout.write(JSON.stringify(__result));",
        ].join("\n"),
        stdin: JSON.stringify(input),
      };
    }
    if (selectedLanguage === "python") {
      return {
        harness: [
          solution,
          "",
          "import json",
          "__input = json.loads(input())",
          `__result = ${functionName}(*__input)`,
          "print(json.dumps(__result, separators=(',', ':')))",
        ].join("\n"),
        stdin: JSON.stringify(input),
      };
    }
    if (selectedLanguage === "java") {
      const args = input.map(toJavaLiteral).join(", ");
      return {
        harness: [
          "import java.util.*;",
          `class Solution {\n${solution}\n}`,
          "public class Main {",
          "  public static void main(String[] args) {",
          `    int result = new Solution().${functionName}(${args});`,
          "    System.out.println(result);",
          "  }",
          "}",
        ].join("\n"),
        stdin: "",
      };
    }

    const args = input.map(toCppLiteral).join(", ");
    return {
      harness: [
        "#include <bits/stdc++.h>",
        "using namespace std;",
        "template <typename T> void printResult(const T& value) { cout << boolalpha << value; }",
        "void printResult(const string& value) {",
        "  cout << '\"';",
        "  for (char ch : value) { if (ch == '\\\\' || ch == '\"') cout << '\\\\'; cout << ch; }",
        "  cout << '\"';",
        "}",
        "template <typename T> void printResult(const vector<T>& values) {",
        "  cout << '[';",
        "  for (size_t i = 0; i < values.size(); ++i) {",
        "    if (i) cout << ',';",
        "    printResult(values[i]);",
        "  }",
        "  cout << ']';",
        "}",
        solution,
        "int main() {",
        `  auto result = ${functionName}(${args});`,
        "  printResult(result);",
        "  return 0;",
        "}",
      ].join("\n"),
      stdin: "",
    };
  }

  return (
    <section
      aria-labelledby="interview-question-heading"
      className="mt-0 grid min-h-[calc(100vh-6rem)] flex-1 gap-2 rounded-xl border border-white/10 bg-[#242424] p-2 text-white xl:min-h-0 xl:grid-cols-[minmax(20rem,1fr)_minmax(0,1fr)]"
    >
      <div className="flex min-h-[36rem] min-w-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#252526] xl:min-h-0">
        <div className="flex min-h-11 items-center justify-between border-b border-slate-700 px-4">
          <div
            role="tablist"
            aria-label="Interview problem panels"
            className="flex h-full items-stretch gap-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "DESCRIPTION"}
              onClick={() => setLeftTab("DESCRIPTION")}
              className={`border-b-2 text-sm ${
                leftTab === "DESCRIPTION"
                  ? "border-blue-500 text-white"
                  : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              Description
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "SOLUTIONS"}
              onClick={() => setLeftTab("SOLUTIONS")}
              className={`border-b-2 text-sm ${
                leftTab === "SOLUTIONS"
                  ? "border-blue-500 text-white"
                  : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              Solutions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "QUESTIONS"}
              onClick={() => setLeftTab("QUESTIONS")}
              className={`border-b-2 text-sm ${
                leftTab === "QUESTIONS"
                  ? "border-blue-500 text-white"
                  : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              Questions
            </button>
          </div>
          <span className="text-xs text-slate-400">
            {subject.replaceAll("_", " ")}
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-4">
          {error && (
            <p role="alert" className="mb-3 text-sm text-red-300">
              {error}
            </p>
          )}

          {leftTab === "SOLUTIONS" ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
              <h2 className="text-xl font-semibold">
                {selectedQuestion?.title ?? "Interview solutions"}
              </h2>
              {!selectedQuestion ? (
                <p className="text-sm text-slate-400">
                  Select a question to view its solution walkthroughs.
                </p>
              ) : (
                <>
                  {selectedQuestion.solutions?.length ? (
                    selectedQuestion.solutions.map((solution) => (
                      <article
                        key={solution.title}
                        className="overflow-hidden rounded-lg border border-slate-700 bg-slate-900"
                      >
                        <div className="border-b border-slate-700 px-4 py-3">
                          <h3 className="font-semibold">{solution.title}</h3>
                          <p className="mt-1 text-xs text-slate-400">
                            Time: {solution.timeComplexity} · Space:{" "}
                            {solution.spaceComplexity}
                          </p>
                        </div>
                        <p className="px-4 pt-4 text-sm leading-6 text-slate-300">
                          {solution.approach}
                        </p>
                        <pre className="overflow-x-auto p-4 text-xs leading-5 text-slate-200">
                          <code>{solution.code}</code>
                        </pre>
                        <div className="border-t border-slate-700 px-4 py-3">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                            Dry run
                          </h4>
                          <p className="mt-1 text-sm leading-6 text-slate-300">
                            {solution.dryRun}
                          </p>
                        </div>
                      </article>
                    ))
                  ) : (
                    <p className="text-sm text-slate-400">
                      Solution walkthroughs are not available for this question yet.
                    </p>
                  )}
                  <p className="text-xs text-slate-400">
                    Expected outputs for built-in and custom tests are calculated
                    by the optimal reference on the server.
                  </p>
                </>
              )}
            </div>
          ) : leftTab === "QUESTIONS" ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 id="interview-question-heading" className="text-lg font-semibold">
                  Choose a question
                </h2>
                {fixedDifficulty ? (
                  <span className="rounded-full bg-slate-700 px-3 py-1 text-xs text-slate-200">
                    {fixedDifficulty}
                  </span>
                ) : (
                  <label className="flex items-center gap-2 text-sm text-slate-300">
                    Difficulty
                    <select
                      id="question-difficulty"
                      value={difficulty}
                      onChange={(event) => setDifficulty(event.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-800 p-2"
                    >
                      <option value="ALL">All</option>
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </select>
                  </label>
                )}
              </div>
              {loading ? (
                <p role="status" className="text-sm text-slate-400">
                  Loading questions...
                </p>
              ) : questions.length === 0 ? (
                <p className="text-sm text-slate-400">No questions found.</p>
              ) : (
                <ul className="space-y-2">
                  {questions.map((question) => (
                    <li key={question._id}>
                      <button
                        type="button"
                        onClick={() => selectQuestion(question)}
                        disabled={disabled && !previewMode}
                        aria-pressed={selectedQuestion?._id === question._id}
                        className={`w-full rounded-lg border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          selectedQuestion?._id === question._id
                            ? "border-blue-500 bg-blue-500/10"
                            : "border-slate-700 bg-slate-900 hover:border-blue-500"
                        }`}
                      >
                        <span className="block font-medium">{question.title}</span>
                        <span className="mt-2 block text-xs text-slate-400">
                          {question.difficulty}
                          {(question.tags ?? []).length > 0
                            ? ` · ${(question.tags ?? []).join(", ")}`
                            : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : selectedQuestion ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="mb-5">
                <h2 id="interview-question-heading" className="text-2xl font-semibold">
                  {selectedQuestion.title}
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      selectedQuestion.difficulty === "HARD"
                        ? "bg-red-500/15 text-red-300"
                        : selectedQuestion.difficulty === "MEDIUM"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {selectedQuestion.difficulty}
                  </span>
                  {(selectedQuestion.tags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-slate-700 px-3 py-1 text-xs text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-4 text-sm leading-6 text-slate-200">
                <p className="whitespace-pre-wrap">
                  {selectedQuestion.description}
                </p>
                {(selectedQuestion.examples ?? []).map((example, index) => (
                  <div
                    key={`${example.input}-${index}`}
                    className="border-l-2 border-slate-600 bg-slate-900/70 p-4"
                  >
                    <h3 className="mb-2 font-semibold">Example {index + 1}</h3>
                    <p>
                      <strong>Input:</strong> {example.input}
                    </p>
                    <p>
                      <strong>Output:</strong> {example.output}
                    </p>
                    {example.explanation && (
                      <p className="mt-2 text-slate-400">
                        <strong>Explanation:</strong> {example.explanation}
                      </p>
                    )}
                  </div>
                ))}
                {(selectedQuestion.constraints ?? []).length > 0 && (
                  <div>
                    <h3 className="font-semibold">Constraints</h3>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-400">
                      {selectedQuestion.constraints.map((constraint, index) => (
                        <li key={`${constraint}-${index}`}>{constraint}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
              <h2 id="interview-question-heading" className="text-xl font-semibold">
                {subject.replaceAll("_", " ")} Interview
              </h2>
              <p className="mt-2 max-w-sm text-sm text-slate-400">
                Choose a question to view its description, examples, and constraints.
              </p>
              <button
                type="button"
                onClick={() => setLeftTab("QUESTIONS")}
                className="mt-4 rounded-lg bg-slate-700 px-4 py-2 text-sm hover:bg-slate-600"
              >
                Browse questions
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex min-h-[36rem] min-w-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#252526] xl:min-h-0">
        <div className="flex min-h-11 items-center justify-between border-b border-slate-700 px-4">
          <h2 className="font-semibold text-slate-100">Code</h2>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Language
              <select
                aria-label="Programming language"
                value={language}
                onChange={(event) => handleLanguageChange(event.target.value)}
                disabled={editorReadOnly}
                className="rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5 text-sm text-white disabled:opacity-50"
              >
                {supportedLanguages.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => void runTestCases()}
              disabled={
                editorReadOnly ||
                runningTests ||
                !selectedQuestion?.testCases?.length
              }
              className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {runningTests ? "Running..." : "Run Code"}
            </button>
          </div>
        </div>
        <div className="min-h-[20rem] flex-1 overflow-hidden xl:min-h-0">
          <Editor
            height="100%"
            language={language}
            theme="vs-dark"
            defaultValue=""
            onMount={(editor) => {
              editorRef.current = editor;
              editor.layout();
              setEditorReady(true);
            }}
            options={{
              readOnly: editorReadOnly,
              minimap: { enabled: false },
              fontSize: 14,
              scrollBeyondLastLine: false,
              wordWrap: "on",
              automaticLayout: true,
              padding: { top: 16 },
            }}
          />
        </div>
        <div className="h-56 shrink-0 overflow-y-auto border-t border-slate-700 bg-[#202020] p-3 xl:h-[28vh] xl:min-h-48 xl:max-h-80">
          <div className="mb-3 flex items-center gap-4 border-b border-slate-700">
            <button
              type="button"
              onClick={() => setTestPanel("RESULTS")}
              aria-pressed={testPanel === "RESULTS"}
              className={`border-b-2 pb-2 text-sm ${
                testPanel === "RESULTS"
                  ? "border-emerald-400 text-white"
                  : "border-transparent text-slate-400"
              }`}
            >
              Test Result
            </button>
            <button
              type="button"
              onClick={() => setTestPanel("CUSTOM")}
              aria-pressed={testPanel === "CUSTOM"}
              className={`border-b-2 pb-2 text-sm ${
                testPanel === "CUSTOM"
                  ? "border-emerald-400 text-white"
                  : "border-transparent text-slate-400"
              }`}
            >
              Custom Test Cases
            </button>
          </div>
          {testPanel === "CUSTOM" && (
            <div className="mb-3 space-y-2">
              <p className="text-xs text-slate-400">
                Enter only function arguments for each test. The expected
                outputs are calculated using the optimal reference solution.
              </p>
              <textarea
                aria-label="Custom test cases in JSON"
                value={customTestCasesJson}
                onChange={(event) => setCustomTestCasesJson(event.target.value)}
                placeholder={'[\n  [[3, 0, 1]],\n  [[0, 1]]\n]'}
                rows={3}
                disabled={editorReadOnly || runningTests}
                className="w-full resize-y rounded-md border border-slate-700 bg-[#171717] p-2 font-mono text-xs text-slate-200 placeholder:text-slate-600 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => void runCustomTests()}
                disabled={editorReadOnly || runningTests || !selectedQuestion}
                className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {runningTests && testRunType === "CUSTOM"
                  ? "Running custom tests..."
                  : "Run Custom Tests"}
              </button>
            </div>
          )}
          {testResults.length === 0 ? (
            <p className="text-center text-sm text-slate-500">
              {testPanel === "CUSTOM"
                ? "Custom test results will appear here."
                : "Run the built-in or custom tests to see results."}
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs text-slate-400">
                {testRunType === "CUSTOM"
                  ? "Custom tests · expected output from optimal reference"
                  : "Built-in tests · expected output from optimal reference"}
              </p>
              <ul className="space-y-2" aria-live="polite">
                {testResults.map((result, index) => (
                  <li
                    key={index}
                    className={`rounded-lg border p-3 text-sm ${
                      result.passed
                        ? "border-emerald-500/30 bg-emerald-500/10"
                        : "border-red-500/30 bg-red-500/10"
                    }`}
                  >
                    <p className="font-medium">
                      Test {index + 1}: {result.passed ? "Passed" : "Failed"}
                    </p>
                    <div className="mt-2 space-y-1 text-xs text-slate-300">
                      <p>Input: {stableStringify(result.input)}</p>
                      <p>Expected: {result.expected}</p>
                      <p>Received: {result.actual}</p>
                      <p>Execution: {result.status}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {testRunType === "BUILT_IN" &&
            selectedQuestion &&
            testResults.length === (selectedQuestion.testCases ?? []).length &&
            testResults.length > 0 &&
            testResults.every((result) => result.passed) && (
              <p className="mt-3 text-sm font-medium text-emerald-300">
                All built-in test cases passed.
              </p>
            )}
        </div>
        <p className="border-t border-slate-700 px-4 py-1.5 text-xs text-slate-500">
          Solution function:{" "}
          {selectedQuestion?.functionName ?? "select a question first"}
        </p>
      </div>
    </section>
  );
}
