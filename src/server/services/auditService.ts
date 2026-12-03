import { AuditLogModel, type IAuditLog } from "@/server/models";
import type { UserRole } from "@/lib/constants";
import { logger } from "@/lib/logger";

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordHash",
  "newPassword",
  "currentPassword",
  "token",
  "resetToken",
  "otp",
  "otpCode",
  "expectedAnswer",
  "expectedAnswers",
  "privateDetails",
  "secret",
]);

function scrubMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!input) return {};
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_KEYS.has(k)) {
      result[k] = "[REDACTED]";
    } else if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      result[k] = scrubMetadata(v as Record<string, unknown>);
    } else {
      result[k] = v;
    }
  }
  return result;
}

export interface LogAuditInput {
  actorId?: string | null;
  actorRole?: UserRole | "SYSTEM" | "ANONYMOUS";
  action: string;
  targetType: string;
  targetId?: string;
  requestId?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: LogAuditInput): Promise<IAuditLog> {
  const doc = await AuditLogModel.create({
    actorId: input.actorId ?? null,
    actorRole: input.actorRole ?? "SYSTEM",
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    requestId: input.requestId,
    ip: input.ip,
    metadata: scrubMetadata(input.metadata),
  });
  logger.info(
    {
      auditAction: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      actorRole: input.actorRole,
      requestId: input.requestId,
    },
    "Audit event recorded",
  );
  return doc;
}
