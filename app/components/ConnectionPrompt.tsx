"use client";

// Reusable prompt for incoming connection and video requests.
export default function ConnectionPrompt({
  title,
  subtitle,
  acceptLabel,
  declineLabel,
  onAccept,
  onDecline,
}: {
  title: string;
  subtitle?: string;
  acceptLabel: string;
  declineLabel: string;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-zinc-950/75 p-6 backdrop-blur-sm"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="connection-prompt-title"
        aria-describedby={
          subtitle ? "connection-prompt-description" : undefined
        }
        className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/95 p-7 text-center text-zinc-100 shadow-2xl shadow-black/40"
      >
        <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/10">
          <span className="text-2xl" aria-hidden="true">
            ✳
          </span>
        </div>

        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
          Pulse connection
        </p>

        <h2
          id="connection-prompt-title"
          className="text-xl font-semibold tracking-tight"
        >
          {title}
        </h2>

        {subtitle && (
          <p
            id="connection-prompt-description"
            className="mt-2 text-sm leading-relaxed text-zinc-400"
          >
            {subtitle}
          </p>
        )}

        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onDecline}
            className="flex-1 rounded-xl border border-white/10 bg-white/5 px-5 py-3 text-sm font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400"
          >
            {declineLabel}
          </button>

          <button
            type="button"
            onClick={onAccept}
            className="flex-1 rounded-xl bg-emerald-400 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            {acceptLabel}
          </button>
        </div>

        <p className="mt-5 text-xs text-zinc-500">
          Connect anonymously. Leave whenever you want.
        </p>
      </section>
    </div>
  );
}
