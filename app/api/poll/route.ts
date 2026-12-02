import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { STALE_MS, SIGNAL_TTL_MS } from "@/lib/presence";
import { getSessionId } from "@/lib/session";
import type { PollResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const id = getSessionId(request);

  if (!id) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const staleCutoff = new Date(now - STALE_MS);
  const signalCutoff = new Date(now - SIGNAL_TTL_MS);

  // Refresh the current user's heartbeat.
  await prisma.presence.updateMany({
    where: { id },
    data: { lastSeen: new Date(now) },
  });

  // Find users who have stopped sending heartbeats.
  const staleUsers = await prisma.presence.findMany({
    where: { lastSeen: { lt: staleCutoff } },
    select: { id: true },
  });

  const staleIds = staleUsers.map((user) => user.id);

  if (staleIds.length > 0) {
    // Find connections involving stale users.
    const staleConnections = await prisma.connection.findMany({
      where: {
        OR: [
          { initiatorId: { in: staleIds } },
          { recipientId: { in: staleIds } },
        ],
      },
      select: {
        initiatorId: true,
        recipientId: true,
      },
    });

    // Identify remaining peers affected by stale connections.
    const peerIds = [
      ...new Set(
        staleConnections
          .flatMap((connection) => [
            connection.initiatorId,
            connection.recipientId,
          ])
          .filter((peerId) => !staleIds.includes(peerId)),
      ),
    ];

    // Remove stale connections.
    await prisma.connection.deleteMany({
      where: {
        OR: [
          { initiatorId: { in: staleIds } },
          { recipientId: { in: staleIds } },
        ],
      },
    });

    // Release only peers affected by stale connections.
    if (peerIds.length > 0) {
      await prisma.presence.updateMany({
        where: { id: { in: peerIds } },
        data: { busy: false },
      });
    }

    // Remove existing signals involving stale users.
    await prisma.signal.deleteMany({
      where: {
        OR: [{ fromId: { in: staleIds } }, { toId: { in: staleIds } }],
      },
    });

    // Notify remaining peers that their connection has ended.
    if (peerIds.length > 0) {
      const notifications = staleConnections.flatMap((connection) => {
        const staleId = staleIds.includes(connection.initiatorId)
          ? connection.initiatorId
          : connection.recipientId;

        const peerId =
          connection.initiatorId === staleId
            ? connection.recipientId
            : connection.initiatorId;

        if (staleIds.includes(peerId)) {
          return [];
        }

        return [
          {
            fromId: staleId,
            toId: peerId,
            type: "end",
          },
        ];
      });

      if (notifications.length > 0) {
        await prisma.signal.createMany({
          data: notifications,
        });
      }
    }

    // Remove stale presence records.
    await prisma.presence.deleteMany({
      where: { id: { in: staleIds } },
    });
  }

  // Remove expired signals.
  await prisma.signal.deleteMany({
    where: { createdAt: { lt: signalCutoff } },
  });

  // Fetch active peers, excluding the current user.
  const peers = await prisma.presence.findMany({
    where: {
      id: { not: id },
      lastSeen: { gte: staleCutoff },
    },
    select: {
      id: true,
      lat: true,
      lng: true,
      busy: true,
    },
  });

  // Fetch the current user's incoming signals.
  const inbox = await prisma.signal.findMany({
    where: { toId: id },
    orderBy: { createdAt: "asc" },
  });

  // Remove delivered signals from the mailbox.
  if (inbox.length > 0) {
    await prisma.signal.deleteMany({
      where: {
        id: { in: inbox.map((signal) => signal.id) },
      },
    });
  }

  const response: PollResponse = {
    peers: peers.map((peer) => ({
      id: peer.id,
      lat: peer.lat,
      lng: peer.lng,
      busy: peer.busy,
    })),
    signals: inbox.map((signal) => ({
      id: signal.id,
      fromId: signal.fromId,
      toId: signal.toId,
      type: signal.type as PollResponse["signals"][number]["type"],
      payload: signal.payload,
      createdAt: signal.createdAt.toISOString(),
    })),
  };

  return Response.json(response);
}
