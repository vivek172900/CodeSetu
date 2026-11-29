import { DAILY_INTERVIEW_SCHEDULE } from "../../config/interviewSchedule";
import InterviewSlot from "../../models/interview/InterviewSlot";
import {
  MAX_INTERVIEW_DURATION_MINUTES,
  REGISTRATION_WINDOW_HOURS,
} from "../../utils/interviewConstants";
import {
  addCalendarDays,
  createISTDateTime,
  getISTCalendarDate,
} from "../../utils/interviewTime";

export async function generateInterviewSlots(daysAhead = 7) {
  if (!Number.isInteger(daysAhead) || daysAhead < 0) {
    throw new RangeError("daysAhead must be a non-negative integer");
  }

  await InterviewSlot.init();

  const now = new Date();
  const today = getISTCalendarDate(now);
  let createdCount = 0;
  const removedTimeSlots = Array.from(
    { length: Math.max(daysAhead, 7) },
    (_, index) => {
      const date = addCalendarDays(today, index);
      return ["13:45", "14:00", "14:15"].map((time) =>
        createISTDateTime(date.year, date.month, date.day, time),
      );
    },
  )
    .flat()
    .filter((startsAt) => startsAt > now);

  if (removedTimeSlots.length > 0) {
    await InterviewSlot.updateMany(
      {
        mode: "PEER",
        startsAt: { $in: removedTimeSlots },
        isActive: true,
        matchingStatus: { $ne: "COMPLETED" },
      },
      { $set: { isActive: false } },
    );
  }

  for (let dayOffset = 0; dayOffset < daysAhead; dayOffset++) {
    const date = addCalendarDays(today, dayOffset);

    for (const schedule of DAILY_INTERVIEW_SCHEDULE) {
      for (const time of schedule.times) {
        const startsAt = createISTDateTime(
          date.year,
          date.month,
          date.day,
          time,
        );

        if (startsAt.getTime() <= now.getTime()) {
          continue;
        }

        const endsAt = new Date(
          startsAt.getTime() + MAX_INTERVIEW_DURATION_MINUTES * 60 * 1000,
        );
        const registrationOpensAt = new Date(
          startsAt.getTime() -
            REGISTRATION_WINDOW_HOURS * 60 * 60 * 1000,
        );
        const result = await InterviewSlot.updateOne(
          {
            subject: schedule.subject,
            mode: schedule.mode,
            startsAt,
          },
          {
            $setOnInsert: {
              subject: schedule.subject,
              mode: schedule.mode,
              startsAt,
              endsAt,
              registrationOpensAt,
              registrationClosesAt: startsAt,
              capacity: 100,
              registeredCount: 0,
              isActive: true,
            },
          },
          { upsert: true },
        );

        if (result.upsertedCount > 0) {
          createdCount++;
        }
      }
    }
  }

  return {
    createdCount,
    daysGenerated: daysAhead,
  };
}
