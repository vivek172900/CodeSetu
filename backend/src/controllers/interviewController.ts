import { Request, Response } from "express";
import { getInterviewPlatformStatus } from "../services/interview/interviewService";
import { generateInterviewSlots } from "../services/interview/interviewScheduleService";
import { getAvailableInterviewSlots } from "../services/interview/interviewSlotService";
import InterviewRegistration from "../models/interview/InterviewRegistration";
import InterviewSession from "../models/interview/InterviewSession";
import {
  cancelInterviewRegistration,
  registerForInterview,
} from "../services/interview/interviewRegistrationService";
import { joinInterviewSlot } from "../services/interview/interviewAttendanceService";
import { getInterviewRoom } from "../services/interview/interviewRoomService";
import {
  completeInterviewSession,
  startInterviewSession,
} from "../services/interview/interviewSessionService";
import type { SessionUser } from "../services/authToken.service";
import { scheduleRecruiterInterview } from "../services/interview/scheduledInterviewService";
import { matchPeerInterviewSlot } from "../services/interview/peerMatchingService";
import {
  INTERVIEW_DIFFICULTIES,
  JOIN_WINDOW_MINUTES,
  type InterviewDifficulty,
} from "../utils/interviewConstants";

function getAuthenticatedUserId(res: Response): string | undefined {
  const sessionUser = res.locals.sessionUser as SessionUser | undefined;
  return sessionUser?.id;
}

export async function getPlatformStatus(_req: Request, res: Response) {
  try {
    const status = await getInterviewPlatformStatus();

    return res.status(200).json({
      success: true,
      message: "Interview platform foundation is working",
      data: status,
    });
  } catch (error) {
    console.error("Interview platform status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get interview platform status",
    });
  }
}

export async function generateSlots(_req: Request, res: Response) {
  try {
    const result = await generateInterviewSlots(7);

    return res.status(200).json({
      success: true,
      message: "Interview slots generated successfully",
      data: result,
    });
  } catch (error) {
    console.error("Slot generation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to generate interview slots",
    });
  }
}

export async function getAvailableSlots(req: Request, res: Response) {
  try {
    const subject =
      typeof req.query.subject === "string" ? req.query.subject : undefined;

    await generateInterviewSlots(7);
    const slots = await getAvailableInterviewSlots(subject);

    return res.status(200).json({
      success: true,
      count: slots.length,
      data: slots,
    });
  } catch (error) {
    console.error("Get interview slots error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch interview slots",
    });
  }
}

export async function registerForSlot(req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }
  const { slotId } = req.params;
  if (typeof slotId !== "string") {
    return res.status(400).json({
      success: false,
      message: "Invalid slot ID",
    });
  }

  try {
    const rawDifficulty =
      typeof req.body === "object" && req.body !== null
        ? (req.body as { difficulty?: unknown }).difficulty
        : undefined;
    const difficulty =
      typeof rawDifficulty === "string" ? rawDifficulty.toUpperCase() : "";
    if (
      !INTERVIEW_DIFFICULTIES.includes(difficulty as InterviewDifficulty)
    ) {
      return res.status(400).json({
        success: false,
        message: "Choose an interview difficulty",
      });
    }

    const registration = await registerForInterview(
      slotId,
      userId,
      difficulty,
    );

    return res.status(201).json({
      success: true,
      message: "Successfully registered for interview",
      registration,
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      console.error("Interview registration error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not register for interview",
      });
    }

    const responses: Record<string, { status: number; message: string }> = {
      INVALID_ID: { status: 400, message: "Invalid slot or user ID" },
      SLOT_NOT_FOUND: { status: 404, message: "Interview slot not found" },
      SLOT_INACTIVE: { status: 400, message: "This slot is inactive" },
      NOT_PEER_SLOT: {
        status: 400,
        message: "This is not a peer interview slot",
      },
      REGISTRATION_NOT_OPEN: {
        status: 400,
        message: "Registration opens 24 hours before the interview",
      },
      REGISTRATION_CLOSED: {
        status: 400,
        message: "Registration for this slot is closed",
      },
      ALREADY_REGISTERED: {
        status: 409,
        message: "You are already registered for this slot",
      },
      SLOT_FULL_OR_CLOSED: {
        status: 409,
        message: "This slot is full or registration has closed",
      },
      INVALID_DIFFICULTY: {
        status: 400,
        message: "Choose a valid interview difficulty",
      },
    };
    const response = responses[error.message];

    if (!response) {
      console.error("Interview registration error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not register for interview",
      });
    }

    return res.status(response.status).json({
      success: false,
      message: response.message,
    });
  }
}

