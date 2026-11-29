import { Server } from "socket.io";
import { Server as HttpServer } from "http";
import * as Y from "yjs";
import Project from "../models/Project";
import mongoose from "mongoose";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "./authToken.service";
import { registerInterviewSocket } from "../socket/interviewSocket";

const documents = new Map<string, Y.Doc>();
const initializing = new Map<string, Promise<Y.Doc>>();
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const saveQueues = new Map<string, Promise<void>>();
const saveVersions = new Map<string, number>();

function emitSaveStatus(
  io: Server,
  projectId: string,
  fileId: string,
  status: "saving" | "saved" | "failed",
) {
  io.to(`project:${projectId}`).emit("save-status", {
    projectId,
    fileId,
    status,
  });
}

function scheduleDocumentSave(
  io: Server,
  projectId: string,
  fileId: string,
  doc: Y.Doc,
) {
  const key = `${projectId}:${fileId}`;
  const version = (saveVersions.get(key) ?? 0) + 1;
  saveVersions.set(key, version);

  emitSaveStatus(io, projectId, fileId, "saving");

  const currentTimer = saveTimers.get(key);
  if (currentTimer) clearTimeout(currentTimer);

  const timer = setTimeout(() => {
    saveTimers.delete(key);

    const previousSave = saveQueues.get(key) ?? Promise.resolve();
    const save = previousSave
      .catch(() => undefined)
      .then(async () => {
        const content = doc.getText(fileId).toString();
        const result = await Project.updateOne(
          { _id: projectId, "files._id": fileId },
          { $set: { "files.$.content": content } },
          { runValidators: true },
        );

        if (result.matchedCount === 0) {
          throw new Error(
            `Project ${projectId} or file ${fileId} was not found`,
          );
        }

        if (saveVersions.get(key) === version) {
          emitSaveStatus(io, projectId, fileId, "saved");
        }
      })
      .catch((error: unknown) => {
        console.error(`Failed to auto-save project file ${fileId}:`, error);

        if (saveVersions.get(key) === version) {
          emitSaveStatus(io, projectId, fileId, "failed");
        }
      });

    saveQueues.set(key, save);
    void save.finally(() => {
      if (saveQueues.get(key) === save) {
        saveQueues.delete(key);
      }
    });
  }, 1200);

  saveTimers.set(key, timer);
}

async function getDocument(projectId: string, fileId: string): Promise<Y.Doc> {
  const key = `${projectId}:${fileId}`;

  const existing = documents.get(key);
  if (existing) return existing;

  const pending = initializing.get(key);
  if (pending) return pending;

  const task = (async () => {
    const doc = new Y.Doc();

    const project = await Project.findById(projectId).select("files");

    const file = project?.files.find((item) => item._id.toString() === fileId);

    if (file?.content) {
      doc.getText(fileId).insert(0, file.content);
    }

    documents.set(key, doc);
    return doc;
  })();

  initializing.set(key, task);

  try {
    return await task;
  } finally {
    initializing.delete(key);
  }
}

