import cron from "node-cron";
import InterviewSlot from "../../models/interview/InterviewSlot";
import {
  JOIN_WINDOW_MINUTES,
  PEER_MATCH_LOCK_TIMEOUT_MS,
} from "../../utils/interviewConstants";
import { matchPeerInterviewSlot } from "./peerMatchingService";

const JOIN_WINDOW_MS = JOIN_WINDOW_MINUTES * 60 * 1000;

export function startPeerMatchingScheduler() {
  console.log("Peer matching scheduler started");

  return cron.schedule("*/10 * * * * *", async () => {
    try {
      const now = new Date();
      const slots = await InterviewSlot.find({
        mode: "PEER",
        isActive: true,
        startsAt: { $lte: now },
        $or: [
          { matchingStatus: { $in: ["WAITING", null] } },
          {
            matchingStatus: "COMPLETED",
            startsAt: { $gt: new Date(now.getTime() - JOIN_WINDOW_MS) },
          },
          {
            matchingStatus: "MATCHING",
            $or: [
              {
                matchingStartedAt: {
                  $lte: new Date(now.getTime() - PEER_MATCH_LOCK_TIMEOUT_MS),
                },
              },
              { matchingStartedAt: null },
            ],
          },
        ],
      }).select("_id");

      for (const slot of slots) {
        try {
          const result = await matchPeerInterviewSlot(String(slot._id));
          console.log("Peer matching result:", String(slot._id), result);
        } catch (error) {
          console.error(
            "Matching failed for slot",
            String(slot._id),
            error,
          );
        }
      }
    } catch (error) {
      console.error("Peer matching scheduler error:", error);
    }
  });
}
