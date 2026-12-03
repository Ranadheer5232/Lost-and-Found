import pino from "pino";

const REDACT_PATHS = [
  "password",
  "passwordHash",
  "token",
  "resetToken",
  "otp",
  "otpCode",
  "expectedAnswer",
  "expectedAnswers",
  "privateDetails",
  "secret",
  "authorization",
  "req.headers.authorization",
  "req.headers.cookie",
];

export const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info"),
  redact: {
    paths: REDACT_PATHS,
    censor: "[REDACTED]",
  },
  base: {
    service: "campus-lost-and-found",
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export function createRequestLogger(requestId: string, extra?: Record<string, unknown>) {
  return logger.child({ requestId, ...extra });
}
