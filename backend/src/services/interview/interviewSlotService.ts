import InterviewSlot from "../../models/interview/InterviewSlot";

export type AvailableInterviewSlot = {
  subject: string;
  mode: string;
  startsAt: Date;
  endsAt: Date;
  registrationOpensAt: Date;
  registrationClosesAt: Date;
  capacity: number;
  isActive: boolean;
  isRegistrationOpen: boolean;
  remainingRegistrationTime: number;
  [key: string]: unknown;
};

export async function getAvailableInterviewSlots(
  subject?: string,
): Promise<AvailableInterviewSlot[]> {
  const now = new Date();
  const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const query: Record<string, unknown> = {
    isActive: true,
    startsAt: {
      $gt: now,
      $lte: next24Hours,
    },
  };

  if (subject) {
    query.subject = subject.toUpperCase();
  }

  const slots = await InterviewSlot.find(query).sort({ startsAt: 1 }).lean();

  return slots.map((slot) => ({
    ...slot,
    isRegistrationOpen:
      now >= slot.registrationOpensAt && now < slot.registrationClosesAt,
    remainingRegistrationTime: Math.max(
      0,
      slot.registrationClosesAt.getTime() - now.getTime(),
    ),
  }));
}
