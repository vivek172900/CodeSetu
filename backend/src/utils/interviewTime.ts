const IST_OFFSET_MINUTES = 330;

export type CalendarDate = {
  year: number;
  month: number;
  day: number;
};

export function createISTDateTime(
  year: number,
  month: number,
  day: number,
  time: string,
): Date {
  const [hours, minutes] = time.split(":").map(Number);
  const utcTimestamp =
    Date.UTC(year, month - 1, day, hours, minutes) -
    IST_OFFSET_MINUTES * 60 * 1000;

  return new Date(utcTimestamp);
}

export function getISTCalendarDate(date = new Date()): CalendarDate {
  const istDate = new Date(
    date.getTime() + IST_OFFSET_MINUTES * 60 * 1000,
  );

  return {
    year: istDate.getUTCFullYear(),
    month: istDate.getUTCMonth() + 1,
    day: istDate.getUTCDate(),
  };
}

export function addCalendarDays(
  date: CalendarDate,
  days: number,
): CalendarDate {
  const result = new Date(
    Date.UTC(date.year, date.month - 1, date.day + days),
  );

  return {
    year: result.getUTCFullYear(),
    month: result.getUTCMonth() + 1,
    day: result.getUTCDate(),
  };
}
