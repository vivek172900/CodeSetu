import cron from "node-cron";
import type { Server } from "socket.io";
import { expireInterviewSessions } from "./interviewExpiryService";
import { activateDueInterviewSessions } from "./scheduledInterviewService";

export function startInterviewExpiryScheduler(io: Server) {
  console.log("Interview expiry scheduler started");

  return cron.schedule("*/30 * * * * *", async () => {
    try {
      await activateDueInterviewSessions();
      await expireInterviewSessions(io);
    } catch (error) {
      console.error("Interview expiry scheduler failed:", error);
    }
  });
}
