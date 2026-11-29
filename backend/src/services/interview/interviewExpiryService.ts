import type { Server } from "socket.io";
import InterviewSession from "../../models/interview/InterviewSession";
import {
  clearInterviewRoomReadiness,
  clearInterviewWorkspace,
} from "../../socket/interviewSocket";

export async function expireInterviewSessions(io: Server) {
  const now = new Date();
  const expiredSessions = await InterviewSession.find({
    status: "LIVE",
    endedAt: { $lte: now },
  }).select("_id");

  for (const session of expiredSessions) {
    const completed = await InterviewSession.findOneAndUpdate(
      {
        _id: session._id,
        status: "LIVE",
        endedAt: { $lte: now },
      },
      {
        $set: {
          status: "COMPLETED",
          completedAt: now,
        },
      },
      { new: true },
    );

    if (!completed) continue;

    const roomId = String(completed._id);
    clearInterviewRoomReadiness(roomId);
    io.to(roomId).emit("interview:session-ended", {
      sessionId: roomId,
      reason: "TIME_LIMIT",
      message: "The interview's two-hour time limit has ended.",
    });

    const sockets = await io.in(roomId).fetchSockets();
    for (const socket of sockets) {
      await socket.leave(roomId);
    }
    clearInterviewWorkspace(roomId);

    console.log("Expired interview session:", roomId);
  }
}
