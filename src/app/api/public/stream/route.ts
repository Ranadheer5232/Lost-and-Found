import { NextRequest } from "next/server";
import { notificationBus } from "@/server/providers/notification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const encoder = new TextEncoder();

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

      sendEvent("connected", { timestamp: new Date().toISOString() });

      const onBoardUpdate = (payload: unknown) => {
        sendEvent("board-update", payload);
      };

      notificationBus.on("board:update", onBoardUpdate);
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 20000);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        notificationBus.off("board:update", onBoardUpdate);
        try {
          controller.close();
        } catch {
          // closed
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