export async function cancelSlotRegistration(req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }
  const { slotId } = req.params;
  if (typeof slotId !== "string") {
    return res.status(400).json({
      success: false,
      message: "Invalid slot ID",
    });
  }

  try {
    const registration = await cancelInterviewRegistration(
      slotId,
      userId,
    );

    return res.status(200).json({
      success: true,
      message: "Registration cancelled",
      registration,
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      console.error("Interview cancellation error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not cancel registration",
      });
    }

    if (error.message === "INVALID_ID") {
      return res.status(400).json({
        success: false,
        message: "Invalid slot or user ID",
      });
    }
    if (error.message === "SLOT_NOT_FOUND_OR_STARTED") {
      return res.status(400).json({
        success: false,
        message: "Interview slot not found or has already started",
      });
    }
    if (error.message === "REGISTRATION_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "No active registration found",
      });
    }

    console.error("Interview cancellation error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not cancel registration",
    });
  }
}

export async function getMyRegistrations(_req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  try {
    const registrations = await InterviewRegistration.find({
      userId,
      status: "REGISTERED",
    })
      .populate("slotId")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: registrations.length,
      registrations,
    });
  } catch (error) {
    console.error("Fetch interview registrations error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not fetch your registrations",
    });
  }
}

export async function getMySessions(_req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  try {
    const checkedInRegistrations = await InterviewRegistration.find({
      userId,
      status: "REGISTERED",
      joinStatus: "JOINED",
    })
      .populate({
        path: "slotId",
        select: "_id startsAt mode isActive matchingStatus",
      })
      .lean();
    const duePeerSlotIds = new Set<string>();

    for (const registration of checkedInRegistrations) {
      const slot = registration.slotId;
      if (
        slot &&
        typeof slot === "object" &&
        "startsAt" in slot &&
        "mode" in slot &&
        slot.mode === "PEER" &&
        "isActive" in slot &&
        slot.isActive === true &&
        slot.startsAt instanceof Date &&
        slot.startsAt.getTime() <= Date.now() &&
        slot.startsAt.getTime() + JOIN_WINDOW_MINUTES * 60 * 1000 >
          Date.now()
      ) {
        duePeerSlotIds.add(String(slot._id));
      }
    }

    for (const slotId of duePeerSlotIds) {
      try {
        await matchPeerInterviewSlot(slotId);
      } catch (matchingError) {
        console.error(
          "Dashboard-triggered peer matching failed:",
          slotId,
          matchingError,
        );
      }
    }

    const sessions = await InterviewSession.find({
      participants: userId,
      status: { $in: ["SCHEDULED", "LIVE"] },
    })
      .select("_id subject mode status scheduledAt startedAt endedAt durationMinutes")
      .sort({ scheduledAt: 1, startedAt: -1 })
      .lean();
    const completedPeerSlotIds = (
      await InterviewSession.distinct("slotId", {
        participants: userId,
        mode: "PEER",
        status: "COMPLETED",
        slotId: { $ne: null },
      })
    ).map(String);

    return res.status(200).json({
      success: true,
      sessions,
      completedPeerSlotIds,
    });
  } catch (error) {
    console.error("Fetch interview sessions error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not fetch your interview sessions",
    });
  }
}

export async function scheduleRecruiterSession(req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (
    typeof req.body !== "object" ||
    req.body === null ||
    Array.isArray(req.body)
  ) {
    return res.status(400).json({
      success: false,
      message: "Subject and scheduled time are required",
    });
  }

  const { subject, scheduledAt } = req.body as {
    subject?: unknown;
    scheduledAt?: unknown;
  };
  if (typeof subject !== "string" || typeof scheduledAt !== "string") {
    return res.status(400).json({
      success: false,
      message: "Subject and scheduled time are required",
    });
  }

  try {
    const session = await scheduleRecruiterInterview(
      userId,
      subject,
      scheduledAt,
    );
    return res.status(201).json({
      success: true,
      message: "Simulated recruiter interview scheduled",
      session,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "INVALID_SUBJECT") {
        return res.status(400).json({
          success: false,
          message: "Select a valid interview subject",
        });
      }
      if (error.message === "INVALID_SCHEDULE_TIME") {
        return res.status(400).json({
          success: false,
          message:
            "Choose a start time at least 5 minutes from now and within the next 30 days",
        });
      }
      if (error.message === "INVALID_USER_ID") {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }
    }

    console.error("Schedule simulated recruiter interview error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not schedule recruiter interview",
    });
  }
}

