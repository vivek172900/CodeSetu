import InterviewFeedback from "../../models/interview/InterviewFeedback";
import InterviewQuestion from "../../models/interview/InterviewQuestion";
import InterviewRegistration from "../../models/interview/InterviewRegistration";
import InterviewSession from "../../models/interview/InterviewSession";
import InterviewSlot from "../../models/interview/InterviewSlot";
import PeerAssignment from "../../models/interview/PeerAssignment";

export async function getInterviewPlatformStatus() {
  const [slots, registrations, sessions, assignments, questions, feedback] =
    await Promise.all([
      InterviewSlot.countDocuments(),
      InterviewRegistration.countDocuments(),
      InterviewSession.countDocuments(),
      PeerAssignment.countDocuments(),
      InterviewQuestion.countDocuments(),
      InterviewFeedback.countDocuments(),
    ]);

  return {
    module: "CodeSetu Interview Platform",
    status: "READY",
    collections: {
      slots,
      registrations,
      sessions,
      assignments,
      questions,
      feedback,
    },
  };
}
