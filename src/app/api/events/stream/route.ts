import { NextRequest } from "next/server";
import { getSessionActor } from "@/server/policies/rbac";
import { notificationBus } from "@/server/providers/notification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await getSessionActor();
  if (!actor) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();
  const channel = `user:${actor.id}`;

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (eventName: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          // stream closed
        }
      };

      sendEvent("connected", { userId: actor.id, timestamp: new Date().toISOString() });

      const onNotification = (payload: unknown) => {
        sendEvent("notification", payload);
      };

      notificationBus.on(channel, onNotification);
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 20000);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        notificationBus.off(channel, onNotification);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
