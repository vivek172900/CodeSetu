"use client";

import { useState, useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";
import { useCollaboration } from "@/app/hooks/useCollaboration";
import * as Y from "yjs";
import { MonacoBinding } from "y-monaco";
import { SelectionDirection } from "monaco-editor";
import * as monaco from "monaco-editor";
import type { editor } from "monaco-editor";
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import {
  Code2,
  Play,
  Plus,
  X,
  Folder,
  FolderPlus,
  FileCode2,
  Terminal,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
  Copy,
  Share2,
  Pencil,
  Trash2,
  LogOut,
} from "lucide-react";
import {
  createProjectItem,
  deleteProjectItem,
  renameProjectItem,
  type ProjectItem,
} from "@/app/lib/fileApi";
import {
  executeCode,
  type RunLanguage,
  type RunResult,
} from "@/app/lib/runCode";
import { templates, type Template } from "@/app/lib/codeTemplates";
import {
  detectLanguage,
  detectRunLanguage,
} from "@/app/lib/languageUtils";
import { API_BASE_URL, getCurrentSession, logout } from "@/app/lib/auth";
import { useToast } from "@/app/components/NavigationFeedback";

type ItemType = "file" | "folder";

type EditorFile = {
  id: string;
  name: string;
  language: string;
  content: string;
  type: ItemType;
  parentId: string | null;
};

function getInitials(username: string) {
  return (
    username
      .trim()
      .split(/\s+/)
      .map((part) => part[0] ?? "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

function getUserColor(username: string) {
  const colors = [
    "#E06C75",
    "#61AFEF",
    "#98C379",
    "#C678DD",
    "#E5C07B",
    "#56B6C2",
    "#D19A66",
  ];

  let hash = 0;

  for (let i = 0; i < username.length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash);
  }

  return colors[Math.abs(hash) % colors.length];
}

function getCursorLightColor(color: string) {
  return `${color}33`;
}

function isRunLanguage(language: string): language is RunLanguage {
  return ["c", "cpp", "java", "javascript", "python"].includes(language);
}

function toEditorFile(item: ProjectItem): EditorFile {
  return {
    id: item._id,
    name: item.name,
    language: item.type === "folder" ? "plaintext" : detectLanguage(item.name),
    content: item.content ?? "",
    type: item.type ?? "file",
    parentId: item.parentId ?? null,
  };
}

const initialFiles: EditorFile[] = [
  {
    id: "1",
    name: "main.js",
    language: "javascript",
    content: `// Welcome to codeSetu

function add(a, b) {
    return a + b;
}

console.log(add(10, 20));`,
    type: "file",
    parentId: null,
  },
  {
    id: "2",
    name: "solution.py",
    language: "python",
    content: `# Python program

def greet(name):
    return f"Hello, {name}!"

print(greet("Developer"))`,
    type: "file",
    parentId: null,
  },
  {
    id: "3",
    name: "Main.java",
    language: "java",
    content: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello codeSetu!");
    }
}`,
    type: "file",
    parentId: null,
  },
];

export default function CodeEditor() {
  const showToast = useToast();
  const [files, setFiles] = useState(initialFiles);
  const filesRef = useRef(files);
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(
    new Set(),
  );
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [templateParentId, setTemplateParentId] = useState<string | null>(null);
  const [isCreatingTemplate, setIsCreatingTemplate] = useState(false);
  const [createType, setCreateType] = useState<ItemType>("file");
  const [newItemName, setNewItemName] = useState("");
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
  const [renamingItemId, setRenamingItemId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const [activeFileId, setActiveFileId] = useState("1");
  const [projectId, setProjectId] = useState<string | null>(null);

  const [projectName, setProjectName] = useState("My Project");

  const [theme, setTheme] = useState<"vs-dark" | "light">("vs-dark");

  const [panel, setPanel] = useState<"input" | "output">("output");

  const [stdin, setStdin] = useState("");
  const [runLanguageSelection, setRunLanguageSelection] =
    useState<RunLanguage>("javascript");
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [runError, setRunError] = useState("");
  const [isRunning, setIsRunning] = useState(false);

  const [username, setUsername] = useState("Developer");
  const [userId, setUserId] = useState<string | null>(null);

  const {
    socket,
    collaborators,
    connected,
    projectJoined,
    fileSaveStatus,
  } = useCollaboration(projectId, username);

  const activeFile = files.find(
    (file) => file.id === activeFileId && file.type === "file",
  );
  const activeFileName = activeFile?.name;
  const activeRunLanguage = activeFile
    ? detectRunLanguage(activeFile.name)
    : null;
  const runLanguage = activeRunLanguage ?? runLanguageSelection;
  const unsupportedRunLanguage = Boolean(activeFile) && !activeRunLanguage;
  const activeFileIdRef = useRef(activeFileId);
  const [monacoEditor, setMonacoEditor] =
    useState<editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    filesRef.current = files;
    activeFileIdRef.current = activeFileId;
  }, [files, activeFileId]);

  useEffect(() => {
    if (!userId || !projectId) return;

    window.localStorage.setItem(
      `codeSetu:last-project:${userId}`,
      projectId,
    );
  }, [projectId, userId]);

  useEffect(() => {
    let isMounted = true;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;

    getCurrentSession()
      .then(({ user, expiresAt }) => {
        if (!isMounted) return;
        setUsername(user.username);
        setUserId(user.id);
        expiryTimer = setTimeout(() => {
          window.location.replace("/login");
        }, Math.max(0, Date.parse(expiresAt) - Date.now()));
      })
      .catch((error: unknown) => {
        console.error("Could not load the signed-in user:", error);
        if (isMounted) window.location.replace("/login");
      });

    return () => {
      isMounted = false;
      if (expiryTimer) clearTimeout(expiryTimer);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;

    const sharedProjectId = new URLSearchParams(window.location.search).get(
      "projectId",
    );
    const storedProjectId = window.localStorage.getItem(
      `codeSetu:last-project:${userId}`,
    );
    const projectToRestore = sharedProjectId || storedProjectId;

    if (!projectToRestore) return;
    const projectIdToRestore = projectToRestore;

    let isMounted = true;

    async function restoreProject() {
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/projects/${encodeURIComponent(projectIdToRestore)}`,
          { credentials: "include" },
        );
        const project: {
          _id: string;
          name: string;
          files: Array<{
            _id: string;
            name: string;
            language: string;
            content: string;
            type?: ItemType;
            parentId?: string | null;
          }>;
          message?: string;
        } = await response.json();

        if (!response.ok) {
          throw new Error(project.message ?? "Could not restore project");
        }

        if (!isMounted) return;

        const loadedFiles = project.files.map((file) =>
          toEditorFile({
            ...file,
            type: file.type ?? "file",
            parentId: file.parentId ?? null,
          }),
        );

        setFiles(loadedFiles);
        setActiveFileId(loadedFiles[0]?.id ?? "");
        setProjectId(project._id);
        setProjectName(project.name);
        window.localStorage.setItem(
          `codeSetu:last-project:${userId}`,
          project._id,
        );

        if (sharedProjectId) {
          window.history.replaceState({}, "", window.location.pathname);
        }
      } catch (error) {
        console.error("Could not restore the current project:", error);
        if (sharedProjectId && isMounted) {
          showToast(
            error instanceof Error
              ? error.message
              : "Could not load the shared project.",
            "error",
          );
        } else if (storedProjectId && isMounted) {
          window.localStorage.removeItem(`codeSetu:last-project:${userId}`);
          showToast(
            "Your last project could not be restored. Please load it again.",
            "error",
          );
        }
      }
    }

    void restoreProject();

    return () => {
      isMounted = false;
    };
  }, [userId, showToast]);

  useEffect(() => {
    if (!activeFileName || !monacoEditor) return;

    const model = monacoEditor.getModel();
    if (!model) return;

    const detectedLanguage = detectLanguage(activeFileName);
    monaco.editor.setModelLanguage(model, detectedLanguage);
  }, [activeFileName, monacoEditor]);

  const updateCode = (value: string | undefined) => {
    setFiles((previousFiles) =>
      previousFiles.map((file) =>
        file.id === activeFileId ? { ...file, content: value ?? "" } : file,
      ),
    );
  };

  const openCreateDialog = (type: ItemType, parentId: string | null = null) => {
    setCreateType(type);
    setSelectedParentId(parentId);
    setNewItemName("");
    setShowCreateDialog(true);
  };

  const openTemplatePicker = (parentId: string | null = null) => {
    setTemplateParentId(parentId);
    setShowTemplatePicker(true);
  };

  const handleCreateFromTemplate = async (template: Template) => {
    if (!projectId || isCreatingTemplate) return;

    try {
      setIsCreatingTemplate(true);
      const created = await createProjectItem(
        projectId,
        template.fileName,
        "file",
        templateParentId,
        template.code,
      );
      const editorFile = toEditorFile(created);

      setFiles((previous) => [...previous, editorFile]);
      setActiveFileId(editorFile.id);
      setRunLanguageSelection(template.language);
      if (templateParentId) {
        setCollapsedFolderIds((previous) => {
          const next = new Set(previous);
          next.delete(templateParentId);
          return next;
        });
      }
      socket?.emit("file-created", { projectId, item: created });
      setShowTemplatePicker(false);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not create template",
        "error",
      );
    } finally {
      setIsCreatingTemplate(false);
    }
  };

  const handleCreateItem = async () => {
    if (!projectId || !newItemName.trim()) return;

    try {
      const created = await createProjectItem(
        projectId,
        newItemName.trim(),
        createType,
        selectedParentId,
      );
      const editorFile = toEditorFile(created);

      setFiles((previous) => [...previous, editorFile]);
      if (createType === "file") {
        setActiveFileId(editorFile.id);
      }
      if (selectedParentId) {
        setCollapsedFolderIds((previous) => {
          const next = new Set(previous);
          next.delete(selectedParentId);
          return next;
        });
      }
      socket?.emit("file-created", { projectId, item: created });
      setShowCreateDialog(false);
      setNewItemName("");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not create item",
        "error",
      );
    }
  };

  const handleRenameItem = async (item: EditorFile) => {
    if (!projectId || !renameValue.trim()) return;

    try {
      const renamed = await renameProjectItem(
        projectId,
        item.id,
        renameValue.trim(),
      );
      const updatedFile = toEditorFile(renamed);
      setFiles((previous) =>
        previous.map((file) => (file.id === item.id ? updatedFile : file)),
      );
      socket?.emit("file-renamed", { projectId, item: renamed });
      setRenamingItemId(null);
      setRenameValue("");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not rename item",
        "error",
      );
    }
  };

  const handleDeleteItem = async (item: EditorFile) => {
    if (!projectId) return;
    if (!window.confirm(`Delete "${item.name}" and its contents?`)) return;

    try {
      const deletedIds = await deleteProjectItem(projectId, item.id);
      setFiles((previous) =>
        previous.filter((file) => !deletedIds.includes(file.id)),
      );
      if (deletedIds.includes(activeFileId)) {
        setActiveFileId(
          files.find(
            (file) =>
              file.type === "file" && !deletedIds.includes(file.id),
          )?.id ?? "",
        );
      }
      setCollapsedFolderIds((previous) => {
        const next = new Set(previous);
        deletedIds.forEach((id) => next.delete(id));
        return next;
      });
      socket?.emit("file-deleted", { projectId, deletedIds });
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not delete item",
        "error",
      );
    }
  };

  const copyProjectId = async () => {
    if (!projectId) return;

    try {
      await navigator.clipboard.writeText(projectId);
      showToast("Project ID copied to clipboard.");
    } catch (error) {
      console.error("Could not copy project ID:", error);
      showToast("Could not copy the project ID. Check clipboard permissions.", "error");
    }
  };

  const shareProject = async () => {
    if (!projectId) {
      showToast("Save your project before sharing it.", "info");
      return;
    }

    const shareUrl = `${window.location.origin}/editor?projectId=${projectId}`;

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Project link copied. Share it with your collaborator.");
    } catch (error) {
      console.error("Could not copy project link:", error);
      showToast("Could not copy the project link. Check clipboard permissions.", "error");
    }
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
    if (!activeFile || !monacoEditor || isRunning) return;

    setPanel("output");
    setIsRunning(true);
    setRunError("");
    setRunResult(null);

    try {
      const result = await executeCode(
        monacoEditor.getValue(),
        runLanguage,
        stdin,
      );
      setRunResult(result);
    } catch (error) {
      setRunError(
        error instanceof Error
          ? error.message
          : "Execution failed. Check whether the backend is running.",
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      window.location.replace("/login");
    } catch (error) {
      console.error("Could not sign out:", error);
      showToast("Could not sign out. Please try again.", "error");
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
          type: file.type,
          parentId: file.parentId,
        })),
      };

      const url = projectId
        ? `${API_BASE_URL}/api/projects/${projectId}`
        : `${API_BASE_URL}/api/projects`;

      const response = await fetch(url, {
        method: projectId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message);
      }

      setProjectId(result._id);

      if (Array.isArray(result.files)) {
        const savedFiles = files.map((file, index) => {
          const saved = result.files[index];
          return {
            ...file,
            id: saved?._id ?? file.id,
            type: saved?.type ?? file.type,
            parentId: saved?.parentId ?? file.parentId,
          };
        });
        const activeFileIndex = files.findIndex(
          (file) => file.id === activeFileId,
        );

        setFiles(savedFiles);
        setActiveFileId(
          savedFiles[activeFileIndex]?.id ?? savedFiles[0]?.id ?? "",
        );
      }

      showToast("Project saved successfully.");
    } catch (error) {
      console.error(error);

      showToast(
        error instanceof Error ? error.message : "Could not save project.",
        "error",
      );
    }
  };

  const handleLoadProject = async () => {
    const id = prompt("Enter your saved project ID:");

    if (!id) return;

    try {
      const response = await fetch(`${API_BASE_URL}/api/projects/${id}`, {
        credentials: "include",
      });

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
          type?: ItemType;
          parentId?: string | null;
        }) => ({
          ...toEditorFile({
            ...file,
            type: file.type ?? "file",
            parentId: file.parentId ?? null,
          }),
        }),
      );

      setFiles(loadedFiles);
      setActiveFileId(loadedFiles[0]?.id ?? "");
      setProjectId(project._id);
      setProjectName(project.name);

      showToast("Project loaded successfully.");
    } catch (error) {
      console.error(error);

      showToast(
        error instanceof Error ? error.message : "Could not load project.",
        "error",
      );
    }
  };

  useEffect(() => {
    if (!socket || !projectId || !projectJoined) return;

    const handleRemoteCreate = (item: ProjectItem) => {
      const newFile = toEditorFile(item);
      setFiles((previous) =>
        previous.some((file) => file.id === newFile.id)
          ? previous
          : [...previous, newFile],
      );
    };

    const handleRemoteRename = (item: ProjectItem) => {
      const renamedFile = toEditorFile(item);
      setFiles((previous) =>
        previous.map((file) =>
          file.id === renamedFile.id ? renamedFile : file,
        ),
      );
    };

    const handleRemoteDelete = (deletedIds: string[]) => {
      const remainingFiles = filesRef.current.filter(
        (file) => !deletedIds.includes(file.id),
      );
      setFiles(remainingFiles);
      if (deletedIds.includes(activeFileIdRef.current)) {
        setActiveFileId(
          remainingFiles.find(
            (file) =>
              file.type === "file" && !deletedIds.includes(file.id),
          )?.id ?? "",
        );
      }
      setCollapsedFolderIds((previous) => {
        const next = new Set(previous);
        deletedIds.forEach((id) => next.delete(id));
        return next;
      });
    };

    socket.on("file-created", handleRemoteCreate);
    socket.on("file-renamed", handleRemoteRename);
    socket.on("file-deleted", handleRemoteDelete);

    return () => {
      socket.off("file-created", handleRemoteCreate);
      socket.off("file-renamed", handleRemoteRename);
      socket.off("file-deleted", handleRemoteDelete);
    };
  }, [socket, projectId, projectJoined]);

  useEffect(() => {
    if (
      !projectId ||
      !socket ||
      !projectJoined ||
      !activeFileId ||
      !monacoEditor
    ) {
      return;
    }

    const doc = new Y.Doc();
    const sharedText = doc.getText(activeFileId);
    const model = monacoEditor.getModel();

    if (!model) {
      doc.destroy();
      return;
    }

    const awareness = new Awareness(doc);
    const cursorColor = getUserColor(username);
    awareness.setLocalStateField("user", {
      name: username,
      color: cursorColor,
      colorLight: getCursorLightColor(cursorColor),
    });

    let binding: MonacoBinding | null = null;
    let isSynced = false;

    const handleSync = (data: { fileId: string; update: Uint8Array }) => {
      if (data.fileId !== activeFileId) return;

      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");

      binding = new MonacoBinding(
        sharedText,
        model,
        new Set([monacoEditor]),
        awareness,
      );

      isSynced = true;

      const selection = monacoEditor.getSelection();
      if (selection) {
        let anchor = model.getOffsetAt(selection.getStartPosition());
        let head = model.getOffsetAt(selection.getEndPosition());

        if (selection.getDirection() === SelectionDirection.RTL) {
          [anchor, head] = [head, anchor];
        }

        awareness.setLocalStateField("selection", {
          anchor: Y.createRelativePositionFromTypeIndex(sharedText, anchor),
          head: Y.createRelativePositionFromTypeIndex(sharedText, head),
        });
      }

      socket.emit("awareness-request", {
        projectId,
        fileId: activeFileId,
      });
    };

    const handleRemoteUpdate = (data: {
      fileId: string;
      update: Uint8Array;
    }) => {
      if (data.fileId !== activeFileId) return;

      Y.applyUpdate(doc, new Uint8Array(data.update), "remote");
    };

    const handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
      if (!isSynced || origin === "remote") return;

      socket.emit("yjs-update", {
        projectId,
        fileId: activeFileId,
        update,
      });
    };

    const handleAwarenessUpdate = (
      changes: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      if (origin === "remote") return;

      const clients = [
        ...changes.added,
        ...changes.updated,
        ...changes.removed,
      ];

      if (clients.length === 0) return;

      socket.emit("cursor-awareness", {
        projectId,
        fileId: activeFileId,
        update: Array.from(encodeAwarenessUpdate(awareness, clients)),
      });

      renderRemoteCursorStyles();
    };

    const renderRemoteCursorStyles = () => {
      const rules: string[] = [];

      awareness.getStates().forEach((state, clientId) => {
        if (clientId === doc.clientID || !state.user) return;

        const color =
          typeof state.user.color === "string" &&
          /^#[\da-f]{6}$/i.test(state.user.color)
            ? state.user.color
            : "#61afef";
        const colorLight =
          typeof state.user.colorLight === "string" &&
          /^#[\da-f]{8}$/i.test(state.user.colorLight)
            ? state.user.colorLight
            : `${color}33`;
        const name =
          typeof state.user.name === "string"
            ? state.user.name.slice(0, 40)
            : "Collaborator";

        rules.push(
          `.monaco-editor .yRemoteSelection-${clientId} { background-color: ${colorLight}; }`,
          `.monaco-editor .yRemoteSelectionHead-${clientId} { position: relative; border-left: 2px solid ${color}; }`,
          `.monaco-editor .yRemoteSelectionHead-${clientId}::after { content: ${JSON.stringify(name)}; position: absolute; left: -2px; bottom: 100%; z-index: 20; padding: 2px 5px; border-radius: 3px; background: ${color}; color: #fff; font: 11px sans-serif; white-space: nowrap; pointer-events: none; }`,
        );
      });

      awarenessStyles.textContent = rules.join("\n");
    };

    const handleRemoteAwarenessUpdate = (data: {
      fileId: string;
      update: number[];
    }) => {
      if (data.fileId !== activeFileId) return;

      applyAwarenessUpdate(awareness, new Uint8Array(data.update), "remote");
    };

    const handleAwarenessRequest = (data: { fileId: string }) => {
      if (data.fileId !== activeFileId) return;

      socket.emit("cursor-awareness", {
        projectId,
        fileId: activeFileId,
        update: Array.from(encodeAwarenessUpdate(awareness, [doc.clientID])),
      });
    };

    socket.on("yjs-sync", handleSync);
    socket.on("yjs-update", handleRemoteUpdate);
    socket.on("cursor-awareness", handleRemoteAwarenessUpdate);
    socket.on("awareness-request", handleAwarenessRequest);

    doc.on("update", handleLocalUpdate);
    awareness.on("update", handleAwarenessUpdate);

    const awarenessStyles = document.createElement("style");
    document.head.appendChild(awarenessStyles);
    awareness.on("change", renderRemoteCursorStyles);

    socket.emit("yjs-sync-request", {
      projectId,
      fileId: activeFileId,
    });
    return () => {
      removeAwarenessStates(awareness, [doc.clientID], "file-switch");
      socket.off("yjs-sync", handleSync);
      socket.off("yjs-update", handleRemoteUpdate);
      socket.off("cursor-awareness", handleRemoteAwarenessUpdate);
      socket.off("awareness-request", handleAwarenessRequest);

      doc.off("update", handleLocalUpdate);
      awareness.off("change", renderRemoteCursorStyles);

      awareness.off("update", handleAwarenessUpdate);
      binding?.destroy();
      doc.destroy();
      awareness.destroy();
      awarenessStyles.remove();
    };
  }, [projectId, socket, projectJoined, activeFileId, monacoEditor, username]);

  const visibleFiles = files.filter((file) => {
    let parentId = file.parentId;
    while (parentId) {
      if (collapsedFolderIds.has(parentId)) return false;
      parentId = files.find((parent) => parent.id === parentId)?.parentId ?? null;
    }
    return true;
  });

  const getFileDepth = (file: EditorFile) => {
    let depth = 0;
    let parentId = file.parentId;
    while (parentId) {
      depth += 1;
      parentId = files.find((parent) => parent.id === parentId)?.parentId ?? null;
    }
    return depth;
  };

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

          <span className="font-semibold">codeSetu</span>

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
            disabled={isRunning || !activeFile}
            className="flex items-center gap-2 rounded-md bg-green-600 px-4 py-2 text-sm font-medium hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={15} />
            {isRunning ? "Running..." : "Run"}
          </button>
          <select
            aria-label="Execution language"
            value={runLanguage}
            disabled={Boolean(activeRunLanguage)}
            onChange={(event) => {
              if (isRunLanguage(event.target.value)) {
                setRunLanguageSelection(event.target.value);
              }
            }}
            className="rounded-md border border-gray-700 bg-[#252526] px-2 py-2 text-sm text-white"
          >
            <option value="java">Java</option>
            <option value="cpp">C++</option>
            <option value="c">C</option>
            <option value="python">Python</option>
            <option value="javascript">JavaScript</option>
          </select>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? "bg-green-500" : "bg-red-500"
                }`}
              />

              <span className="text-gray-400">
                {connected ? "Connected" : "Reconnecting"}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div
                className="flex items-center -space-x-2"
                aria-label="Online collaborators"
              >
                {collaborators.slice(0, 5).map((collaborator) => (
                  <div
                    key={collaborator.userId}
                    title={collaborator.username}
                    aria-label={collaborator.username}
                    className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1e1e1e] text-xs font-semibold text-white"
                    style={{
                      backgroundColor: getUserColor(collaborator.username),
                    }}
                  >
                    {getInitials(collaborator.username)}
                  </div>
                ))}
              </div>

              <span className="text-xs text-gray-400">
                {collaborators.length} online
              </span>

              {fileSaveStatus?.fileId === activeFileId && (
                <span
                  className={`text-xs ${
                    fileSaveStatus.status === "failed"
                      ? "text-red-400"
                      : fileSaveStatus.status === "saved"
                        ? "text-green-400"
                        : "text-gray-400"
                  }`}
                  role="status"
                  aria-live="polite"
                >
                  {fileSaveStatus.status === "saving"
                    ? "Saving..."
                    : fileSaveStatus.status === "saved"
                      ? "Saved"
                      : "Save failed"}
                </span>
              )}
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
          <button
            onClick={() => void handleLogout()}
            className="flex items-center gap-2 rounded-md border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800"
            title="Sign out"
          >
            <LogOut size={15} />
            Sign out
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

            <div className="flex items-center gap-1">
              <button
                onClick={() => openTemplatePicker()}
                disabled={!projectId}
                className="rounded px-1.5 py-1 text-[10px] text-gray-300 hover:bg-gray-800 disabled:opacity-40"
                title="New file at project root"
              >
                + File
              </button>
              <button
                onClick={() => openCreateDialog("folder")}
                disabled={!projectId}
                className="rounded px-1.5 py-1 text-[10px] text-gray-300 hover:bg-gray-800 disabled:opacity-40"
                title="New folder at project root"
              >
                + Folder
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 text-sm text-gray-300">
            <ChevronDown size={14} />
            <Folder size={15} />
            {projectName}
          </div>

          {!projectId && (
            <p className="px-3 py-2 text-xs text-gray-500">
              Save the project before managing files.
            </p>
          )}

          {visibleFiles.map((file) => {
            const depth = getFileDepth(file);
            const isFolder = file.type === "folder";
            const isCollapsed = collapsedFolderIds.has(file.id);

            return (
              <div
                key={file.id}
                className={`group flex min-h-8 items-center pr-1 text-sm ${
                  activeFileId === file.id
                    ? "bg-blue-500/15 text-blue-400"
                    : "text-gray-400 hover:bg-gray-800"
                }`}
                style={{ paddingLeft: `${8 + depth * 14}px` }}
              >
                {renamingItemId === file.id ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-1 py-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleRenameItem(file);
                    }}
                  >
                    <input
                      autoFocus
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setRenamingItemId(null);
                      }}
                      className="min-w-0 flex-1 rounded bg-[#252526] px-1 py-1 text-xs text-white outline-none focus:ring-1 focus:ring-blue-500"
                      aria-label={`Rename ${file.name}`}
                    />
                    <button
                      type="submit"
                      className="text-xs text-blue-400 hover:text-blue-300"
                      title="Save name"
                    >
                      OK
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        if (isFolder) {
                          setCollapsedFolderIds((previous) => {
                            const next = new Set(previous);
                            if (next.has(file.id)) next.delete(file.id);
                            else next.add(file.id);
                            return next;
                          });
                        } else {
                          setActiveFileId(file.id);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left"
                      title={file.name}
                    >
                      {isFolder ? (
                        <>
                          {isCollapsed ? (
                            <ChevronRight size={13} className="shrink-0" />
                          ) : (
                            <ChevronDown size={13} className="shrink-0" />
                          )}
                          <Folder size={14} className="shrink-0" />
                        </>
                      ) : (
                        <FileCode2 size={14} className="shrink-0" />
                      )}
                      <span className="truncate">{file.name}</span>
                    </button>
                    {isFolder && (
                      <>
                        <button
                          onClick={() => openTemplatePicker(file.id)}
                          disabled={!projectId}
                          className="rounded p-1 opacity-0 hover:bg-gray-700 group-hover:opacity-100 disabled:opacity-30"
                          title={`New file in ${file.name}`}
                          aria-label={`New file in ${file.name}`}
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          onClick={() => openCreateDialog("folder", file.id)}
                          disabled={!projectId}
                          className="rounded p-1 opacity-0 hover:bg-gray-700 group-hover:opacity-100 disabled:opacity-30"
                          title={`New folder in ${file.name}`}
                          aria-label={`New folder in ${file.name}`}
                        >
                          <FolderPlus size={13} />
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => {
                        setRenamingItemId(file.id);
                        setRenameValue(file.name);
                      }}
                      className="rounded p-1 opacity-0 hover:bg-gray-700 group-hover:opacity-100"
                      title={`Rename ${file.name}`}
                      aria-label={`Rename ${file.name}`}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      onClick={() => void handleDeleteItem(file)}
                      className="rounded p-1 text-red-400 opacity-0 hover:bg-gray-700 group-hover:opacity-100"
                      title={`Delete ${file.name}`}
                      aria-label={`Delete ${file.name}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </aside>

        {/* Editor and bottom panel */}
        <main className="flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden">
          {/* Tabs */}
          <div className="flex h-10 shrink-0 overflow-x-auto border-b border-gray-800 bg-[#111318]">
            {files.filter((file) => file.type === "file").map((file) => (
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
                <div className="space-y-2 font-mono text-sm">
                  {isRunning && (
                    <p className="text-yellow-400">Executing code...</p>
                  )}
                  {runError && (
                    <pre className="whitespace-pre-wrap text-red-400">
                      {runError}
                    </pre>
                  )}
                  {runResult && (
                    <>
                      <p className="text-gray-400">
                        Status: {runResult.status}
                      </p>
                      {runResult.stdout && (
                        <pre className="whitespace-pre-wrap text-green-300">
                          {runResult.stdout}
                        </pre>
                      )}
                      {runResult.compileOutput && (
                        <pre className="whitespace-pre-wrap text-red-400">
                          {runResult.compileOutput}
                        </pre>
                      )}
                      {runResult.stderr && (
                        <pre className="whitespace-pre-wrap text-red-400">
                          {runResult.stderr}
                        </pre>
                      )}
                      {!runResult.stdout &&
                        !runResult.compileOutput &&
                        !runResult.stderr && (
                          <p className="text-gray-400">No output.</p>
                        )}
                      <p className="border-t border-gray-800 pt-2 text-xs text-gray-500">
                        Time: {runResult.executionTime ?? "N/A"} s
                        {" | "}
                        Memory: {runResult.memory ?? "N/A"} KB
                      </p>
                    </>
                  )}
                  {!isRunning && !runError && !runResult && (
                    <p className="text-gray-500">
                      Run your code to see output here.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </main>
      </div>

      {showCreateDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            className="w-full max-w-sm rounded-xl border border-gray-700 bg-[#1e1e1e] p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void handleCreateItem();
            }}
          >
            <h2 className="mb-4 text-lg font-semibold text-white">
              Create {createType}
            </h2>
            <input
              autoFocus
              value={newItemName}
              onChange={(event) => setNewItemName(event.target.value)}
              placeholder={createType === "file" ? "example.js" : "folder name"}
              className="w-full rounded-md border border-gray-700 bg-[#252526] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
              aria-label={`${createType} name`}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateDialog(false)}
                className="rounded-md px-3 py-2 text-sm text-gray-300 hover:bg-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newItemName.trim()}
                className="rounded-md bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-500 disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {showTemplatePicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-sm rounded-xl border border-gray-700 bg-[#1e1e1e] p-5"
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-picker-title"
          >
            <h2
              id="template-picker-title"
              className="mb-4 text-lg font-semibold text-white"
            >
              Choose a Starter Template
            </h2>
            <div className="space-y-2">
              {templates.map((template) => (
                <button
                  key={template.language}
                  onClick={() => void handleCreateFromTemplate(template)}
                  disabled={isCreatingTemplate}
                  className="flex w-full items-center justify-between rounded-md border border-gray-700 px-3 py-3 text-left text-sm text-gray-200 hover:border-blue-500 hover:bg-[#252526] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>{template.name}</span>
                  <span className="text-xs text-gray-500">
                    {template.fileName}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex justify-between">
              <button
                onClick={() => {
                  setShowTemplatePicker(false);
                  openCreateDialog("file", templateParentId);
                }}
                disabled={isCreatingTemplate}
                className="rounded-md px-3 py-2 text-sm text-blue-400 hover:bg-gray-700 disabled:opacity-50"
              >
                Custom file...
              </button>
              <button
                onClick={() => setShowTemplatePicker(false)}
                disabled={isCreatingTemplate}
                className="rounded-md px-3 py-2 text-sm text-gray-400 hover:bg-gray-700 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status bar */}
      <footer className="flex h-6 shrink-0 items-center justify-between bg-blue-600 px-3 text-xs text-white">
        <span>codeSetu</span>
        <div className="flex items-center gap-3">
          {unsupportedRunLanguage && (
            <span role="status">
              This file type is not supported by the current runner.
            </span>
          )}
          <span>{activeFile?.language ?? "Plain Text"}</span>
        </div>
      </footer>
    </div>
  );
}
