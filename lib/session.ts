
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "pulse_session";

export function getSessionId(request: NextRequest): string | null {
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return null;
  }

  return createHash("sha256").update(token).digest("hex");
}
