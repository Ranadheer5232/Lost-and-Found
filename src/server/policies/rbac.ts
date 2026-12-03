import crypto from "crypto";
import type { NextRequest } from "next/server";
import type { UserRole } from "@/lib/constants";
import { createRequestLogger } from "@/lib/logger";
import { auth } from "@/server/auth/auth";
import { connectDB } from "@/server/db/connect";
import { UserModel } from "@/server/models";
import { ForbiddenError, UnauthorizedError, formatErrorResponse } from "./errors";
import {
  assertOwnerOrRole,
  assertRole,
  type AuthenticatedActor,
} from "./guards";
import { getClientIp, stripNoSqlOperators } from "./sanitize";

export { assertOwnerOrRole, assertRole, type AuthenticatedActor };

export async function getSessionActor(): Promise<AuthenticatedActor | null> {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }

  await connectDB();
  const dbUser = await UserModel.findById(session.user.id)
    .select("email name role tokenVersion active forcePasswordReset locale")
    .lean();

  if (!dbUser || !dbUser.active) {
    return null;
  }
  if (dbUser.tokenVersion !== session.user.tokenVersion) {
    return null;
  }

  return {
    id: dbUser._id.toString(),
    email: dbUser.email,
    name: dbUser.name,
    role: dbUser.role,
    tokenVersion: dbUser.tokenVersion,
    forcePasswordReset: dbUser.forcePasswordReset,
    locale: dbUser.locale,
  };
}

export async function requireAuth(): Promise<AuthenticatedActor> {
  const actor = await getSessionActor();
  if (!actor) {
    throw new UnauthorizedError("Authentication required");
  }
  return actor;
}

export async function requireRole(allowedRoles: readonly UserRole[]): Promise<AuthenticatedActor> {
  const actor = await requireAuth();
  if (!allowedRoles.includes(actor.role)) {
    throw new ForbiddenError(
      `Role '${actor.role}' is not permitted to perform this action`,
    );
  }
  return actor;
}

export interface RequestContext {
  requestId: string;
  ip: string;
  log: ReturnType<typeof createRequestLogger>;
}

export async function parseJsonBody<T = unknown>(req: NextRequest): Promise<T> {
  const raw = await req.json();
  return stripNoSqlOperators(raw) as T;
}

export function withApiHandler(
  handler: (req: NextRequest, ctx: RequestContext) => Promise<Response>,
) {
  return async (req: NextRequest): Promise<Response> => {
    const requestId = req.headers.get("x-request-id") || crypto.randomUUID();
    const ip = getClientIp(req.headers);
    const log = createRequestLogger(requestId, {
      method: req.method,
      path: req.nextUrl.pathname,
      ip,
    });

    try {
      await connectDB();
      const res = await handler(req, { requestId, ip, log });
      res.headers.set("x-request-id", requestId);
      return res;
    } catch (err) {
      const errRes = formatErrorResponse(err, requestId);
      errRes.headers.set("x-request-id", requestId);
      return errRes;
    }
  };
}
