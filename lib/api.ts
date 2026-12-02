import type { PollResponse, SignalType } from "@/lib/types";

// Create or reuse the server-managed session cookie.
export async function createSession(): Promise<void> {
  const res = await fetch("/api/session", {
    method: "POST",
  });

  if (!res.ok) {
    throw new Error(`session creation failed: ${res.status}`);
  }
}

export async function join(lat: number, lng: number): Promise<void> {
  const res = await fetch("/api/join", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lat, lng }),
  });

  if (!res.ok) {
    throw new Error(`join failed: ${res.status}`);
  }
}

export async function poll(): Promise<PollResponse> {
  const res = await fetch("/api/poll", {
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`poll failed: ${res.status}`);
  }

  return res.json();
}

export async function sendSignal(
  toId: string,
  type: SignalType,
  payload?: string,
): Promise<void> {
  const res = await fetch("/api/signal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ toId, type, payload }),
  });

  if (!res.ok) {
    let detail = "";

    try {
      const data = await res.json();
      detail = data.error ?? "";
    } catch {
      detail = await res.text().catch(() => "");
    }

    throw new Error(
      `signal failed: ${res.status}${detail ? ` - ${detail}` : ""}`,
    );
  }
}

// Fire-and-forget leave that survives the tab closing.
export function leave(): void {
  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    navigator.sendBeacon(
      "/api/leave",
      new Blob([], {
        type: "application/json",
      }),
    );
  } else {
    void fetch("/api/leave", {
      method: "POST",
      keepalive: true,
    });
  }
}
