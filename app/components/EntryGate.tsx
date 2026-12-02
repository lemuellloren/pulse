"use client";

import { useState } from "react";

export default function EntryGate({
  onReady,
}: {
  onReady: (lat: number, lng: number) => Promise<void>;
}) {
  const [status, setStatus] = useState<"idle" | "locating" | "error">("idle");
  const [error, setError] = useState("");

  async function enter() {
    if (!("geolocation" in navigator)) {
      setStatus("error");
      setError("Your browser doesn't support location access.");
      return;
    }

    setStatus("locating");
    setError("");

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await onReady(pos.coords.latitude, pos.coords.longitude);
        } catch {
          setStatus("error");
          setError("Couldn't enter Pulse. Please try again.");
        }
      },
      (err) => {
        setStatus("error");
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission is required to join the map."
            : "Couldn't get your location. Please try again.",
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 15_000,
        maximumAge: 0,
      },
    );
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-zinc-950 px-6 py-12 text-zinc-100">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-emerald-400/10 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-32 h-96 w-96 rounded-full bg-cyan-400/10 blur-[120px]" />

      <section className="relative z-10 w-full max-w-md text-center">
        <div className="mx-auto mb-8 flex h-20 w-20 items-center justify-center rounded-3xl border border-emerald-400/20 bg-emerald-400/10 shadow-lg shadow-emerald-400/5">
          <span className="text-4xl font-bold text-emerald-400">P</span>
        </div>

        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.3em] text-emerald-400">
          Meet beyond boundaries
        </p>

        <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">
          Pulse<span className="text-emerald-400">.</span>
        </h1>

        <p className="mx-auto mt-5 max-w-sm text-base leading-7 text-zinc-400">
          A living map of anonymous strangers. Explore the world, discover who&apos;s
          nearby, and start a conversation.
        </p>

        <button
          onClick={enter}
          disabled={status === "locating"}
          className="mt-10 flex w-full items-center justify-center gap-3 rounded-2xl bg-emerald-400 px-6 py-4 font-semibold text-zinc-950 shadow-lg shadow-emerald-400/10 transition hover:bg-emerald-300 hover:shadow-emerald-400/20 disabled:cursor-wait disabled:opacity-60"
        >
          {status === "locating" && (
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-950/30 border-t-zinc-950" />
          )}
          {status === "locating" ? "Finding your location..." : "Enter Pulse"}
          {status !== "locating" && <span aria-hidden="true">→</span>}
        </button>

        {status === "error" && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300"
          >
            {error}
          </p>
        )}

        <div className="mt-10 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3">
            <p className="text-lg">匿名</p>
            <p className="mt-1 text-xs text-zinc-500">Anonymous</p>
          </div>
          <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3">
            <p className="text-lg">📍</p>
            <p className="mt-1 text-xs text-zinc-500">Approximate</p>
          </div>
          <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3">
            <p className="text-lg">🔒</p>
            <p className="mt-1 text-xs text-zinc-500">Private</p>
          </div>
        </div>

        <p className="mx-auto mt-8 max-w-sm text-xs leading-6 text-zinc-500">
          No sign-up required. Your map location is offset by 1-3 km. Closing
          the tab ends your session.
        </p>
      </section>
    </main>
  );
}
