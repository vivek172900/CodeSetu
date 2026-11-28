import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import codeRoutes from "./routes/code.routes";
import fileRoutes from "./routes/file.routes";
import projectRoutes from "./routes/project.routes";
import { createServer } from "http";
import { initializeSocket } from "./services/socket.service";
import { connectDatabase } from "./config/database";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
  }),
);

app.use(express.json({ limit: "100kb" }));

app.get("/", (_req, res) => {
  res.json({
    message: "CodeSetu Backend is running",
  });
});

app.use("/api/code", codeRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/projects", fileRoutes);

async function startServer() {
  try {
    await connectDatabase();

    const httpServer = createServer(app);

    initializeSocket(httpServer);

    httpServer.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Socket.IO ready on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();