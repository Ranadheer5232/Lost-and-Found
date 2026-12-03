import type { UserRole } from "@/lib/constants";
import { ForbiddenError } from "./errors";

export interface AuthenticatedActor {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  tokenVersion: number;
  forcePasswordReset: boolean;
  locale: "en" | "es";
}

export function assertRole(actor: AuthenticatedActor, allowedRoles: readonly UserRole[]): void {
  if (!allowedRoles.includes(actor.role)) {
    throw new ForbiddenError(
      `Role '${actor.role}' is not permitted to perform this action`,
    );
  }
}

export function assertOwnerOrRole(
  actor: AuthenticatedActor,
  ownerId: string,
  privilegedRoles: readonly UserRole[] = ["SECURITY", "ADMIN"],
): void {
  if (actor.id === ownerId) return;
  if (privilegedRoles.includes(actor.role)) return;
  throw new ForbiddenError("You do not have access to this resource");
}