export function initializeSocket(server: HttpServer) {
  const io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URL ?? "http://localhost:3000",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const cookie = socket.handshake.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
    const token = cookie?.slice(SESSION_COOKIE_NAME.length + 1);
    const user = token ? verifySessionToken(token) : null;

    if (!user) {
      next(new Error("Authentication required"));
      return;
    }

    socket.data.sessionUser = user;
    next();
  });

  registerInterviewSocket(io);

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    const sessionUser = socket.data.sessionUser as {
      id: string;
      username: string;
      email: string;
      exp: number;
    };
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, sessionUser.exp * 1000 - Date.now()),
    );

    socket.on(
      "join-project",
      async (data: { projectId: string; username: string }) => {
        const projectId = data?.projectId;
        const username = sessionUser.username;

        if (!mongoose.isValidObjectId(projectId)) return;

        const roomId = `project:${projectId}`;

        await socket.join(roomId);
        socket.data.projectId = projectId;
        socket.data.username = username;

        socket.to(roomId).emit("user-joined", {
          userId: socket.id,
          username,
        });

        const members = Array.from(
          io.sockets.adapter.rooms.get(roomId) ?? [],
        ).map((socketId) => {
          const member = io.sockets.sockets.get(socketId);

          return {
            userId: socketId,
            username: member?.data.username ?? "Anonymous",
          };
        });

        socket.emit("project-members", members);
      },
    );

    socket.on(
      "yjs-sync-request",
      async (data: { projectId: string; fileId: string }) => {
        const { projectId, fileId } = data;

        if (projectId !== socket.data.projectId || !fileId) {
          return;
        }

        try {
          const doc = await getDocument(projectId, fileId);

          socket.emit("yjs-sync", {
            fileId,
            update: Y.encodeStateAsUpdate(doc),
          });
        } catch (error) {
          console.error("Failed to sync Yjs document:", error);
        }
      },
    );

    socket.on(
      "yjs-update",
      async (data: { projectId: string; fileId: string; update: Uint8Array }) => {
        const { projectId, fileId, update } = data;

        if (projectId !== socket.data.projectId || !fileId || !update) {
          return;
        }

        try {
          const doc = await getDocument(projectId, fileId);

          Y.applyUpdate(doc, new Uint8Array(update));
          scheduleDocumentSave(io, projectId, fileId, doc);

          socket.to(`project:${projectId}`).emit("yjs-update", {
            fileId,
            update,
          });
        } catch (error) {
          console.error("Failed to apply Yjs update:", error);
        }
      },
    );

    const relayAwarenessUpdate = (data: {
      projectId: string;
      fileId: string;
      update: number[];
    }) => {
      const { projectId, fileId, update } = data;

      if (
        projectId !== socket.data.projectId ||
        !fileId ||
        !Array.isArray(update)
      ) {
        return;
      }

      socket.to(`project:${projectId}`).emit("cursor-awareness", {
        fileId,
        update,
      });
    };

    socket.on("cursor-awareness", relayAwarenessUpdate);
    socket.on("awareness-update", relayAwarenessUpdate);

    socket.on(
      "awareness-request",
      (data: { projectId: string; fileId: string }) => {
        const { projectId, fileId } = data;

        if (projectId !== socket.data.projectId || !fileId) {
          return;
        }

        socket.to(`project:${projectId}`).emit("awareness-request", {
          fileId,
        });
      },
    );

    socket.on(
      "file-created",
      (data: { projectId: string; item: unknown }) => {
        if (
          data.projectId !== socket.data.projectId ||
          !data.item ||
          typeof data.item !== "object"
        ) {
          return;
        }

        socket.to(`project:${data.projectId}`).emit("file-created", data.item);
      },
    );

    socket.on(
      "file-renamed",
      (data: { projectId: string; item: unknown }) => {
        if (
          data.projectId !== socket.data.projectId ||
          !data.item ||
          typeof data.item !== "object"
        ) {
          return;
        }

        socket.to(`project:${data.projectId}`).emit("file-renamed", data.item);
      },
    );

    socket.on(
      "file-deleted",
      (data: { projectId: string; deletedIds: string[] }) => {
        if (
          data.projectId !== socket.data.projectId ||
          !Array.isArray(data.deletedIds) ||
          !data.deletedIds.every((id) => typeof id === "string")
        ) {
          return;
        }

        socket
          .to(`project:${data.projectId}`)
          .emit("file-deleted", data.deletedIds);
      },
    );

    socket.on("leave-project", () => {
      const projectId = socket.data.projectId;

      if (!projectId) return;

      socket.to(`project:${projectId}`).emit("user-left", {
        userId: socket.id,
        username: socket.data.username,
      });

      socket.leave(`project:${projectId}`);

      delete socket.data.projectId;
      delete socket.data.username;
    });

    socket.on("disconnect", () => {
      clearTimeout(expiryTimer);
      const projectId = socket.data.projectId;

      if (projectId) {
        socket.to(`project:${projectId}`).emit("user-left", {
          userId: socket.id,
          username: socket.data.username,
        });
      }

      console.log("User disconnected:", socket.id);
    });
  });

  return io;
}
