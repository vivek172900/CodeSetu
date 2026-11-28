"use client";

import { useState, useEffect } from "react";
import Editor from "@monaco-editor/react";
import { useCollaboration } from "@/app/hooks/useCollaboration";
import * as Y from "yjs";
import { MonacoBinding } from "y-monaco";
import type { editor } from "monaco-editor";
import { Awareness } from "y-protocols/awareness";
import {
  Code2,
  Play,
  Plus,
  X,
  Folder,
  FileCode2,
  Terminal,
  ChevronDown,
  Sun,
  Moon,
  Copy,
  Share2,
} from "lucide-react";

type EditorFile = {
  id: string;
  name: string;
  language: string;
  content: string;
};

const initialFiles: EditorFile[] = [
  {
    id: "1",
    name: "main.js",
    language: "javascript",
    content: `// Welcome to CodeSetu

function add(a, b) {
    return a + b;
}

console.log(add(10, 20));`,
  },
  {
    id: "2",
    name: "solution.py",
    language: "python",
    content: `# Python program

def greet(name):
    return f"Hello, {name}!"

print(greet("Developer"))`,
  },
  {
    id: "3",
    name: "Main.java",
    language: "java",
    content: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello CodeSetu!");
    }
}`,
  },
];

export default function CodeEditor() {
  const [files, setFiles] = useState(initialFiles);

  const [activeFileId, setActiveFileId] = useState("1");
  const [projectId, setProjectId] = useState<string | null>(null);

  const [projectName, setProjectName] = useState("My Project");

  const [theme, setTheme] = useState<"vs-dark" | "light">("vs-dark");

  const [panel, setPanel] = useState<"input" | "output">("output");

  const [stdin, setStdin] = useState("");
  const [output, setOutput] = useState("Ready to execute.");

  const username = "Developer";

  const { socket, collaborators, connected, projectJoined } = useCollaboration(
    projectId,
    username,
  );

  const activeFile = files.find((file) => file.id === activeFileId);
  const [monacoEditor, setMonacoEditor] =
    useState<editor.IStandaloneCodeEditor | null>(null);

  const updateCode = (value: string | undefined) => {
    setFiles((previousFiles) =>
      previousFiles.map((file) =>
        file.id === activeFileId ? { ...file, content: value ?? "" } : file,
      ),
    );
  };

  const createFile = () => {
    const name = prompt("Enter file name:");

    if (!name?.trim()) return;

    const extension = name.split(".").pop()?.toLowerCase();

    const languageMap: Record<string, string> = {
      js: "javascript",
      ts: "typescript",
      py: "python",
      java: "java",
      cpp: "cpp",
      c: "c",
      html: "html",
      css: "css",
      json: "json",
    };

    const newFile: EditorFile = {
      id: crypto.randomUUID(),
      name,
      language: languageMap[extension ?? ""] ?? "plaintext",
      content: "",
    };

    setFiles((previous) => [...previous, newFile]);
    setActiveFileId(newFile.id);
  };

  const copyProjectId = async () => {
    if (!projectId) return;

    await navigator.clipboard.writeText(projectId);
    alert("Project ID copied!");
  };

  const shareProject = async () => {
    if (!projectId) {
      alert("Please save your project first.");
      return;
    }

    const shareUrl = `${window.location.origin}/?projectId=${projectId}`;

    await navigator.clipboard.writeText(shareUrl);
    alert("Project link copied! Share it with your friend.");
  };

  const closeFile = (id: string) => {
    if (files.length === 1) return;

    const remainingFiles = files.filter((file) => file.id !== id);

    setFiles(remainingFiles);

    if (activeFileId === id) {
      setActiveFileId(remainingFiles[0].id);
    }
  };

  const handleRun = async () => {
    if (!activeFile) return;

    setPanel("output");
    setOutput("Running code...");

    try {
      const response = await fetch("http://localhost:5000/api/code/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: activeFile.content,
          language: activeFile.language,
          stdin,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setOutput(result.message ?? "Execution failed");
        return;
      }

      const resultText = [
        result.stdout,
        result.compileOutput,
        result.stderr,
        `Status: ${result.status}`,
        result.executionTime ? `Execution time: ${result.executionTime}s` : "",
      ]
        .filter(Boolean)
        .join("\n");

      setOutput(resultText || "Program executed successfully.");
    } catch {
      setOutput(
        "Backend connection failed. Check whether the server is running.",
      );
    }
  };

  const handleSaveProject = async () => {
    try {
      const payload = {
        name: projectName,
        files: files.map((file) => ({
          _id: /^[a-f\d]{24}$/i.test(file.id) ? file.id : undefined,
          name: file.name,
          language: file.language,
          content: file.content,
        })),
      };

      const url = projectId
        ? `http://localhost:5000/api/projects/${projectId}`
        : "http://localhost:5000/api/projects";

      const response = await fetch(url, {
        method: projectId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      setProjectId(result._id);

      if (Array.isArray(result.files)) {
        const savedFiles = files.map((file, index) => ({
          ...file,
          id: result.files[index]?._id ?? file.id,
        }));
        const activeFileIndex = files.findIndex(
          (file) => file.id === activeFileId,
        );

        setFiles(savedFiles);
        setActiveFileId(
          savedFiles[activeFileIndex]?.id ?? savedFiles[0]?.id ?? "",
        );
      }

      alert("Project saved successfully!");
    } catch (error) {
      console.error(error);

      alert("Could not save project.");
    }
  };

  const handleLoadProject = async () => {
    const id = prompt("Enter your saved project ID:");

    if (!id) return;

    try {
      const response = await fetch(`http://localhost:5000/api/projects/${id}`);

      const project = await response.json();

      if (!response.ok) {
        throw new Error(project.message);
      }

      const loadedFiles = project.files.map(
        (file: {
          _id: string;
          name: string;
          language: string;
          content: string;
        }) => ({
          id: file._id,
          name: file.name,
          language: file.language,
          content: file.content,
        }),
      );

      setFiles(loadedFiles);
      setActiveFileId(loadedFiles[0]?.id ?? "");
      setProjectId(project._id);
      setProjectName(project.name);

      alert("Project loaded successfully!");
    } catch (error) {
      console.error(error);

      alert("Could not load project.");
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedProjectId = params.get("projectId");

    if (!sharedProjectId) return;

    async function loadSharedProject() {
      try {
        const response = await fetch(
          `http://localhost:5000/api/projects/${sharedProjectId}`,
        );

        const project = await response.json();

        if (!response.ok) {
          alert(project.message || "Project could not be loaded.");
          return;
        }

        const loadedFiles = project.files.map(
          (file: {
            _id: string;
            name: string;
            language: string;
            content: string;
          }) => ({
            id: file._id,
            name: file.name,
            language: file.language,
            content: file.content,
          }),
        );

        setFiles(loadedFiles);
        setActiveFileId(loadedFiles[0]?.id ?? "");
        setProjectId(project._id);
        setProjectName(project.name);
      } catch (error) {
        console.error("Failed to load shared project:", error);
        alert("Unable to connect to CodeSetu server.");
      }
    }

    loadSharedProject();
  }, []);

  useEffect(() => {
    if (!projectId || !socket || !projectJoined || !activeFile || !monacoEditor) {
      return;
    }

    const doc = new Y.Doc();
    const sharedText = doc.getText(activeFile.id);
    const model = monacoEditor.getModel();
    const awareness = new Awareness(doc);

    if (!model) {
      doc.destroy();
      return;
    }

    let binding: MonacoBinding | null = null;
    let isSynced = false;

    const handleSync = (data: { fileId: string; update: Uint8Array }) => {
      if (data.fileId !== activeFile.id) return;

      // Apply server state without echoing it back
      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");

      // Initialize an empty shared document from saved file content
      // if (sharedText.length === 0 && activeFile.content) {
      //   sharedText.insert(0, activeFile.content);
      // }

      binding = new MonacoBinding(
        sharedText,
        model,
        new Set([monacoEditor]),
        awareness,
      );

      isSynced = true;
    };

    const handleRemoteUpdate = (data: {
      fileId: string;
      update: Uint8Array;
    }) => {
      if (data.fileId !== activeFile.id) return;

      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");
    };

    const handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (!isSynced || origin === "remote") return;

      socket.emit("yjs-update", {
        projectId,
        fileId: activeFile.id,
        update,
      });
    };

    socket.on("yjs-sync", handleSync);
    socket.on("yjs-update", handleRemoteUpdate);

    doc.on("update", handleLocalUpdate);

    socket.emit("yjs-sync-request", {
      projectId,
      fileId: activeFile.id,
    });

    return () => {
      socket.off("yjs-sync", handleSync);
      socket.off("yjs-update", handleRemoteUpdate);

      doc.off("update", handleLocalUpdate);

      binding?.destroy();
      doc.destroy();
      awareness.destroy();
    };
  }, [projectId, socket, projectJoined, activeFile?.id, monacoEditor]);

  return (
    <div className="flex h-screen flex-col bg-[#0f1117] text-white">
      {/* Top toolbar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-gray-800 px-4">
        {projectId && (
          <div className="flex items-center gap-2 rounded-md border border-gray-700 px-2 py-1">
            <span className="text-xs text-gray-400">Project ID:</span>

            <span
              className="max-w-32 truncate font-mono text-xs text-gray-300"
              title={projectId}
            >
              {projectId}
            </span>

            <button
              onClick={copyProjectId}
              className="rounded p-1 hover:bg-gray-700"
              title="Copy project ID"
            >
              <Copy size={14} />
            </button>

            <button
              onClick={shareProject}
              className="rounded p-1 text-blue-400 hover:bg-gray-700"
              title="Copy share link"
            >
              <Share2 size={14} />
            </button>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Code2 className="h-6 w-6 text-blue-500" />

          <span className="font-semibold">CodeSetu</span>

          <span className="text-xs text-gray-500">Collaborative IDE</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setTheme(theme === "vs-dark" ? "light" : "vs-dark")}
            className="rounded-md p-2 hover:bg-gray-800"
            title="Toggle theme"
          >
            {theme === "vs-dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            onClick={handleRun}
            className="flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-medium hover:bg-green-700"
          >
            <Play size={15} />
            Run
          </button>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? "bg-green-500" : "bg-gray-500"
                }`}
              />

              {connected ? "Live" : "Offline"}
            </div>

            <div className="flex items-center">
              {collaborators.map((user) => (
                <div
                  key={user.userId}
                  title={user.username}
                  className="ml-1 flex h-7 w-7 items-center justify-center rounded-full bg-purple-600 text-xs font-semibold"
                >
                  {user.username.charAt(0).toUpperCase()}
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={handleSaveProject}
            className="rounded-md bg-blue-600 px-3 py-2 text-sm hover:bg-blue-700"
          >
            Save
          </button>

          <button
            onClick={handleLoadProject}
            className="rounded-md border border-gray-700 px-3 py-2 text-sm hover:bg-gray-800"
          >
            Load
          </button>
        </div>
      </header>

      {/* Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* File Explorer */}
        <aside className="hidden w-56 shrink-0 border-r border-gray-800 bg-[#111318] md:block">
          <div className="flex h-10 items-center justify-between px-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
              Explorer
            </span>

            <button
              onClick={createFile}
              className="rounded p-1 hover:bg-gray-800"
              title="New file"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 text-sm text-gray-300">
            <ChevronDown size={14} />
            <Folder size={15} />
            codesetu
          </div>

          {files.map((file) => (
            <button
              key={file.id}
              onClick={() => setActiveFileId(file.id)}
              className={`flex w-full items-center gap-2 px-6 py-2 text-left text-sm ${
                activeFileId === file.id
                  ? "bg-blue-500/15 text-blue-400"
                  : "text-gray-400 hover:bg-gray-800"
              }`}
            >
              <FileCode2 size={15} />
              {file.name}
            </button>
          ))}
        </aside>

        {/* Editor and bottom panel */}
        <main className="flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden">
          {/* Tabs */}
          <div className="flex h-10 shrink-0 overflow-x-auto border-b border-gray-800 bg-[#111318]">
            {files.map((file) => (
              <div
                key={file.id}
                className={`flex shrink-0 items-center gap-3 border-r border-gray-800 px-3 text-sm ${
                  activeFileId === file.id
                    ? "border-t-2 border-t-blue-500 bg-[#0f1117] text-white"
                    : "text-gray-400"
                }`}
              >
                <button onClick={() => setActiveFileId(file.id)}>
                  {file.name}
                </button>

                <button
                  onClick={() => closeFile(file.id)}
                  className="rounded hover:bg-gray-700"
                  title="Close file"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>

          {/* Monaco Editor */}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            {activeFile && (
              <Editor
                height="100%"
                language={activeFile.language}
                theme={theme}
                value={activeFile.content}
                onChange={updateCode}
                onMount={(editorInstance) => {
                  setMonacoEditor(editorInstance);
                }}
                options={{
                  fontSize: 15,
                  minimap: { enabled: true },
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                  wordWrap: "on",
                  lineNumbers: "on",
                  tabSize: 4,
                  padding: { top: 16 },
                  quickSuggestions: true,
                }}
              />
            )}
          </div>
          
          {/* Bottom panel */}
          <section className="h-48 shrink-0 border-t border-gray-800 bg-[#111318]">
            <div className="flex h-10 items-center gap-4 border-b border-gray-800 px-4">
              <button
                onClick={() => setPanel("input")}
                className={`flex items-center gap-2 text-sm ${
                  panel === "input" ? "text-white" : "text-gray-500"
                }`}
              >
                <Terminal size={15} />
                Input
              </button>

              <button
                onClick={() => setPanel("output")}
                className={`text-sm ${
                  panel === "output" ? "text-white" : "text-gray-500"
                }`}
              >
                Output
              </button>
            </div>

            <div className="h-[calc(100%-40px)] overflow-auto p-3">
              {panel === "input" ? (
                <textarea
                  value={stdin}
                  onChange={(event) => setStdin(event.target.value)}
                  placeholder="Enter program input here..."
                  className="h-full w-full resize-none bg-transparent font-mono text-sm text-gray-300 outline-none"
                />
              ) : (
                <pre className="whitespace-pre-wrap font-mono text-sm text-green-400">
                  {output}
                </pre>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* Status bar */}
      <footer className="flex h-6 shrink-0 items-center justify-between bg-blue-600 px-3 text-xs text-white">
        <span>CodeSetu</span>
        <span>{activeFile?.language ?? "Plain Text"}</span>
      </footer>
    </div>
  );
}
