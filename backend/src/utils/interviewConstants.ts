export const INTERVIEW_SUBJECTS = [
  "DSA",
  "SYSTEM_DESIGN",
  "SQL",
  "REACT",
  "JAVASCRIPT",
  "DBMS",
  "COMPUTER_NETWORKS",
] as const;

export type InterviewSubject = (typeof INTERVIEW_SUBJECTS)[number];

export const INTERVIEW_MODES = ["PEER", "AI", "RECRUITER"] as const;

export type InterviewMode = (typeof INTERVIEW_MODES)[number];

export const INTERVIEW_STATUS = [
  "SCHEDULED",
  "MATCHING",
  "LIVE",
  "COMPLETED",
  "CANCELLED",
] as const;

export type InterviewStatus = (typeof INTERVIEW_STATUS)[number];

export const INTERVIEW_DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;

export type InterviewDifficulty = (typeof INTERVIEW_DIFFICULTIES)[number];

export const MAX_INTERVIEW_DURATION_MINUTES = 120;

export const JOIN_WINDOW_MINUTES = 30;

export const PEER_MATCH_LOCK_TIMEOUT_MS = 10 * 1000;

export const REGISTRATION_WINDOW_HOURS = 24;
