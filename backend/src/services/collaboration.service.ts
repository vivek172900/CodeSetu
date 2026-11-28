import { Server } from "socket.io";
import { Server as HttpServer } from "http";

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
      (data: { projectId: string; username: string }) => {
        const { projectId, username } = data;

        if (!projectId || !username) {
          return;
        }

        const roomId = `project:${projectId}`;

        socket.join(roomId);

        socket.data.projectId = projectId;
        socket.data.username = username;

        // Notify other users in the same project
        socket.to(roomId).emit("user-joined", {
          userId: socket.id,
          username,
        });

        // Send the current members to the joining user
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

    socket.on("leave-project", () => {
      const projectId = socket.data.projectId;

      if (!projectId) return;

      const roomId = `project:${projectId}`;

      socket.to(roomId).emit("user-left", {
        userId: socket.id,
        username: socket.data.username,
      });

      socket.leave(roomId);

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
