export const USER_ROLES = ["MEMBER", "SECURITY", "ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ITEM_TYPES = ["LOST", "FOUND"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const ITEM_STATUSES = [
  "REPORTED",
  "IN_CUSTODY",
  "MATCHED",
  "CLAIMED",
  "RETURNED",
  "AGEING",
  "ELIGIBLE_FOR_DISPOSAL",
  "DISPOSED",
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const PUBLIC_VISIBLE_ITEM_STATUSES = [
  "REPORTED",
  "IN_CUSTODY",
  "MATCHED",
  "AGEING",
] as const satisfies readonly ItemStatus[];

export function isPubliclyVisibleStatus(status: ItemStatus): boolean {
  return (PUBLIC_VISIBLE_ITEM_STATUSES as readonly ItemStatus[]).includes(status);
}

export const CLAIM_STATUSES = [
  "SUBMITTED",
  "VERIFICATION_PASSED",
  "NEEDS_REVIEW",
  "REJECTED",
  "HANDOVER_SCHEDULED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const VERIFICATION_OUTCOMES = ["AUTO_PASSED", "NEEDS_REVIEW", "FAILED"] as const;
export type VerificationOutcome = (typeof VERIFICATION_OUTCOMES)[number];

export const CUSTODY_EVENT_TYPES = [
  "REPORTED_LOST",
  "REPORTED_FOUND",
  "RECEIVED_BY_SECURITY",
  "STORED_AT_LOCATION",
  "CLAIM_SUBMITTED",
  "VERIFIED",
  "CLAIM_REJECTED",
  "HANDOVER_SCHEDULED",
  "HANDOVER_COMPLETED",
  "TRANSFERRED_TO_ADMIN",
  "MARKED_AGEING",
  "MARKED_ELIGIBLE_FOR_DISPOSAL",
  "DISPOSED",
] as const;
export type CustodyEventType = (typeof CUSTODY_EVENT_TYPES)[number];

export const DISPOSAL_DISPOSITIONS = [
  "DONATED",
  "RECYCLED",
  "DESTROYED",
  "HANDED_TO_AUTHORITY",
] as const;
export type DisposalDisposition = (typeof DISPOSAL_DISPOSITIONS)[number];

export const MATCH_STATUSES = ["SUGGESTED", "DISMISSED", "LINKED"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const ANSWER_TOLERANCES = ["EXACT", "FUZZY"] as const;
export type AnswerTolerance = (typeof ANSWER_TOLERANCES)[number];

export const NOTIFICATION_TYPES = [
  "MATCH_FOUND",
  "CLAIM_UPDATE",
  "HANDOVER_OTP",
  "AGEING_WARNING",
  "DISPOSAL_NOTICE",
  "SECURITY_ALERT",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const MAX_CLAIM_ATTEMPTS = 3;
export const MAX_OTP_ATTEMPTS = 5;
export const OTP_EXPIRY_MINUTES = 10;
export const PASSWORD_RESET_EXPIRY_MINUTES = 30;
export const DEFAULT_MATCH_THRESHOLD = 45;
export const DEFAULT_AUTO_PASS_THRESHOLD = 80;
export const DEFAULT_REVIEW_THRESHOLD = 50;
