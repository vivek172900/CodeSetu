"use client";

import Editor from "@monaco-editor/react";
import {
  useEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import type { editor as MonacoEditor } from "monaco-editor";
import * as Y from "yjs";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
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
  currentUserId: string;
  peerInterview: boolean;
  roundState: InterviewRoundState | null;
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

type ResizablePanelStyle = CSSProperties & {
  "--left-column-size": string;
};

type TestResult = {
  passed: boolean;
  input: unknown[];
  actual: string;
  expected: string;
  status: string;
};

export type InterviewRoundState = {
  roundNumber: number;
  solverId: string;
  interviewerId: string;
  questionId: string | null;
  status: "WAITING" | "ACTIVE";
  scores: {
    userId: string;
    points: number;
    solvedCount: number;
  }[];
};

const supportedLanguages: { value: RunLanguage; label: string }[] = [
  { value: "javascript", label: "JavaScript" },
  { value: "python", label: "Python" },
  { value: "java", label: "Java" },
  { value: "cpp", label: "C++" },
];

const collaboratorColors = {
  solver: "#38bdf8",
  interviewer: "#c084fc",
  participant: "#fbbf24",
} as const;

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
  currentUserId,
  peerInterview,
  roundState,
  previewMode = false,
}: Props) {
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [socketSelectedQuestion, setSocketSelectedQuestion] =
    useState<InterviewQuestion | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [workspaceSynced, setWorkspaceSynced] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [customTestCasesJson, setCustomTestCasesJson] = useState("");
  const [testPanel, setTestPanel] = useState<"RESULTS" | "CUSTOM">("RESULTS");
  const [testRunType, setTestRunType] = useState<
    "BUILT_IN" | "CUSTOM" | null
  >(null);
  const [language, setLanguage] = useState<RunLanguage>("javascript");
  const [leftTab, setLeftTab] = useState<
    "DESCRIPTION" | "RULES" | "POINTS" | "SOLUTIONS" | "QUESTIONS"
  >(peerInterview ? "RULES" : "DESCRIPTION");
  const [leftColumnRatio, setLeftColumnRatio] = useState(1);
  const [difficulty, setDifficulty] = useState("ALL");
  const effectiveDifficulty =
    fixedDifficulty ?? (difficulty === "ALL" ? undefined : difficulty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [roundCompletionNotice, setRoundCompletionNotice] = useState<{
    roundNumber: number;
    pointsEarned: number;
  } | null>(null);
  const [completionModalDismissed, setCompletionModalDismissed] =
    useState(false);
  const layoutRef = useRef<HTMLElement | null>(null);
  const completionModalRef = useRef<HTMLElement | null>(null);
  const previousRoundStateRef = useRef(roundState);
  const awarenessRef = useRef<Awareness | null>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const documentRef = useRef<Y.Doc | null>(null);
  const bindingRef = useRef<MonacoBinding | null>(null);
  const initializedQuestionRef = useRef<string | null>(null);
  const isPeerRound = peerInterview && roundState !== null && !previewMode;
  const selectedQuestion =
    isPeerRound && roundState?.status === "WAITING"
      ? null
      : socketSelectedQuestion ?? initialSelectedQuestion;
  const isInterviewer =
    isPeerRound && currentUserId === roundState?.interviewerId;
  const isAssignedSolver =
    isPeerRound && currentUserId === roundState?.solverId;
  const isSolver =
    isAssignedSolver && roundState?.status === "ACTIVE";
  const localCollaboratorRole =
    roundState?.solverId === currentUserId
      ? "solver"
      : roundState?.interviewerId === currentUserId
        ? "interviewer"
        : "participant";
  const partnerCollaboratorRole =
    localCollaboratorRole === "solver"
      ? "interviewer"
      : localCollaboratorRole === "interviewer"
        ? "solver"
        : "participant";
  const localCollaboratorRoleRef = useRef(localCollaboratorRole);
  const localCursorColor = collaboratorColors[localCollaboratorRole];
  const partnerCursorColor = collaboratorColors[partnerCollaboratorRole];
  const canSelectQuestions =
    !isPeerRound || (isInterviewer && roundState?.status === "WAITING");
  const editorReadOnly = previewMode
    ? false
    : disabled || (peerInterview && roundState?.status !== "ACTIVE");
  const solverControlsDisabled =
    editorReadOnly || (isPeerRound && !isSolver);
  const canViewSolutions = !isPeerRound || isInterviewer;
  const canShowQuestionList = !isPeerRound || isInterviewer;
  const activeLeftTab =
    isPeerRound && roundState
      ? !isInterviewer && leftTab === "SOLUTIONS"
        ? "DESCRIPTION"
        : isInterviewer &&
            roundState.status === "WAITING" &&
            leftTab !== "RULES" &&
            leftTab !== "POINTS"
          ? "QUESTIONS"
          : roundState.status === "ACTIVE" && leftTab === "QUESTIONS"
            ? "DESCRIPTION"
            : leftTab
      : leftTab;
  const leftColumnPercent = Math.round(
    (leftColumnRatio / (1 + leftColumnRatio)) * 100,
  );
  const isCompletionModalOpen =
    roundCompletionNotice !== null && !completionModalDismissed;

  useEffect(() => {
    const previousRound = previousRoundStateRef.current;
    if (
      previousRound?.status === "ACTIVE" &&
      previousRound.solverId === currentUserId &&
      roundState?.status === "WAITING" &&
      roundState.roundNumber === previousRound.roundNumber + 1
    ) {
      const previousPoints =
        previousRound.scores.find((score) => score.userId === currentUserId)
          ?.points ?? 0;
      const updatedPoints =
        roundState.scores.find((score) => score.userId === currentUserId)
          ?.points ?? previousPoints;

      setRoundCompletionNotice({
        roundNumber: previousRound.roundNumber,
        pointsEarned: Math.max(0, updatedPoints - previousPoints),
      });
      setCompletionModalDismissed(false);
      setLeftTab("QUESTIONS");
    }

    previousRoundStateRef.current = roundState;
  }, [currentUserId, roundState]);

  useEffect(() => {
    if (isCompletionModalOpen) completionModalRef.current?.focus();
  }, [isCompletionModalOpen]);

  useEffect(() => {
    const editor = editorRef.current;
    if (
      !isPeerRound ||
      !isSolver ||
      !selectedQuestion ||
      !editorReady ||
      !workspaceSynced ||
      !editor ||
      initializedQuestionRef.current === selectedQuestion._id
    ) {
      return;
    }

    if (!editor.getValue().trim()) {
      editor.setValue(makeStarterCode(selectedQuestion, language));
    }
    initializedQuestionRef.current = selectedQuestion._id;
  }, [
    editorReady,
    isPeerRound,
    isSolver,
    language,
    selectedQuestion,
    workspaceSynced,
  ]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadQuestions() {
      try {
        setLoading(true);
        setError("");

        const query = new URLSearchParams({ subject, sessionId });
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
  }, [effectiveDifficulty, sessionId, subject]);

  useEffect(() => {
    if (!socket) return;

    const handleQuestionSelected = (data: {
      sessionId: string;
      question: InterviewQuestion;
      language?: RunLanguage;
    }) => {
      if (data.sessionId !== sessionId) return;
      setSocketSelectedQuestion(data.question);
      setWorkspaceSynced(false);
      initializedQuestionRef.current = null;
      setRoundCompletionNotice(null);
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
    const handleRoundState = (data: {
      sessionId: string;
      roundState: InterviewRoundState | null;
    }) => {
      if (data.sessionId === sessionId && data.roundState?.status === "WAITING") {
        setSocketSelectedQuestion(null);
        setWorkspaceSynced(false);
      }
    };

    socket.on("interview:question-selected", handleQuestionSelected);
    socket.on("interview:round-state", handleRoundState);
    socket.on("interview:language-selected", handleLanguageSelected);
    socket.on("interview:question-error", handleQuestionError);
    socket.on("interview:workspace-error", handleWorkspaceError);
    return () => {
      socket.off("interview:question-selected", handleQuestionSelected);
      socket.off("interview:round-state", handleRoundState);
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
    const awareness = new Awareness(doc);
    let isSynced = false;
    awarenessRef.current = awareness;

    const styles = document.createElement("style");
    document.head.appendChild(styles);
    const renderRemoteSelections = () => {
      const rules: string[] = [];
      awareness.getStates().forEach((state, clientId) => {
        if (clientId === awareness.clientID) return;
        const role = state.user?.role;
        const color =
          role === "solver"
            ? collaboratorColors.solver
            : role === "interviewer"
              ? collaboratorColors.interviewer
              : collaboratorColors.participant;
        rules.push(`
          .yRemoteSelection-${clientId} {
            background-color: ${color}40 !important;
          }
          .yRemoteSelectionHead-${clientId} {
            position: absolute;
            border-left: ${color} solid 2px;
            border-top: ${color} solid 2px;
            border-bottom: ${color} solid 2px;
            height: 100%;
            box-sizing: border-box;
          }
        `);
      });
      styles.textContent = rules.join("\n");
    };

    const publishAwareness = (
      changes: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      if (origin === "remote" || !socket.connected) return;
      const changedClients = [
        ...changes.added,
        ...changes.updated,
        ...changes.removed,
      ];
      if (changedClients.length === 0) return;
      socket.emit("interview:awareness-update", {
        sessionId,
        update: Array.from(
          encodeAwarenessUpdate(awareness, changedClients),
        ),
      });
    };
    const handleAwarenessUpdate = (data: {
      sessionId: string;
      update: number[];
    }) => {
      if (
        data.sessionId !== sessionId ||
        !Array.isArray(data.update) ||
        data.update.length === 0 ||
        data.update.length > 100000 ||
        !data.update.every(
          (byte) =>
            Number.isInteger(byte) && byte >= 0 && byte <= 255,
        )
      ) {
        return;
      }
      try {
        applyAwarenessUpdate(
          awareness,
          new Uint8Array(data.update),
          "remote",
        );
      } catch (awarenessError) {
        console.error("Could not apply collaborator cursor update:", awarenessError);
        setError("Could not synchronize collaborator cursor highlights.");
      }
    };
    const sendLocalAwareness = () => {
      if (!socket.connected || !awareness.getLocalState()) return;
      socket.emit("interview:awareness-update", {
        sessionId,
        update: Array.from(
          encodeAwarenessUpdate(awareness, [awareness.clientID]),
        ),
      });
    };
    const handleAwarenessSyncRequest = (data: { sessionId: string }) => {
      if (data.sessionId === sessionId) sendLocalAwareness();
    };
    const requestAwarenessSync = () => {
      sendLocalAwareness();
      socket.emit("interview:awareness-sync-request", { sessionId });
    };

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
          awareness,
        );
      }
      isSynced = true;
      setWorkspaceSynced(true);
    };
    const handleRemoteUpdate = (data: {
      sessionId: string;
      update: number[];
    }) => {
      if (data.sessionId !== sessionId || !Array.isArray(data.update)) return;
      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");
    };

    awareness.on("update", publishAwareness);
    awareness.on("change", renderRemoteSelections);
    awareness.setLocalStateField("user", {
      role: localCollaboratorRoleRef.current,
    });
    documentRef.current = doc;
    doc.on("update", handleLocalUpdate);
    socket.on("interview:code-sync", handleSync);
    socket.on("interview:code-update", handleRemoteUpdate);
    socket.on("interview:awareness-update", handleAwarenessUpdate);
    socket.on(
      "interview:awareness-sync-request",
      handleAwarenessSyncRequest,
    );
    socket.on("connect", requestAwarenessSync);
    if (socket.connected) {
      socket.emit("interview:code-sync-request", { sessionId });
      requestAwarenessSync();
    }

    return () => {
      socket.off("interview:code-sync", handleSync);
      socket.off("interview:code-update", handleRemoteUpdate);
      socket.off("interview:awareness-update", handleAwarenessUpdate);
      socket.off(
        "interview:awareness-sync-request",
        handleAwarenessSyncRequest,
      );
      socket.off("connect", requestAwarenessSync);
      doc.off("update", handleLocalUpdate);
      bindingRef.current?.destroy();
      bindingRef.current = null;
      awareness.destroy();
      awarenessRef.current = null;
      styles.remove();
      doc.destroy();
      if (documentRef.current === doc) documentRef.current = null;
    };
  }, [disabled, editorReady, sessionId, socket]);

  useEffect(() => {
    localCollaboratorRoleRef.current = localCollaboratorRole;
    awarenessRef.current?.setLocalStateField("user", {
      role: localCollaboratorRole,
    });
  }, [localCollaboratorRole]);

  function selectQuestion(question: InterviewQuestion) {
    if (disabled && !previewMode) return;
    if (isPeerRound && !canSelectQuestions) return;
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
    setRoundCompletionNotice(null);
    setLeftTab("DESCRIPTION");
    socket.emit("interview:select-question", {
      sessionId,
      questionId: question._id,
      language,
    });
    if (!isPeerRound) {
      editorRef.current?.setValue(makeStarterCode(question, language));
    }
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
      if (
        runType === "BUILT_IN" &&
        results.length === inputs.length &&
        results.every((result) => result.passed) &&
        isPeerRound &&
        isSolver &&
        selectedQuestion
      ) {
        socket?.emit("interview:question-solved", {
          sessionId,
          questionId: selectedQuestion._id,
        });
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
      ref={layoutRef}
      aria-labelledby="interview-question-heading"
      style={
        {
          "--left-column-size": `${leftColumnRatio}fr`,
        } as ResizablePanelStyle
      }
      className="mt-0 grid min-h-[calc(100vh-6rem)] flex-1 gap-2 rounded-xl border border-white/10 bg-[#242424] p-2 text-white xl:min-h-0 xl:grid-cols-[minmax(18rem,var(--left-column-size))_12px_minmax(26rem,1fr)] xl:gap-0"
    >
      <div
        inert={isCompletionModalOpen}
        aria-hidden={isCompletionModalOpen}
        className="flex min-h-[36rem] min-w-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#252526] xl:min-h-0"
      >
        <div className="flex min-h-11 items-center justify-between border-b border-slate-700 px-4">
          <div
            role="tablist"
            aria-label="Interview problem panels"
            className="flex h-full items-stretch gap-4 overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeLeftTab === "DESCRIPTION"}
              onClick={() => setLeftTab("DESCRIPTION")}
              className={`border-b-2 text-sm ${
                activeLeftTab === "DESCRIPTION"
                  ? "border-blue-500 text-white"
                  : "border-transparent text-slate-400 hover:text-white"
              }`}
            >
              Description
            </button>
            {peerInterview && (
              <button
                type="button"
                role="tab"
                aria-selected={activeLeftTab === "RULES"}
                onClick={() => setLeftTab("RULES")}
                className={`border-b-2 text-sm ${
                  activeLeftTab === "RULES"
                    ? "border-blue-500 text-white"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                Rules
              </button>
            )}
            {peerInterview && (
              <button
                type="button"
                role="tab"
                aria-selected={activeLeftTab === "POINTS"}
                onClick={() => setLeftTab("POINTS")}
                className={`shrink-0 border-b-2 text-sm ${
                  activeLeftTab === "POINTS"
                    ? "border-blue-500 text-white"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                Points
              </button>
            )}
            {canViewSolutions && (
              <button
                type="button"
                role="tab"
                aria-selected={activeLeftTab === "SOLUTIONS"}
                onClick={() => setLeftTab("SOLUTIONS")}
                className={`border-b-2 text-sm ${
                  activeLeftTab === "SOLUTIONS"
                    ? "border-blue-500 text-white"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                Solutions
              </button>
            )}
            {canShowQuestionList && (
              <button
                type="button"
                role="tab"
                aria-selected={activeLeftTab === "QUESTIONS"}
                onClick={() => setLeftTab("QUESTIONS")}
                disabled={isPeerRound && !canSelectQuestions}
                className={`border-b-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                  activeLeftTab === "QUESTIONS"
                    ? "border-blue-500 text-white"
                    : "border-transparent text-slate-400 hover:text-white"
                }`}
              >
                Questions
              </button>
            )}
          </div>
          <span className="text-xs text-slate-400">
            {subject.replaceAll("_", " ")}
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-4">
          {activeLeftTab === "POINTS" ? (
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-300">
                  Live scoreboard
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Interview points</h2>
                {roundState && (
                  <p className="mt-2 text-sm text-slate-400">
                    Question {roundState.roundNumber}
                    {isAssignedSolver
                      ? " · Your turn to solve"
                      : isInterviewer
                        ? " · You are interviewing"
                        : ""}
                  </p>
                )}
              </div>
              {roundState && (
                <div className="grid gap-3 sm:grid-cols-2" aria-label="Interview scores">
                  {roundState.scores.map((score) => (
                    <article
                      key={score.userId}
                      className="rounded-xl border border-slate-700 bg-slate-900 p-4"
                    >
                      <p className="text-sm text-slate-400">
                        {score.userId === currentUserId ? "You" : "Partner"}
                      </p>
                      <p className="mt-1 text-2xl font-semibold text-emerald-300">
                        {score.points} <span className="text-sm">pts</span>
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {score.solvedCount} questions completed
                      </p>
                    </article>
                  ))}
                </div>
              )}
              <section>
                <h3 className="font-semibold">Points per question</h3>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                  <p className="rounded-lg border border-slate-700 bg-slate-900 p-3">
                    <span className="block text-slate-400">Easy</span>
                    <strong className="mt-1 block text-emerald-300">+1</strong>
                  </p>
                  <p className="rounded-lg border border-slate-700 bg-slate-900 p-3">
                    <span className="block text-slate-400">Medium</span>
                    <strong className="mt-1 block text-amber-300">+3</strong>
                  </p>
                  <p className="rounded-lg border border-slate-700 bg-slate-900 p-3">
                    <span className="block text-slate-400">Hard</span>
                    <strong className="mt-1 block text-rose-300">+5</strong>
                  </p>
                </div>
              </section>
              <p className="text-sm leading-6 text-slate-400">
                Points are awarded after the solver passes every built-in test.
                Scores are also included in interview feedback and history.
              </p>
            </div>
          ) : activeLeftTab === "RULES" ? (
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-300">
                  Peer interview guide
                </p>
                <h2 className="mt-2 text-2xl font-semibold">
                  How this interview works
                </h2>
              </div>
              <section>
                <h3 className="font-semibold">Roles and question order</h3>
                <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-300">
                  <li>The first participant solves question 1; the second participant interviews and chooses it.</li>
                  <li>After a successful solution, the roles switch automatically for the next question.</li>
                  <li>During an active question, both participants can edit the shared code and see the other person’s colored cursor and selection. The solver changes language and runs tests; the interviewer guides and can view solutions.</li>
                </ol>
              </section>
              <p className="text-sm leading-6 text-slate-300">
                Pass every built-in test to complete a question and advance the
                interview. See the Points tab for live scores and point values.
              </p>
              {isPeerRound && roundState && (
                <p className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-300">
                  This is question {roundState.roundNumber}.{" "}
                  {isAssignedSolver
                    ? "You are the assigned solver."
                    : isInterviewer
                      ? "You are the interviewer for this question."
                      : "Your role is not assigned to this round."}
                </p>
              )}
            </div>
          ) : activeLeftTab === "SOLUTIONS" ? (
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
          ) : activeLeftTab === "QUESTIONS" ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {isPeerRound && isInterviewer && roundState?.status === "WAITING" && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mb-4 rounded-xl border p-4 ${
                    roundCompletionNotice
                      ? "border-emerald-400/40 bg-emerald-400/10"
                      : "border-blue-400/30 bg-blue-400/5"
                  }`}
                >
                  <h3 className="font-semibold text-white">
                    {roundCompletionNotice
                      ? "Problem solved!"
                      : "You are the interviewer"}
                  </h3>
                  {roundCompletionNotice ? (
                    <>
                      <p className="mt-2 text-sm leading-6 text-slate-200">
                        You passed every built-in test for question{" "}
                        {roundCompletionNotice.roundNumber} and earned{" "}
                        {roundCompletionNotice.pointsEarned} point
                        {roundCompletionNotice.pointsEarned === 1 ? "" : "s"}.
                      </p>
                      <p className="mt-2 text-sm leading-6 text-slate-200">
                        It is now your turn to interview. Choose a question
                        below to give to your opponent; they will solve it while
                        you guide them.
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm leading-6 text-slate-300">
                      Choose a question below for your partner to solve. Your
                      selection starts the next round, and you will be able to
                      view the solution while they work.
                    </p>
                  )}
                </div>
              )}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 id="interview-question-heading" className="text-lg font-semibold">
                  {isPeerRound && isInterviewer
                    ? "Choose a question for your partner"
                    : "Choose a question"}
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
                        disabled={
                          (disabled && !previewMode) ||
                          (isPeerRound && !canSelectQuestions)
                        }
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
                {isPeerRound && isAssignedSolver
                  ? "Waiting for your interviewer"
                  : `${subject.replaceAll("_", " ")} Interview`}
              </h2>
              <p className="mt-2 max-w-sm text-sm text-slate-400">
                {isPeerRound && isSolver
                  ? "Your interviewer will select the next question. The editor will unlock when it is ready."
                  : "Choose a question to view its description, examples, and constraints."}
              </p>
              {(!isPeerRound || isInterviewer) && (
                <button
                  type="button"
                  onClick={() => setLeftTab("QUESTIONS")}
                  disabled={isPeerRound && !canSelectQuestions}
                  className="mt-4 rounded-lg bg-slate-700 px-4 py-2 text-sm hover:bg-slate-600 disabled:opacity-50"
                >
                  Browse questions
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        inert={isCompletionModalOpen}
        aria-hidden={isCompletionModalOpen}
        role="separator"
        aria-label="Resize interview panels"
        aria-orientation="vertical"
        aria-valuemin={20}
        aria-valuemax={60}
        aria-valuenow={leftColumnPercent}
        aria-valuetext={`Information panel width ${leftColumnPercent}%`}
        tabIndex={0}
        title="Drag to resize panels, or use the arrow keys"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const container = layoutRef.current;
          if (!container) return;

          const bounds = container.getBoundingClientRect();
          const computedStyle = window.getComputedStyle(container);
          const borderLeft = parseFloat(computedStyle.borderLeftWidth);
          const borderRight = parseFloat(computedStyle.borderRightWidth);
          const paddingLeft = parseFloat(computedStyle.paddingLeft);
          const paddingRight = parseFloat(computedStyle.paddingRight);
          const contentLeft =
            bounds.left + borderLeft + paddingLeft;
          const contentWidth =
            bounds.width -
            borderLeft -
            borderRight -
            paddingLeft -
            paddingRight;
          const resizableWidth = contentWidth - 12;
          const minimumLeftWidth = Math.max(288, resizableWidth * 0.2);
          const maximumLeftWidth = Math.min(
            resizableWidth - 416,
            resizableWidth * 0.6,
          );
          if (maximumLeftWidth <= minimumLeftWidth) return;

          const pointerLeftWidth =
            event.clientX - contentLeft - 6;
          const leftWidth = Math.max(
            minimumLeftWidth,
            Math.min(maximumLeftWidth, pointerLeftWidth),
          );
          setLeftColumnRatio(leftWidth / (resizableWidth - leftWidth));
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const nextPercent = Math.max(
            20,
            Math.min(
              60,
              leftColumnPercent + (event.key === "ArrowRight" ? 3 : -3),
            ),
          );
          setLeftColumnRatio(nextPercent / (100 - nextPercent));
        }}
        className="group hidden cursor-col-resize touch-none items-center justify-center outline-none focus-visible:bg-blue-500/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 xl:flex"
      >
        <span className="h-10 w-1 rounded-full bg-slate-600 transition-colors group-hover:bg-blue-400 group-focus-visible:bg-blue-400" />
      </div>

      <div
        inert={isCompletionModalOpen}
        aria-hidden={isCompletionModalOpen}
        className="flex min-h-[36rem] min-w-0 flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#252526] xl:min-h-0"
      >
        <div className="flex min-h-11 items-center justify-between border-b border-slate-700 px-4">
          <h2 className="font-semibold text-slate-100">Code</h2>
          <div className="flex items-center gap-2">
            {isPeerRound && (
              <div
                className="mr-2 hidden items-center gap-3 text-xs text-slate-400 sm:flex"
                aria-label="Collaborative editor cursor colors"
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: localCursorColor }}
                  />
                  You
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: partnerCursorColor }}
                  />
                  Partner
                </span>
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Language
              <select
                aria-label="Programming language"
                value={language}
                onChange={(event) => handleLanguageChange(event.target.value)}
                disabled={solverControlsDisabled}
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
                solverControlsDisabled ||
                runningTests ||
                !selectedQuestion?.testCases?.length
              }
              className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {runningTests ? "Running..." : "Run Code"}
            </button>
          </div>
        </div>
        <div
          style={
            {
              "--interview-local-cursor-color": localCursorColor,
              "--interview-local-selection-color": `${localCursorColor}40`,
            } as CSSProperties
          }
          className="interview-shared-editor min-h-[20rem] flex-1 overflow-hidden xl:min-h-0"
        >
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
                disabled={solverControlsDisabled || runningTests}
                className="w-full resize-y rounded-md border border-slate-700 bg-[#171717] p-2 font-mono text-xs text-slate-200 placeholder:text-slate-600 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => void runCustomTests()}
                disabled={solverControlsDisabled || runningTests || !selectedQuestion}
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
      {isCompletionModalOpen && roundCompletionNotice && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <section
            ref={completionModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="round-completion-title"
            aria-describedby="round-completion-description"
            tabIndex={-1}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#17191f] shadow-2xl shadow-black/60 outline-none"
          >
            <div className="border-b border-slate-700 px-6 py-5 sm:px-8">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-300">
                Excellent work
              </p>
              <h2
                id="round-completion-title"
                className="mt-2 text-2xl font-bold text-white"
              >
                Congratulations, you solved the problem!
              </h2>
              <p
                id="round-completion-description"
                className="mt-3 text-sm leading-6 text-slate-300"
              >
                You passed every built-in test for question{" "}
                {roundCompletionNotice.roundNumber} and earned{" "}
                {roundCompletionNotice.pointsEarned} point
                {roundCompletionNotice.pointsEarned === 1 ? "" : "s"}. It is
                now your turn to be the interviewer. Choose the next question
                to give your opponent; they will solve it while you guide them.
              </p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-6 sm:px-8">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold text-white">
                  Choose a question for your opponent
                </h3>
                {!fixedDifficulty && (
                  <label className="flex items-center gap-2 text-sm text-slate-300">
                    Difficulty
                    <select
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
              {error && (
                <p
                  role="alert"
                  className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
                >
                  {error}
                </p>
              )}
              {loading ? (
                <p role="status" className="py-8 text-center text-sm text-slate-400">
                  Loading questions...
                </p>
              ) : questions.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  No questions are available for this interview.
                </p>
              ) : (
                <ul className="space-y-2">
                  {questions.map((question) => (
                    <li key={question._id}>
                      <button
                        type="button"
                        onClick={() => selectQuestion(question)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 p-4 text-left transition hover:border-blue-400 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      >
                        <span className="block font-medium text-white">
                          {question.title}
                        </span>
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
            <div className="flex flex-col-reverse gap-3 border-t border-slate-700 bg-slate-900/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <p className="text-xs text-slate-400">
                Selecting a question assigns it to your opponent and begins the next round.
              </p>
              <button
                type="button"
                onClick={() => setCompletionModalDismissed(true)}
                className="shrink-0 rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Choose later
              </button>
            </div>
          </section>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="fixed bottom-5 left-5 z-[80] flex max-w-md items-start gap-4 rounded-xl border border-red-400/40 bg-red-950/95 px-4 py-3 text-sm text-red-100 shadow-2xl shadow-black/50"
        >
          <p className="flex-1">{error}</p>
          <button
            type="button"
            onClick={() => setError("")}
            className="shrink-0 rounded px-2 py-1 text-xs font-medium text-red-200 hover:bg-red-900"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
}
