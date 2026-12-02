"use client";

import { useEffect, useRef, useState } from "react";
import { Video, PhoneOff } from "lucide-react";

export interface ChatMessage {
  id: number;
  mine: boolean;
  text: string;
}

export default function ChatPanel({
  messages,
  connected,
  videoBusy,
  onSend,
  onStartVideo,
  onEnd,
}: {
  messages: ChatMessage[];
  connected: boolean;
  videoBusy: boolean;
  onSend: (text: string) => void;
  onStartVideo: () => void;
  onEnd: () => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !connected) return;
    onSend(text);
    setDraft("");
  }

  return (
    <aside className="absolute inset-y-0 right-0 z-20 flex w-full max-w-md flex-col border-l border-white/10 bg-zinc-950 text-zinc-100 shadow-2xl shadow-black/40">
      <header className="flex items-center justify-between border-b border-white/10 bg-zinc-900/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/10 text-lg">
            <span aria-hidden="true">✳</span>
          </div>
          <div>
            <p className="font-semibold tracking-tight">Stranger</p>
            <div className="mt-1 flex items-center gap-1.5">
              <span
                className={`size-1.5 rounded-full ${
                  connected ? "bg-emerald-400" : "animate-pulse bg-amber-400"
                }`}
              />
              <p className="text-xs text-zinc-400" aria-live="polite">
                {connected ? "Connected" : "Connecting…"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStartVideo}
            disabled={!connected || videoBusy}
            aria-label="Start video call"
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-zinc-300 transition hover:border-emerald-400/30 hover:bg-emerald-400/10 hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Video size={16} aria-hidden="true" />
            Video
          </button>

          <button
            type="button"
            onClick={onEnd}
            className="flex items-center gap-2 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm font-medium text-red-300 transition hover:bg-red-400/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400"
          >
            <PhoneOff size={16} aria-hidden="true" />
            End
          </button>
        </div>
      </header>

      <div
        className="flex-1 space-y-4 overflow-y-auto px-4 py-5"
        aria-label="Chat messages"
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 && (
          <div className="mx-auto mt-16 max-w-xs text-center">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-xl">
              <span aria-hidden="true">✉</span>
            </div>
            <p className="text-sm font-medium text-zinc-300">
              Your conversation starts here
            </p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">
              Say hello and get to know someone new. Messages are peer-to-peer
              and never stored.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.mine ? "justify-end" : "justify-start"}`}
          >
            <span
              className={`max-w-[85%] break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.mine
                  ? "rounded-br-md bg-emerald-400 text-zinc-950"
                  : "rounded-bl-md border border-white/5 bg-zinc-800 text-zinc-100"
              }`}
            >
              {m.text}
            </span>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={submit}
        className="border-t border-white/10 bg-zinc-900/50 p-4"
      >
        <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900 p-1.5 transition focus-within:border-emerald-400/40 focus-within:ring-1 focus-within:ring-emerald-400/20">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={connected ? "Write a message…" : "Connecting…"}
            disabled={!connected}
            aria-label="Write a message"
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!connected || !draft.trim()}
            className="rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Send
          </button>
        </div>
        <p className="mt-3 text-center text-[11px] text-zinc-600">
          Anonymous conversation · No messages stored
        </p>
      </form>
    </aside>
  );
}
