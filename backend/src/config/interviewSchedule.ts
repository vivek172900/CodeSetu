import type {
  InterviewMode,
  InterviewSubject,
} from "../utils/interviewConstants";

export const INTERVIEW_TIMEZONE = "Asia/Kolkata";

export const DAILY_INTERVIEW_SCHEDULE: ReadonlyArray<{
  subject: InterviewSubject;
  mode: InterviewMode;
  times: readonly string[];
}> = [
  {
    subject: "DSA",
    mode: "PEER",
    times: ["14:30", "18:30", "20:30", "23:29","00:02", "00:15", "00:30"],
  },
  {
    subject: "SQL",
    mode: "PEER",
    times: ["14:30", "19:00", "21:00"],
  },
  {
    subject: "REACT",
    mode: "PEER",
    times: ["14:30", "18:00", "20:00"],
  },
  {
    subject: "SYSTEM_DESIGN",
    mode: "PEER",
    times: ["14:30", "19:30", "21:30"],
  },
  {
    subject: "JAVASCRIPT",
    mode: "PEER",
    times: ["14:30", "17:30", "19:30"],
  },
  {
    subject: "DBMS",
    mode: "PEER",
    times: ["14:30", "17:00", "19:00"],
  },
  {
    subject: "COMPUTER_NETWORKS",
    mode: "PEER",
    times: ["14:30", "18:30", "20:30"],
  },
];
