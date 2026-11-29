import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import codeRoutes from "./routes/code.routes";
import fileRoutes from "./routes/file.routes";
import projectRoutes from "./routes/project.routes";
import authRoutes from "./routes/auth.routes";
import { createServer } from "http";
import { initializeSocket } from "./services/socket.service";
import { connectDatabase } from "./config/database";
import { requireAuth } from "./middleware/auth.middleware";
import { validateJwtConfiguration } from "./services/authToken.service";
import User from "./models/User";
import interviewRoutes from "./routes/interview/interviewRoutes";
import { startPeerMatchingScheduler } from "./services/interview/peerMatchingScheduler";
import { startInterviewExpiryScheduler } from "./services/interview/interviewExpiryScheduler";
import { ensurePeerAssignmentIndexes } from "./services/interview/peerAssignmentIndexService";
import interviewQuestionRoutes from "./routes/interview/interviewQuestionRoutes";
import { seedInterviewQuestions } from "./seed/interviewQuestions";
import interviewFeedbackRoutes from "./routes/interview/interviewFeedbackRoutes";
import InterviewFeedback from "./models/interview/InterviewFeedback";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  }),
);

app.use(express.json({ limit: "100kb" }));

app.get("/", (_req, res) => {
  res.json({
    message: "codeSetu backend is running",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/code", requireAuth, codeRoutes);
app.use("/api/projects", requireAuth, projectRoutes);
app.use("/api/projects", requireAuth, fileRoutes);
app.use("/api/interviews", interviewRoutes);
app.use("/api/interviews", interviewFeedbackRoutes);
app.use("/api/interview-questions", interviewQuestionRoutes);

async function startServer() {
  try {
    validateJwtConfiguration();
    await connectDatabase();
    await ensurePeerAssignmentIndexes();
    await User.init();
    await InterviewFeedback.init();
    await seedInterviewQuestions();
    const httpServer = createServer(app);
    const io = initializeSocket(httpServer);
    startPeerMatchingScheduler();
    startInterviewExpiryScheduler(io);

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