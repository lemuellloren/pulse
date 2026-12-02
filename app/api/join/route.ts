import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { applyPrivacyOffset, isValidLatLng } from "@/lib/geo";
import { getSessionId } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const id = getSessionId(request);

  if (!id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }

  const { lat, lng } = (body ?? {}) as Record<string, unknown>;

  if (!isValidLatLng(lat, lng)) {
    return Response.json({ error: "invalid coordinates" }, { status: 400 });
  }

  const offset = applyPrivacyOffset(lat as number, lng as number);

  await prisma.$transaction(async (tx) => {
    const connections = await tx.connection.findMany({
      where: {
        OR: [{ initiatorId: id }, { recipientId: id }],
      },
      select: {
        initiatorId: true,
        recipientId: true,
      },
    });

    const peerIds = [
      ...new Set(
        connections.map((connection) =>
          connection.initiatorId === id
            ? connection.recipientId
            : connection.initiatorId,
        ),
      ),
    ];

    await tx.connection.deleteMany({
      where: {
        OR: [{ initiatorId: id }, { recipientId: id }],
      },
    });

    await tx.signal.deleteMany({
      where: {
        OR: [{ fromId: id }, { toId: id }],
      },
    });

    if (peerIds.length > 0) {
      await tx.presence.updateMany({
        where: { id: { in: peerIds } },
        data: { busy: false },
      });

      await tx.signal.createMany({
        data: peerIds.map((peerId) => ({
          fromId: id,
          toId: peerId,
          type: "end",
        })),
      });
    }

    await tx.presence.upsert({
      where: { id },
      create: {
        id,
        lat: offset.lat,
        lng: offset.lng,
        busy: false,
        lastSeen: new Date(),
      },
      update: {
        lat: offset.lat,
        lng: offset.lng,
        busy: false,
        lastSeen: new Date(),
      },
    });
  });

  return Response.json({ ok: true });
}
