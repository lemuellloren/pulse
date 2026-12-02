"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, LoaderCircle, Video, X } from "lucide-react";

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
  const [connectionDuration, setConnectionDuration] = useState(0);
  const connectionStartedAt = useRef<number | null>(null);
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
  const noticeTimer = useRef<number | null>(null);

  function showNotice(text: string) {
    setNotice(text);

    if (noticeTimer.current) {
      clearTimeout(noticeTimer.current);
    }

    noticeTimer.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimer.current = null;
    }, 3500);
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

    connectionStartedAt.current = null;
    setConnectionDuration(0);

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
          connectionStartedAt.current = Date.now();
          setConnectionDuration(0);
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

  // Update the connection duration while the data channel is open.
  useEffect(() => {
    if (conn.kind !== "connected" || !connectionStartedAt.current) {
      return;
    }

    const updateDuration = () => {
      if (connectionStartedAt.current !== null) {
        setConnectionDuration(
          Math.floor((Date.now() - connectionStartedAt.current) / 1000),
        );
      }
    };

    updateDuration();

    const timer = window.setInterval(updateDuration, 1000);

    return () => window.clearInterval(timer);
  }, [conn.kind]);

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

  useEffect(() => {
    return () => {
      if (requestTimer.current) clearTimeout(requestTimer.current);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, []);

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

  const formattedDuration = [
    Math.floor(connectionDuration / 3600),
    Math.floor((connectionDuration % 3600) / 60),
    connectionDuration % 60,
  ]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");

  return (
    <main className="fixed inset-0 overflow-hidden">
      <WorldMap
        peers={peers}
        me={myLocation}
        onPeerClick={requestConnection}
        canConnect={conn.kind === "idle"}
        connectionDuration={connectionDuration}
        formattedDuration={formattedDuration}
      />

      {/* Notification */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="absolute left-1/2 top-20 z-30 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-in fade-in slide-in-from-top-3 duration-300"
        >
          <div className="flex items-start gap-4 rounded-2xl border border-red-400/20 bg-zinc-900/95 p-4 text-zinc-100 shadow-2xl shadow-black/30 backdrop-blur-xl">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-red-400/20 bg-red-400/10">
              <AlertCircle className="size-5 text-red-400" />
            </div>

            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm font-semibold tracking-tight">
                Connection update
              </p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-400">
                {notice}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setNotice(null);

                if (noticeTimer.current) {
                  clearTimeout(noticeTimer.current);
                  noticeTimer.current = null;
                }
              }}
              aria-label="Dismiss notification"
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      {/* Outgoing connection request */}
      {conn.kind === "requesting" && (
        <div className="absolute left-1/2 top-20 z-30 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-in fade-in slide-in-from-top-3 duration-300">
          <div className="rounded-2xl border border-white/10 bg-zinc-900/95 p-5 text-zinc-100 shadow-2xl shadow-black/30 backdrop-blur-xl">
            <div className="flex items-center gap-4">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10">
                <LoaderCircle className="size-5 animate-spin text-emerald-400" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold tracking-tight">
                  Requesting connection
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Waiting for the stranger to respond...
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={cancelRequest}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
              Cancel request
            </button>
          </div>
        </div>
      )}

      {/* Incoming connection request */}
      {conn.kind === "incoming" && (
        <ConnectionPrompt
          title="A stranger wants to connect"
          acceptLabel="Accept"
          declineLabel="Decline"
          onAccept={acceptIncoming}
          onDecline={declineIncoming}
        />
      )}

      {/* Chat */}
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

      {/* Outgoing video request */}
      {video === "requesting" && (
        <div className="absolute bottom-24 left-1/2 z-30 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-zinc-900/95 p-4 text-zinc-100 shadow-2xl shadow-black/30 backdrop-blur-xl">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10">
              <Video className="size-5 text-emerald-400" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold tracking-tight">
                Video call requested
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Waiting for the stranger to accept...
              </p>
            </div>

            <LoaderCircle className="size-5 shrink-0 animate-spin text-emerald-400" />
          </div>
        </div>
      )}

      {/* Incoming video request */}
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

      {/* Active video call */}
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
