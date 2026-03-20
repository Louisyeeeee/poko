import { getLiveStatusSnapshot, subscribeToLiveStatus } from "@/lib/openclaw";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HEARTBEAT_INTERVAL_MS = 15 * 1000;

function encodeSseChunk(value: string) {
  return new TextEncoder().encode(value);
}

export async function GET(request: Request) {
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;

      const write = (value: string) => {
        if (closed) return;
        controller.enqueue(encodeSseChunk(value));
      };

      const sendSnapshot = (snapshot: Awaited<ReturnType<typeof getLiveStatusSnapshot>>) => {
        write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
      };

      write("retry: 1000\n\n");

      const initialSnapshot = await getLiveStatusSnapshot();
      sendSnapshot(initialSnapshot);

      const unsubscribe = subscribeToLiveStatus((snapshot) => {
        sendSnapshot(snapshot);
      });

      const heartbeat = setInterval(() => {
        write(`: keepalive ${Date.now()}\n\n`);
      }, HEARTBEAT_INTERVAL_MS);

      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        controller.close();
      };

      request.signal.addEventListener("abort", close, { once: true });
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
}
