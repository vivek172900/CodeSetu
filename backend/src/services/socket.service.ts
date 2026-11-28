import { Server } from "socket.io";
import { Server as HttpServer } from "http";
import * as Y from "yjs";
import Project from "../models/Project";

const documents = new Map<string, Y.Doc>();
const initializing = new Map<string, Promise<Y.Doc>>();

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
    },
  });

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on(
      "join-project",
      async (data: { projectId: string; username: string }) => {
        const { projectId, username } = data;

        if (!projectId || !username) return;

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

          socket.to(`project:${projectId}`).emit("yjs-update", {
            fileId,
            update,
          });
        } catch (error) {
          console.error("Failed to apply Yjs update:", error);
        }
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
