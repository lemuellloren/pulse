"use client";

import { useEffect, useRef, useState } from "react";
import EntryGate from "./components/EntryGate";
import WorldMap from "./components/WorldMap";
import ConnectionPrompt from "./components/ConnectionPrompt";
import ChatPanel, { type ChatMessage } from "./components/ChatPanel";
import VideoPanel from "./components/VideoPanel";
import { createSession, join, leave, poll, sendSignal } from "@/lib/api";
import { PeerSession, type DescType, type PeerControl } from "@/lib/webrtc";
import { POLL_INTERVAL_MS } from "@/lib/presence";
import { type PeerDot, type SignalMsg, type SignalType } from "@/lib/types";

type Conn =
  | { kind: "idle" }
  | { kind: "requesting"; peerId: string }
  | { kind: "incoming"; peerId: string }
  | { kind: "connecting"; peerId: string }
  | { kind: "connected"; peerId: string };

type VideoState = "none" | "requesting" | "incoming" | "active";

const REQUEST_TIMEOUT_MS = 30_000;

export default function Home() {
  const [phase, setPhase] = useState<"gate" | "live">("gate");
  const [peers, setPeers] = useState<PeerDot[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [myLocation, setMyLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [conn, _setConn] = useState<Conn>({ kind: "idle" });
  const connRef = useRef<Conn>(conn);

  const setConn = (c: Conn) => {
    connRef.current = c;
    _setConn(c);
  };

  function getCurrentConn(): Conn {
    return connRef.current;
  }

  const [video, _setVideo] = useState<VideoState>("none");
  const videoRef = useRef<VideoState>(video);

  const setVideo = (v: VideoState) => {
    videoRef.current = v;
    _setVideo(v);
  };

  const peerRef = useRef<PeerSession | null>(null);
  const msgId = useRef(0);
  const requestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showNotice(text: string) {
    setNotice(text);
    window.setTimeout(() => setNotice(null), 3500);
  }

  async function sendSignalSafely(
    peerId: string,
    type: SignalType,
    payload?: string,
  ): Promise<boolean> {
    try {
      await sendSignal(peerId, type, payload);
      return true;
    } catch (error) {
      console.warn(`[Signal] ${type} failed:`, error);
      return false;
    }
  }

  function addMessage(mine: boolean, text: string) {
    setMessages((prev) => [...prev, { id: msgId.current++, mine, text }]);
  }

  function teardown(message?: string) {
    if (requestTimer.current) {
      clearTimeout(requestTimer.current);
      requestTimer.current = null;
    }

    peerRef.current?.close();
    peerRef.current = null;

    setLocalStream(null);
    setRemoteStream(null);
    setVideo("none");
    setMessages([]);
    setConn({ kind: "idle" });

    if (message) showNotice(message);
  }

  function startPeer(peerId: string, initiator: boolean) {
    const ps = new PeerSession(initiator, {
      onSignal: (type: DescType, payload: string) => {
        void sendSignalSafely(peerId, type, payload);
      },

      onChat: (text) => addMessage(false, text),

      onControl: (ctrl) => handleControl(ctrl),

      onRemoteStream: (stream) => setRemoteStream(stream),

      onConnectionState: (state) => {
        if (state === "failed" && peerRef.current === ps) {
          teardown("Connection failed (network).");
        }
      },

      onChannelOpen: () => {
        if (peerRef.current === ps) {
          setConn({ kind: "connected", peerId });
        }
      },
    });

    peerRef.current = ps;
  }

  function handleControl(ctrl: PeerControl) {
    const ps = peerRef.current;

    switch (ctrl) {
      case "video-request":
        if (videoRef.current === "none") {
          setVideo("incoming");
        }
        break;

      case "video-accept":
        if (videoRef.current === "requesting" && ps) {
          ps.startVideo()
            .then((stream) => {
              if (peerRef.current !== ps) {
                stream.getTracks().forEach((track) => track.stop());
                return;
              }

              setLocalStream(stream);
              setVideo("active");
            })
            .catch(() => {
              if (peerRef.current !== ps) return;

              setVideo("none");
              ps.sendControl("video-end");
              showNotice("Camera unavailable.");
            });
        }
        break;

      case "video-decline":
        if (videoRef.current === "requesting") {
          setVideo("none");
          showNotice("Video declined.");
        }
        break;

      case "video-end":
        ps?.stopVideo();
        setLocalStream(null);
        setRemoteStream(null);
        setVideo("none");
        break;
    }
  }

  async function requestConnection(peerId: string) {
    if (getCurrentConn().kind !== "idle") return;

    setConn({ kind: "requesting", peerId });

    const sent = await sendSignalSafely(peerId, "request");

    if (!sent) {
      const current = getCurrentConn();

      if (current.kind === "requesting" && current.peerId === peerId) {
        teardown("Unable to send connection request. Please try again.");
      }

      return;
    }

    const current = getCurrentConn();

    if (current.kind !== "requesting" || current.peerId !== peerId) {
      return;
    }

    requestTimer.current = setTimeout(() => {
      const latest = getCurrentConn();

      if (latest.kind === "requesting" && latest.peerId === peerId) {
        void sendSignalSafely(peerId, "end");
        teardown("No answer.");
      }
    }, REQUEST_TIMEOUT_MS);
  }

  function cancelRequest() {
    const current = getCurrentConn();

    if (current.kind === "requesting") {
      void sendSignalSafely(current.peerId, "end");
    }

    teardown();
  }

  async function acceptIncoming() {
    const current = getCurrentConn();

    if (current.kind !== "incoming") return;

    const peerId = current.peerId;
    const accepted = await sendSignalSafely(peerId, "accept");

    if (!accepted) {
      const latest = getCurrentConn();

      if (latest.kind === "incoming" && latest.peerId === peerId) {
        teardown("Unable to accept connection. Please try again.");
      }

      return;
    }

    const latest = getCurrentConn();

    if (latest.kind !== "incoming" || latest.peerId !== peerId) {
      return;
    }

    startPeer(peerId, false);
    setConn({ kind: "connecting", peerId });
  }

  function declineIncoming() {
    const current = getCurrentConn();
    if (current.kind !== "incoming") return;

    const peerId = current.peerId;

    setConn({ kind: "idle" });
    void sendSignalSafely(peerId, "decline");
  }

  function endConnection() {
    const current = getCurrentConn();

    if (current.kind === "connecting" || current.kind === "connected") {
      void sendSignalSafely(current.peerId, "end");
    }

    teardown();
  }

  function startVideoRequest() {
    if (videoRef.current !== "none" || !peerRef.current) return;

    setVideo("requesting");
    peerRef.current.sendControl("video-request");
  }

  function acceptVideo() {
    const ps = peerRef.current;
    if (!ps) return;

    ps.startVideo()
      .then((stream) => {
        if (peerRef.current !== ps) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        setLocalStream(stream);
        ps.sendControl("video-accept");
        setVideo("active");
      })
      .catch(() => {
        if (peerRef.current !== ps) return;

        ps.sendControl("video-decline");
        setVideo("none");
        showNotice("Camera unavailable.");
      });
  }

  function declineVideo() {
    peerRef.current?.sendControl("video-decline");
    setVideo("none");
  }

  function endVideo() {
    const ps = peerRef.current;

    ps?.stopVideo();
    ps?.sendControl("video-end");

    setLocalStream(null);
    setRemoteStream(null);
    setVideo("none");
  }

  function processSignal(sig: SignalMsg) {
    switch (sig.type) {
      case "request": {
        if (getCurrentConn().kind === "idle") {
          setConn({ kind: "incoming", peerId: sig.fromId });
        } else {
          void sendSignalSafely(sig.fromId, "decline");
        }
        break;
      }

      case "accept": {
        const current = getCurrentConn();

        if (current.kind === "requesting" && current.peerId === sig.fromId) {
          if (requestTimer.current) {
            clearTimeout(requestTimer.current);
            requestTimer.current = null;
          }

          startPeer(sig.fromId, true);
          setConn({ kind: "connecting", peerId: sig.fromId });
        }
        break;
      }

      case "decline": {
        const current = getCurrentConn();

        if (current.kind === "requesting" && current.peerId === sig.fromId) {
          if (requestTimer.current) {
            clearTimeout(requestTimer.current);
            requestTimer.current = null;
          }

          teardown("Request declined.");
        }
        break;
      }

      case "offer":
      case "answer":
      case "ice": {
        const current = getCurrentConn();

        const peerId =
          current.kind === "connecting" || current.kind === "connected"
            ? current.peerId
            : null;

        const ps = peerRef.current;

        if (ps && peerId === sig.fromId) {
          void ps
            .handleSignal(sig.type as DescType, sig.payload ?? "")
            .catch((error) => {
              if (peerRef.current === ps) {
                console.warn("[WebRTC] Failed to process signal:", error);
              }
            });
        }
        break;
      }

      case "end": {
        const current = getCurrentConn();

        if (
          (current.kind === "incoming" ||
            current.kind === "connecting" ||
            current.kind === "connected") &&
          current.peerId === sig.fromId
        ) {
          if (current.kind === "incoming") {
            setConn({ kind: "idle" });
          } else {
            teardown("Stranger disconnected.");
          }
        }
        break;
      }
    }
  }

  const processSignalRef = useRef(processSignal);

  useEffect(() => {
    processSignalRef.current = processSignal;
  });

  useEffect(() => {
    if (phase !== "live") return;

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      try {
        const data = await poll();

        if (!active) return;

        setPeers(data.peers);

        for (const signal of data.signals) {
          processSignalRef.current(signal);
        }
      } catch (error) {
        if (active) {
          console.warn("[Poll] Failed:", error);
        }
      }

      if (active) {
        timer = setTimeout(tick, POLL_INTERVAL_MS);
      }
    };

    void tick();

    return () => {
      active = false;

      if (timer) clearTimeout(timer);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "live") return;

    const onLeave = () => leave();

    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);

    return () => {
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [phase]);

  async function handleReady(lat: number, lng: number) {
    await createSession();
    await join(lat, lng);

    setMyLocation({ lat, lng });
    setPhase("live");
  }

  if (phase === "gate") {
    return <EntryGate onReady={handleReady} />;
  }

  const inChat = conn.kind === "connecting" || conn.kind === "connected";

  return (
    <main className="fixed inset-0 overflow-hidden">
      <WorldMap
        peers={peers}
        me={myLocation}
        onPeerClick={requestConnection}
        canConnect={conn.kind === "idle"}
      />

      {notice && (
        <div className="absolute left-1/2 top-20 z-30 -translate-x-1/2 rounded-full bg-zinc-800/90 px-4 py-2 text-sm text-zinc-100 shadow-lg backdrop-blur">
          {notice}
        </div>
      )}

      {conn.kind === "requesting" && (
        <div className="absolute left-1/2 top-20 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full bg-zinc-800/90 px-4 py-2 text-sm text-zinc-100 shadow-lg backdrop-blur">
          <span>Requesting connection…</span>
          <button
            onClick={cancelRequest}
            className="rounded-full bg-zinc-700 px-3 py-1 text-xs hover:bg-zinc-600"
          >
            Cancel
          </button>
        </div>
      )}

      {conn.kind === "incoming" && (
        <ConnectionPrompt
          title="A stranger wants to connect"
          acceptLabel="Accept"
          declineLabel="Decline"
          onAccept={acceptIncoming}
          onDecline={declineIncoming}
        />
      )}

      {inChat && (
        <ChatPanel
          messages={messages}
          connected={conn.kind === "connected"}
          videoBusy={video !== "none"}
          onSend={(text) => {
            peerRef.current?.sendChat(text);
            addMessage(true, text);
          }}
          onStartVideo={startVideoRequest}
          onEnd={endConnection}
        />
      )}

      {video === "requesting" && (
        <div className="absolute bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-full bg-zinc-800/90 px-4 py-2 text-sm text-zinc-100 shadow-lg backdrop-blur">
          Waiting for stranger to accept video…
        </div>
      )}

      {video === "incoming" && (
        <ConnectionPrompt
          title="Start video call?"
          subtitle="The stranger wants to turn on video."
          acceptLabel="Accept"
          declineLabel="Decline"
          onAccept={acceptVideo}
          onDecline={declineVideo}
        />
      )}

      {video === "active" && (
        <VideoPanel
          localStream={localStream}
          remoteStream={remoteStream}
          onEnd={endVideo}
        />
      )}
    </main>
  );
}
