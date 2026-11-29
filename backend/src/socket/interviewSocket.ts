import { Server, Socket } from "socket.io";
import mongoose from "mongoose";
import * as Y from "yjs";
import InterviewQuestion from "../models/interview/InterviewQuestion";
import InterviewQuestionSelection from "../models/interview/InterviewQuestionSelection";
import InterviewSession from "../models/interview/InterviewSession";
import type { SessionUser } from "../services/authToken.service";
import { completeInterviewSession } from "../services/interview/interviewSessionService";

type InterviewSocket = Socket & {
  data: Socket["data"] & {
    sessionUser?: SessionUser;
  };
};

type JoinRoomAcknowledgement = (result: {
  success: boolean;
  message?: string;
  roomId?: string;
  isOfferer?: boolean;
  peerOnline?: boolean;
}) => void;

const INTERVIEW_CODE_LANGUAGES = [
  "javascript",
  "python",
  "java",
  "cpp",
] as const;
type InterviewCodeLanguage = (typeof INTERVIEW_CODE_LANGUAGES)[number];

const readyParticipantsByRoom = new Map<string, Set<string>>();
const interviewDocuments = new Map<string, Y.Doc>();

function getInterviewDocument(sessionId: string, initialCode = "") {
  const existing = interviewDocuments.get(sessionId);
  if (existing) return existing;

  const doc = new Y.Doc();
  if (initialCode) {
    doc.getText("code").insert(0, initialCode);
  }
  interviewDocuments.set(sessionId, doc);
  return doc;
}

function emitInterviewCodeSync(io: Server, sessionId: string, doc: Y.Doc) {
  io.to(sessionId).emit("interview:code-sync", {
    sessionId,
    update: Array.from(Y.encodeStateAsUpdate(doc)),
  });
}

export function clearInterviewRoomReadiness(roomId: string) {
  readyParticipantsByRoom.delete(roomId);
}

export function clearInterviewWorkspace(roomId: string) {
  const doc = interviewDocuments.get(roomId);
  doc?.destroy();
  interviewDocuments.delete(roomId);
}

function getSessionId(data: unknown): string | null {
  if (
    typeof data !== "object" ||
    data === null ||
    !("sessionId" in data) ||
    typeof data.sessionId !== "string" ||
    !mongoose.Types.ObjectId.isValid(data.sessionId)
  ) {
    return null;
  }
  return data.sessionId;
}

function getQuestionId(data: unknown): string | null {
  if (
    typeof data !== "object" ||
    data === null ||
    !("questionId" in data) ||
    typeof data.questionId !== "string" ||
    !mongoose.Types.ObjectId.isValid(data.questionId)
  ) {
    return null;
  }
  return data.questionId;
}

function getCodeLanguage(data: unknown): InterviewCodeLanguage | null {
  if (
    typeof data !== "object" ||
    data === null ||
    !("language" in data) ||
    typeof data.language !== "string" ||
    !INTERVIEW_CODE_LANGUAGES.includes(
      data.language as InterviewCodeLanguage,
    )
  ) {
    return null;
  }
  return data.language as InterviewCodeLanguage;
}

function isParticipant(
  session: { participants: mongoose.Types.ObjectId[] },
  userId: string,
) {
  return session.participants.some(
    (participant) => String(participant) === userId,
  );
}

