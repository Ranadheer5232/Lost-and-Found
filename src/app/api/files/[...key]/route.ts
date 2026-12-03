import { NextRequest, NextResponse } from "next/server";
import { getSessionActor, withApiHandler } from "@/server/policies/rbac";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/policies/errors";
import { getStorageProvider } from "@/server/providers/storage";
import { ItemModel } from "@/server/models";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { key: string[] } },
): Promise<Response> {
  return withApiHandler(async () => {
    const joinedKey = (context.params.key ?? []).join("/");
    if (!joinedKey || joinedKey.includes("..")) {
      throw new NotFoundError("File");
    }

    const isBlurredPublic = joinedKey.startsWith("blurred/");
    if (!isBlurredPublic) {
      const actor = await getSessionActor();
      if (!actor) {
        throw new UnauthorizedError("Sign in required to access full media");
      }

      const isPrivileged = actor.role === "SECURITY" || actor.role === "ADMIN";
      if (
        (joinedKey.startsWith("orig/") ||
          joinedKey.startsWith("signatures/") ||
          joinedKey.startsWith("proofs/")) &&
        !isPrivileged
      ) {
        throw new ForbiddenError("Restricted media");
      }

      if (joinedKey.startsWith("thumb/") && !isPrivileged) {
        const ownsThumb = await ItemModel.exists({
          "images.thumbKey": joinedKey,
          reportedById: actor.id,
        });
        if (!ownsThumb) {
          throw new ForbiddenError("Restricted media");
        }
      }
    }

    const file = await getStorageProvider().getObject(joinedKey);
    if (!file) {
      throw new NotFoundError("File");
    }

    return new NextResponse(new Uint8Array(file.data), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Cache-Control": isBlurredPublic ? "public, max-age=86400" : "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  })(req);
}
