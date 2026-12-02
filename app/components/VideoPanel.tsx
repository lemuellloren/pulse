"use client";

import { useEffect, useRef } from "react";
import { PhoneOff, Video } from "lucide-react";

export default function VideoPanel({
  localStream,
  remoteStream,
  onEnd,
}: {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onEnd: () => void;
}) {
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localRef.current && localRef.current.srcObject !== localStream) {
      localRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteRef.current && remoteRef.current.srcObject !== remoteStream) {
      remoteRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  return (
    <section
      className="absolute inset-0 z-30 flex flex-col bg-zinc-950 text-white"
      aria-label="Video call"
    >
      <header className="absolute left-0 right-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10">
            <Video size={18} className="text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold">Pulse Video</p>
            <p className="mt-0.5 text-xs text-zinc-300" aria-live="polite">
              {remoteStream ? "Connected to stranger" : "Connecting video…"}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-300">
          Anonymous call
        </span>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-zinc-900">
        <video
          ref={remoteRef}
          autoPlay
          playsInline
          aria-label="Stranger's video"
          className="absolute inset-0 h-full w-full bg-zinc-900 object-cover"
        />

        {!remoteStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 px-6 text-center">
            <div className="mb-5 flex size-20 items-center justify-center rounded-3xl border border-emerald-400/20 bg-emerald-400/10">
              <Video
                size={32}
                className="text-emerald-400"
                aria-hidden="true"
              />
            </div>
            <p className="text-base font-semibold text-zinc-200">
              Waiting for stranger&apos;s video
            </p>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-zinc-500">
              Your video connection is being established. This may take a
              moment.
            </p>
            <span className="mt-5 size-2 animate-pulse rounded-full bg-emerald-400" />
          </div>
        )}

        <div className="absolute bottom-5 right-5 z-10 h-36 w-28 overflow-hidden rounded-2xl border border-white/20 bg-zinc-800 shadow-2xl sm:bottom-8 sm:right-8 sm:h-48 sm:w-36">
          <video
            ref={localRef}
            autoPlay
            playsInline
            muted
            aria-label="Your video preview"
            className="h-full w-full object-cover"
          />
          {!localStream && (
            <div className="absolute inset-0 flex items-center justify-center px-2 text-center text-xs text-zinc-400">
              Camera unavailable
            </div>
          )}
          <span className="absolute bottom-2 left-2 rounded-md bg-black/50 px-2 py-1 text-[10px] font-medium text-white">
            You
          </span>
        </div>
      </div>

      <footer className="flex items-center justify-center border-t border-white/5 bg-zinc-950 px-5 py-6">
        <button
          type="button"
          onClick={onEnd}
          className="flex items-center gap-2.5 rounded-full bg-red-500 px-8 py-3.5 text-sm font-semibold text-white shadow-lg shadow-red-500/20 transition hover:bg-red-400 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-400"
        >
          <PhoneOff size={17} aria-hidden="true" />
          End video
        </button>
      </footer>
    </section>
  );
}
