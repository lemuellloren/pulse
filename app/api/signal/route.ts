import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionId } from "@/lib/session";
import { STALE_MS } from "@/lib/presence";
import type { SignalType } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_TYPES: SignalType[] = [
  "request",
  "accept",
  "decline",
  "offer",
  "answer",
  "ice",
  "end",
];

const MAX_PAYLOAD = 64 * 1024;

export async function POST(request: NextRequest) {
  const fromId = getSessionId(request);

  if (!fromId) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }

  const { toId, type, payload } = body as Record<string, unknown>;

  if (
    typeof toId !== "string" ||
    !/^[a-f0-9]{64}$/i.test(toId) ||
    toId === fromId
  ) {
    return Response.json({ error: "invalid recipient" }, { status: 400 });
  }

  if (typeof type !== "string" || !VALID_TYPES.includes(type as SignalType)) {
    return Response.json({ error: "invalid type" }, { status: 400 });
  }

  if (
    payload !== undefined &&
    payload !== null &&
    (typeof payload !== "string" ||
      new TextEncoder().encode(payload).byteLength > MAX_PAYLOAD)
  ) {
    return Response.json({ error: "invalid payload" }, { status: 400 });
  }

  const signalType = type as SignalType;
  const payloadStr = typeof payload === "string" ? payload : null;

  const result = await prisma.$transaction(
    async (tx) => {
      if (signalType === "request") {
        // Lock the user pair to prevent simultaneous duplicate requests.
        const pairKey = [fromId, toId].sort().join(":");

        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtextextended(${pairKey}, 0))
        `;

        const [sender, target] = await Promise.all([
          tx.presence.findUnique({
            where: { id: fromId },
            select: { busy: true, lastSeen: true },
          }),
          tx.presence.findUnique({
            where: { id: toId },
            select: { busy: true, lastSeen: true },
          }),
        ]);

        const staleCutoff = new Date(Date.now() - STALE_MS);

        if (
          !sender ||
          !target ||
          sender.lastSeen < staleCutoff ||
          target.lastSeen < staleCutoff ||
          sender.busy ||
          target.busy
        ) {
          return {
            status: 409,
            body: { error: "user unavailable" },
          };
        }

        const existing = await tx.connection.findFirst({
          where: {
            OR: [
              { initiatorId: fromId, recipientId: toId },
              { initiatorId: toId, recipientId: fromId },
            ],
          },
        });

        if (existing) {
          return {
            status: 409,
            body: { error: "connection already exists" },
          };
        }

        await tx.connection.create({
          data: {
            initiatorId: fromId,
            recipientId: toId,
            status: "pending",
          },
        });
      } else {
        const target = await tx.presence.findUnique({
          where: { id: toId },
          select: { id: true },
        });

        if (!target) {
          return {
            status: 404,
            body: { error: "recipient unavailable" },
          };
        }

        const connection = await tx.connection.findFirst({
          where: {
            OR: [
              { initiatorId: fromId, recipientId: toId },
              { initiatorId: toId, recipientId: fromId },
            ],
          },
        });

        if (!connection) {
          return {
            status: 403,
            body: { error: "connection not found" },
          };
        }

        const isRecipient =
          connection.initiatorId === toId && connection.recipientId === fromId;

        const isInitiator =
          connection.initiatorId === fromId && connection.recipientId === toId;

        if (signalType === "accept" || signalType === "decline") {
          if (!isRecipient || connection.status !== "pending") {
            return {
              status: 403,
              body: { error: "invalid connection action" },
            };
          }

          if (signalType === "accept") {
            await tx.connection.update({
              where: { id: connection.id },
              data: { status: "active" },
            });

            await tx.presence.updateMany({
              where: { id: { in: [fromId, toId] } },
              data: { busy: true },
            });
          } else {
            await tx.connection.delete({
              where: { id: connection.id },
            });
          }
        } else if (signalType === "end") {
          await tx.connection.delete({
            where: { id: connection.id },
          });

          await tx.presence.updateMany({
            where: { id: { in: [fromId, toId] } },
            data: { busy: false },
          });
        } else {
          if (!isInitiator && !isRecipient) {
            return {
              status: 403,
              body: { error: "not a connection member" },
            };
          }

          if (connection.status !== "active") {
            return {
              status: 409,
              body: { error: "connection not active" },
            };
          }
        }
      }

      // Store the signal in the same transaction as connection changes.
      await tx.signal.create({
        data: {
          fromId,
          toId,
          type: signalType,
          payload: payloadStr,
        },
      });

      return {
        status: 200,
        body: { ok: true },
      };
    },
    {
      maxWait: 10_000,
      timeout: 15_000,
    },
  );

  return Response.json(result.body, { status: result.status });
}
