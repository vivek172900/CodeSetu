import mongoose from "mongoose";
import InterviewRegistration from "../../models/interview/InterviewRegistration";
import InterviewSession from "../../models/interview/InterviewSession";
import InterviewSlot from "../../models/interview/InterviewSlot";
import PeerAssignment from "../../models/interview/PeerAssignment";
import {
  type InterviewDifficulty,
  JOIN_WINDOW_MINUTES,
  MAX_INTERVIEW_DURATION_MINUTES,
  PEER_MATCH_LOCK_TIMEOUT_MS,
} from "../../utils/interviewConstants";

const JOIN_WINDOW_MS = JOIN_WINDOW_MINUTES * 60 * 1000;
const SESSION_DURATION_MS = MAX_INTERVIEW_DURATION_MINUTES * 60 * 1000;

function shuffle<T>(items: T[]): T[] {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex]!, result[index]!];
  }

  return result;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export async function matchPeerInterviewSlot(slotId: string) {
  if (!mongoose.Types.ObjectId.isValid(slotId)) {
    throw new Error("INVALID_ID");
  }

  await Promise.all([
    InterviewSlot.init(),
    InterviewRegistration.init(),
    InterviewSession.init(),
    PeerAssignment.init(),
  ]);

  const now = new Date();
  const slot = await InterviewSlot.findById(slotId);

  if (!slot) {
    throw new Error("SLOT_NOT_FOUND");
  }
  if (!slot.isActive) {
    throw new Error("SLOT_INACTIVE");
  }
  if (slot.mode !== "PEER") {
    throw new Error("NOT_PEER_SLOT");
  }
  if (
    now.getTime() >=
    slot.startsAt.getTime() + JOIN_WINDOW_MS
  ) {
    return {
      alreadyMatched: false,
      matchingInProgress: false,
      participantCount: 0,
      pairCount: 0,
      unmatchedUser: null,
      sessions: [],
    };
  }

  const lockedSlot = await InterviewSlot.findOneAndUpdate(
    {
      _id: slot._id,
      isActive: true,
      mode: "PEER",
      $or: [
        { matchingStatus: { $in: ["WAITING", null] } },
        { matchingStatus: "COMPLETED" },
        {
          matchingStatus: "MATCHING",
          matchingStartedAt: {
            $lte: new Date(now.getTime() - PEER_MATCH_LOCK_TIMEOUT_MS),
          },
        },
        {
          matchingStatus: "MATCHING",
          matchingStartedAt: null,
        },
      ],
    },
    {
      $set: {
        matchingStatus: "MATCHING",
        matchingStartedAt: now,
      },
    },
    { new: true },
  );

  if (!lockedSlot) {
    const latest = await InterviewSlot.findById(slot._id).select(
      "matchingStatus",
    );
    if (latest?.matchingStatus === "COMPLETED") {
      return {
        alreadyMatched: true,
        message: "Matching has already completed",
      };
    }
    return {
      alreadyMatched: false,
      matchingInProgress: true,
      participantCount: 0,
      pairCount: 0,
      unmatchedUser: null,
      sessions: [],
    };
  }

  const createdSessionIds: mongoose.Types.ObjectId[] = [];
  const createdAssignmentIds: mongoose.Types.ObjectId[] = [];

  try {
    const joinDeadline = slot.startsAt.getTime() + JOIN_WINDOW_MS;
    const isJoinWindowClosed = now.getTime() >= joinDeadline;
    await PeerAssignment.deleteMany({
      slotId: slot._id,
      status: "UNMATCHED",
    });
    const assignments = await PeerAssignment.find({
      slotId: slot._id,
      status: "ASSIGNED",
    })
      .select("participantIds")
      .lean();
    const alreadyAssigned = new Set(
      assignments.flatMap((assignment) =>
        assignment.participantIds.map(String),
      ),
    );

    const registrations = await InterviewRegistration.find({
      slotId: slot._id,
      status: "REGISTERED",
      joinStatus: "JOINED",
    })
      .select("userId difficulty")
      .lean();
    const eligibleRegistrations = registrations.filter(
      (registration) => !alreadyAssigned.has(String(registration.userId)),
    );
    const byDifficulty = new Map<InterviewDifficulty, string[]>();
    for (const registration of eligibleRegistrations) {
      const difficulty = registration.difficulty ?? "MEDIUM";
      const group = byDifficulty.get(difficulty) ?? [];
      group.push(String(registration.userId));
      byDifficulty.set(difficulty, group);
    }

    const pairs: {
      userIds: [string, string];
      difficulty: InterviewDifficulty;
    }[] = [];
    const unmatchedIds: string[] = [];
    for (const [difficulty, group] of byDifficulty) {
      const participantIds = shuffle(group);
      for (let index = 0; index + 1 < participantIds.length; index += 2) {
        const user1 = participantIds[index];
        const user2 = participantIds[index + 1];
        if (user1 && user2) {
          pairs.push({
            userIds: [user1, user2],
            difficulty,
          });
        }
      }
      if (isJoinWindowClosed && participantIds.length % 2 === 1) {
        unmatchedIds.push(participantIds[participantIds.length - 1]!);
      }
    }
    const unmatchedUser = unmatchedIds[0] ?? null;
    const sessionStart = new Date();
    const sessionEnd = new Date(sessionStart.getTime() + SESSION_DURATION_MS);
    const createdSessions = [];

    for (const { userIds: [user1, user2], difficulty } of pairs) {
      const sortedUserIds = [user1, user2].sort();
      const pairKey = `${slot._id}_${sortedUserIds.join("_")}`;
      const session = await InterviewSession.create({
        slotId: slot._id,
        participants: [user1, user2],
        pairKey,
        subject: slot.subject,
        difficulty,
        mode: slot.mode,
        status: "LIVE",
        startedAt: sessionStart,
        endedAt: sessionEnd,
        durationMinutes: MAX_INTERVIEW_DURATION_MINUTES,
      });
      createdSessionIds.push(session._id);

      const assignment = await PeerAssignment.create({
        slotId: slot._id,
        sessionId: session._id,
        interviewerId: user1,
        candidateId: user2,
        participantIds: [user1, user2],
        roomId: String(session._id),
        status: "ASSIGNED",
      });
      createdAssignmentIds.push(assignment._id);
      createdSessions.push(session);
    }

    for (const userId of unmatchedIds) {
      const assignment = await PeerAssignment.create({
        slotId: slot._id,
        sessionId: null,
        interviewerId: userId,
        candidateId: null,
        participantIds: [userId],
        status: "UNMATCHED",
      });
      createdAssignmentIds.push(assignment._id);
    }

    if (isJoinWindowClosed) {
      await InterviewRegistration.updateMany(
        {
          slotId: slot._id,
          status: "REGISTERED",
          joinStatus: { $in: ["NOT_JOINED", null] },
        },
        { $set: { joinStatus: "NO_SHOW" } },
      );
    }

    await InterviewSlot.updateOne(
      { _id: slot._id, matchingStatus: "MATCHING" },
      {
        $set: {
          matchingStatus: isJoinWindowClosed ? "COMPLETED" : "WAITING",
          matchingStartedAt: null,
          ...(isJoinWindowClosed
            ? { matchingCompletedAt: new Date() }
            : {}),
        },
      },
    );

    return {
      alreadyMatched: false,
      matchingInProgress: false,
      participantCount: eligibleRegistrations.length,
      pairCount: pairs.length,
      unmatchedUser,
      sessions: createdSessions,
    };
  } catch (error) {
    try {
      await Promise.all([
        InterviewSession.deleteMany({ _id: { $in: createdSessionIds } }),
        PeerAssignment.deleteMany({ _id: { $in: createdAssignmentIds } }),
        InterviewSlot.updateOne(
          { _id: slot._id, matchingStatus: "MATCHING" },
          {
            $set: {
              matchingStatus: "WAITING",
              matchingStartedAt: null,
              matchingCompletedAt: null,
            },
          },
        ),
      ]);
    } catch (rollbackError) {
      console.error("Peer matching rollback failed:", rollbackError);
    }

    if (isDuplicateKeyError(error)) {
      throw new Error("MATCHING_CONFLICT");
    }
    throw error;
  }
}
