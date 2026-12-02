import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionId } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const id = getSessionId(request);

  if (!id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const connections = await prisma.connection.findMany({
    where: {
      OR: [{ initiatorId: id }, { recipientId: id }],
    },
    select: {
      initiatorId: true,
      recipientId: true,
    },
  });

  const peerIds = connections.map((connection) =>
    connection.initiatorId === id
      ? connection.recipientId
      : connection.initiatorId,
  );

  if (peerIds.length > 0) {
    await prisma.signal.createMany({
      data: peerIds.map((peerId) => ({
        fromId: id,
        toId: peerId,
        type: "end",
      })),
    });
  }

  await prisma.connection.deleteMany({
    where: {
      OR: [{ initiatorId: id }, { recipientId: id }],
    },
  });

  await prisma.presence.updateMany({
    where: { id: { in: peerIds } },
    data: { busy: false },
  });

  await prisma.signal.deleteMany({
    where: {
      OR: [{ toId: id }, { fromId: id }],
    },
  });

  await prisma.presence.deleteMany({
    where: { id },
  });

  return Response.json({ ok: true });
}