export function registerInterviewSocket(io: Server) {
  io.on("connection", (rawSocket) => {
    const socket = rawSocket as InterviewSocket;
    const joinedInterviewRooms = new Set<string>();

    socket.on(
      "interview:join-room",
      async (data: unknown, callback?: JoinRoomAcknowledgement) => {
        const sessionId = getSessionId(data);
        const userId = socket.data.sessionUser?.id;

        if (!userId) {
          callback?.({
            success: false,
            message: "Authentication required",
          });
          return;
        }
        if (!sessionId) {
          callback?.({
            success: false,
            message: "Invalid interview session",
          });
          return;
        }

        try {
          const session = await InterviewSession.findById(sessionId);
          if (!session || session.status !== "LIVE") {
            callback?.({
              success: false,
              message: "Interview session is not live",
            });
            return;
          }
          if (!isParticipant(session, userId)) {
            callback?.({
              success: false,
              message: "You are not assigned to this interview",
            });
            return;
          }

          const roomId = String(session._id);
          const existingRoomSockets = await io.in(roomId).fetchSockets();
          await socket.join(roomId);
          joinedInterviewRooms.add(roomId);
          const selection = await InterviewQuestionSelection.findOne({
            session: session._id,
          })
            .populate({
              path: "question",
              match: { isActive: true },
              select:
                "title subject difficulty description examples constraints tags functionName starterCode solutions testCases",
            })
            .lean();
          const selectedQuestion =
            selection?.question &&
            typeof selection.question === "object" &&
            "title" in selection.question
              ? selection.question
              : null;
          const participantIds = session.participants.map(String);
          const offererId = [...participantIds].sort()[0];
          callback?.({
            success: true,
            roomId,
            isOfferer: userId === offererId,
            peerOnline: existingRoomSockets.some((roomSocket) =>
              participantIds.includes(
                String(roomSocket.data.sessionUser?.id ?? ""),
              ),
            ),
          });
          if (selectedQuestion) {
            socket.emit("interview:question-selected", {
              sessionId: roomId,
              question: selectedQuestion,
              selectedBy: String(selection?.selectedBy),
              workspaceCode: session.workspaceCode ?? "",
              language: session.codeLanguage ?? "javascript",
            });
          }
          socket.emit("interview:language-selected", {
            sessionId: roomId,
            language: session.codeLanguage ?? "javascript",
          });
          const doc = getInterviewDocument(
            roomId,
            session.workspaceCode ?? "",
          );
          socket.emit("interview:code-sync", {
            sessionId: roomId,
            update: Array.from(Y.encodeStateAsUpdate(doc)),
          });
          socket.to(roomId).emit("interview:peer-joined", { userId });
        } catch (error) {
          console.error("Could not join interview socket room:", error);
          callback?.({
            success: false,
            message: "Could not join interview room",
          });
        }
      },
    );

    socket.on("interview:select-question", async (data: unknown) => {
      const sessionId = getSessionId(data);
      const questionId = getQuestionId(data);
      const language = getCodeLanguage(data) ?? "javascript";
      const userId = socket.data.sessionUser?.id;

      const rejectSelection = (message: string) => {
        socket.emit("interview:question-error", { message });
      };

      if (!userId) {
        rejectSelection("Authentication required");
        return;
      }
      if (!sessionId || !questionId) {
        rejectSelection("Invalid interview session or question");
        return;
      }
      if (
        !joinedInterviewRooms.has(sessionId) ||
        !socket.rooms.has(sessionId)
      ) {
        rejectSelection("Join the interview room before selecting a question");
        return;
      }

      try {
        const session = await InterviewSession.findById(sessionId).select(
          "participants status workspaceCode codeLanguage",
        );
        if (!session || session.status !== "LIVE") {
          rejectSelection(
            "Questions can only be selected during a live interview",
          );
          return;
        }
        if (!isParticipant(session, userId)) {
          rejectSelection("You are not a participant in this interview");
          return;
        }

        const question = await InterviewQuestion.findOne({
          _id: questionId,
          isActive: true,
        })
          .select(
            "title subject difficulty description examples constraints tags functionName starterCode solutions testCases",
          )
          .lean();
        if (!question) {
          rejectSelection("Question not found");
          return;
        }

        const doc = getInterviewDocument(
          sessionId,
          session.workspaceCode ?? "",
        );
        const sharedText = doc.getText("code");
        doc.transact(() => {
          if (sharedText.length > 0) sharedText.delete(0, sharedText.length);
        });
        await Promise.all([
          InterviewQuestionSelection.findOneAndUpdate(
            { session: session._id },
            {
              $set: {
                session: session._id,
                question: question._id,
                selectedBy: userId,
              },
            },
            {
              upsert: true,
              new: true,
              runValidators: true,
            },
          ),
          InterviewSession.updateOne(
            { _id: session._id, status: "LIVE" },
            {
              $set: {
                workspaceCode: sharedText.toString(),
                codeLanguage: language,
              },
            },
          ),
        ]);

        io.to(sessionId).emit("interview:question-selected", {
          sessionId,
          question,
          selectedBy: userId,
          language,
          workspaceCode: "",
        });
        io.to(sessionId).emit("interview:language-selected", {
          sessionId,
          language,
        });
        emitInterviewCodeSync(io, sessionId, doc);
      } catch (error) {
        console.error("Question selection error:", error);
        rejectSelection("Unable to select question");
      }
    });

    socket.on("interview:select-language", async (data: unknown) => {
      const sessionId = getSessionId(data);
      const language = getCodeLanguage(data);
      const userId = socket.data.sessionUser?.id;
      if (
        !sessionId ||
        !language ||
        !userId ||
        !joinedInterviewRooms.has(sessionId) ||
        !socket.rooms.has(sessionId)
      ) {
        return;
      }

      try {
        const session = await InterviewSession.findOneAndUpdate(
          { _id: sessionId, status: "LIVE", participants: userId },
          { $set: { codeLanguage: language } },
          { new: true },
        ).select("_id");
        if (!session) {
          socket.emit("interview:workspace-error", {
            message: "Only an interview participant can change the language while the session is live",
          });
          return;
        }

        io.to(sessionId).emit("interview:language-selected", {
          sessionId,
          language,
        });
      } catch (error) {
        console.error("Could not update interview language:", error);
        socket.emit("interview:workspace-error", {
          message: "Could not update the interview language",
        });
      }
    });

    socket.on("interview:code-sync-request", async (data: unknown) => {
      const sessionId = getSessionId(data);
      const userId = socket.data.sessionUser?.id;
      if (
        !sessionId ||
        !userId ||
        !joinedInterviewRooms.has(sessionId) ||
        !socket.rooms.has(sessionId)
      ) {
        return;
      }

      try {
        const session = await InterviewSession.findOne({
          _id: sessionId,
          status: "LIVE",
          participants: userId,
        }).select("workspaceCode");
        if (!session) return;
        const doc = getInterviewDocument(
          sessionId,
          session.workspaceCode ?? "",
        );
        socket.emit("interview:code-sync", {
          sessionId,
          update: Array.from(Y.encodeStateAsUpdate(doc)),
        });
      } catch (error) {
        console.error("Could not sync interview editor:", error);
        socket.emit("interview:workspace-error", {
          message: "Could not load the shared editor state",
        });
      }
    });

    socket.on("interview:code-update", async (data: unknown) => {
      const sessionId = getSessionId(data);
      const userId = socket.data.sessionUser?.id;
      if (
        !sessionId ||
        !userId ||
        !joinedInterviewRooms.has(sessionId) ||
        !socket.rooms.has(sessionId) ||
        typeof data !== "object" ||
        data === null ||
        !("update" in data) ||
        !Array.isArray(data.update) ||
        data.update.length === 0 ||
        data.update.length > 100000 ||
        !data.update.every(
          (byte) =>
            typeof byte === "number" &&
            Number.isInteger(byte) &&
            byte >= 0 &&
            byte <= 255,
        )
      ) {
        return;
      }

      try {
        const session = await InterviewSession.findOne(
          {
            _id: sessionId,
            status: "LIVE",
            participants: userId,
          },
        ).select("workspaceCode");
        if (!session) {
          socket.emit("interview:workspace-error", {
            message: "Interview is no longer live",
          });
          return;
        }

        let doc = getInterviewDocument(
          sessionId,
          session.workspaceCode ?? "",
        );
        const previousState = Y.encodeStateAsUpdate(doc);
        Y.applyUpdate(doc, new Uint8Array(data.update), socket.id);

        if (doc.getText("code").length > 50000) {
          doc.destroy();
          doc = new Y.Doc();
          Y.applyUpdate(doc, previousState);
          interviewDocuments.set(sessionId, doc);
          emitInterviewCodeSync(io, sessionId, doc);
          socket.emit("interview:workspace-error", {
            message: "The shared editor has reached its 50 KB size limit",
          });
          return;
        }

        await InterviewSession.updateOne(
          { _id: sessionId, status: "LIVE" },
          { $set: { workspaceCode: doc.getText("code").toString() } },
        );
        socket.to(sessionId).emit("interview:code-update", {
          sessionId,
          update: data.update,
        });
      } catch (error) {
        console.error("Could not synchronize interview workspace:", error);
        socket.emit("interview:workspace-error", {
          message: "Could not synchronize editor changes",
        });
      }
    });

    socket.on("interview:leave-room", async (data: unknown) => {
      const sessionId = getSessionId(data);
      if (!sessionId || !joinedInterviewRooms.has(sessionId)) return;

      try {
        await socket.leave(sessionId);
        joinedInterviewRooms.delete(sessionId);
        const readyParticipants = readyParticipantsByRoom.get(sessionId);
        readyParticipants?.delete(socket.data.sessionUser?.id ?? "");
        if (readyParticipants?.size === 0) {
          readyParticipantsByRoom.delete(sessionId);
        }
        socket.to(sessionId).emit("interview:peer-left", {
          sessionId,
        });
      } catch (error) {
        console.error("Could not leave interview socket room:", error);
      }
    });

    socket.on("interview:ready", async (data: unknown) => {
      const sessionId = getSessionId(data);
      const userId = socket.data.sessionUser?.id;
      if (!sessionId || !userId || !joinedInterviewRooms.has(sessionId)) {
        return;
      }

      try {
        const session = await InterviewSession.findById(sessionId).select(
          "participants status",
        );
        if (
          !session ||
          session.status !== "LIVE" ||
          !isParticipant(session, userId)
        ) {
          return;
        }

        const readyParticipants =
          readyParticipantsByRoom.get(sessionId) ?? new Set<string>();
        readyParticipants.add(userId);
        readyParticipantsByRoom.set(sessionId, readyParticipants);

        const requiredParticipants = new Set(session.participants.map(String));
        if (
          requiredParticipants.size === 2 &&
          [...requiredParticipants].every((id) => readyParticipants.has(id))
        ) {
          io.to(sessionId).emit("interview:peer-ready");
        }
      } catch (error) {
        console.error("Interview ready event failed:", error);
      }
    });

    socket.on(
      "interview:finish",
      async (
        data: unknown,
        callback?: (result: { success: boolean; message?: string }) => void,
      ) => {
        const sessionId = getSessionId(data);
        const userId = socket.data.sessionUser?.id;
        if (!userId) {
          callback?.({
            success: false,
            message: "Authentication required",
          });
          return;
        }
        if (!sessionId) {
          callback?.({
            success: false,
            message: "Invalid interview session",
          });
          return;
        }

        try {
          await completeInterviewSession(sessionId, userId);
          const roomId = sessionId;
          clearInterviewRoomReadiness(roomId);
          io.to(roomId).emit("interview:session-ended", {
            sessionId: roomId,
            reason: "COMPLETED",
            message: "A participant ended the interview.",
          });
          const roomSockets = await io.in(roomId).fetchSockets();
          for (const roomSocket of roomSockets) {
            await roomSocket.leave(roomId);
          }
          clearInterviewWorkspace(roomId);
          callback?.({ success: true });
        } catch (error) {
          console.error("Could not finish interview session:", error);
          callback?.({
            success: false,
            message:
              error instanceof Error
                ? error.message
                : "Could not end interview",
          });
        }
      },
    );

    async function relaySignal(
      eventName: "webrtc:offer" | "webrtc:answer" | "webrtc:ice-candidate",
      data: unknown,
    ) {
      const sessionId = getSessionId(data);
      const userId = socket.data.sessionUser?.id;
      if (
        !sessionId ||
        !userId ||
        !joinedInterviewRooms.has(sessionId) ||
        typeof data !== "object" ||
        data === null ||
        !("payload" in data) ||
        typeof data.payload !== "object" ||
        data.payload === null
      ) {
        return;
      }

      try {
        const session = await InterviewSession.findById(sessionId).select(
          "participants status",
        );
        if (
          !session ||
          session.status !== "LIVE" ||
          !isParticipant(session, userId)
        ) {
          await socket.leave(sessionId);
          joinedInterviewRooms.delete(sessionId);
          return;
        }

        socket.to(sessionId).emit(eventName, {
          sessionId,
          payload: data.payload,
        });
      } catch (error) {
        console.error(`Could not relay ${eventName}:`, error);
      }
    }

    socket.on("webrtc:offer", (data: unknown) => {
      void relaySignal("webrtc:offer", data);
    });
    socket.on("webrtc:answer", (data: unknown) => {
      void relaySignal("webrtc:answer", data);
    });
    socket.on("webrtc:ice-candidate", (data: unknown) => {
      void relaySignal("webrtc:ice-candidate", data);
    });

    socket.on("disconnect", () => {
      for (const roomId of joinedInterviewRooms) {
        const readyParticipants = readyParticipantsByRoom.get(roomId);
        readyParticipants?.delete(socket.data.sessionUser?.id ?? "");
        if (readyParticipants?.size === 0) {
          readyParticipantsByRoom.delete(roomId);
        }
        socket.to(roomId).emit("interview:peer-left", {
          sessionId: roomId,
        });
      }
      joinedInterviewRooms.clear();
    });
  });
}