export async function joinSlot(req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const { slotId } = req.params;
  if (typeof slotId !== "string") {
    return res.status(400).json({
      success: false,
      message: "Invalid slot ID",
    });
  }

  try {
    const result = await joinInterviewSlot(slotId, userId);
    try {
      await matchPeerInterviewSlot(slotId);
    } catch (matchingError) {
      console.error("Immediate peer matching attempt failed:", matchingError);
    }

    return res.status(200).json({
      success: true,
      message: "You have checked in",
      joinDeadline: result.joinDeadline,
    });
  } catch (error) {
    if (!(error instanceof Error)) {
      console.error("Interview check-in error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not check in",
      });
    }

    const responses: Record<string, { status: number; message: string }> = {
      INVALID_ID: { status: 400, message: "Invalid slot or user ID" },
      SLOT_NOT_FOUND: {
        status: 404,
        message: "Slot not found or inactive",
      },
      NOT_PEER_SLOT: {
        status: 400,
        message: "This is not a peer interview slot",
      },
      TOO_EARLY: {
        status: 400,
        message: "Check-in opens at the scheduled start time",
      },
      JOIN_WINDOW_CLOSED: {
        status: 400,
        message: "The 30-minute check-in window has closed",
      },
      ALREADY_JOINED: {
        status: 409,
        message: "You have already checked in",
      },
      REGISTRATION_REQUIRED: {
        status: 403,
        message: "Register for this slot first",
      },
    };
    const response = responses[error.message];

    if (!response) {
      console.error("Interview check-in error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not check in",
      });
    }

    return res.status(response.status).json({
      success: false,
      message: response.message,
    });
  }
}

const sessionErrorResponses: Record<
  string,
  { status: number; message: string }
> = {
  INVALID_ID: { status: 400, message: "Invalid session or user ID" },
  SESSION_NOT_FOUND: { status: 404, message: "Interview session not found" },
  NOT_A_PARTICIPANT: {
    status: 403,
    message: "You are not assigned to this interview",
  },
  SESSION_NOT_ACTIVE: {
    status: 409,
    message: "Interview session is no longer active",
  },
  SESSION_COMPLETED: {
    status: 409,
    message: "Interview session has already been completed",
  },
  SESSION_CANCELLED: {
    status: 409,
    message: "Interview session has been cancelled",
  },
  SESSION_NOT_LIVE: {
    status: 409,
    message: "Interview session is not live",
  },
  SESSION_COULD_NOT_START: {
    status: 409,
    message: "Interview session could not be started",
  },
  SESSION_COULD_NOT_COMPLETE: {
    status: 409,
    message: "Interview session could not be completed",
  },
};

function sendSessionError(
  res: Response,
  error: unknown,
  action: string,
) {
  if (!(error instanceof Error)) {
    console.error(`${action} error:`, error);
    return res.status(500).json({
      success: false,
      message: `Could not ${action.toLowerCase()}`,
    });
  }

  const response = sessionErrorResponses[error.message];
  if (!response) {
    console.error(`${action} error:`, error);
    return res.status(500).json({
      success: false,
      message: `Could not ${action.toLowerCase()}`,
    });
  }

  return res.status(response.status).json({
    success: false,
    message: response.message,
  });
}

function getSessionId(req: Request, res: Response): string | null {
  const { sessionId } = req.params;
  if (typeof sessionId !== "string") {
    res.status(400).json({
      success: false,
      message: "Invalid session ID",
    });
    return null;
  }
  return sessionId;
}

export async function getRoomDetails(req: Request, res: Response) {
  const sessionUser = res.locals.sessionUser as SessionUser | undefined;
  const userId = sessionUser?.id;
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const sessionId = getSessionId(req, res);
  if (!sessionId) return;

  try {
    const isAdminPreview =
      sessionUser?.email.trim().toLowerCase() === "vivek.pandit316@gmail.com";
    const room = await getInterviewRoom(sessionId, userId, isAdminPreview);
    return res.status(200).json({ success: true, room });
  } catch (error) {
    return sendSessionError(res, error, "Access room");
  }
}

export async function startSession(req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const sessionId = getSessionId(req, res);
  if (!sessionId) return;

  try {
    const session = await startInterviewSession(sessionId, userId);
    return res.status(200).json({ success: true, session });
  } catch (error) {
    return sendSessionError(res, error, "Start session");
  }
}

export async function completeSession(req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  const sessionId = getSessionId(req, res);
  if (!sessionId) return;

  try {
    const session = await completeInterviewSession(sessionId, userId);
    return res.status(200).json({ success: true, session });
  } catch (error) {
    return sendSessionError(res, error, "Complete session");
  }
}
