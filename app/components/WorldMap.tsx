"use client";

import { useEffect, useRef, useState } from "react";
import "mapbox-gl/dist/mapbox-gl.css";
import type { Map as MapboxMap, Marker } from "mapbox-gl";
import type { PeerDot } from "@/lib/types";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

function dotColor(id: string): string {
  let hash = 0;

  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }

  return `hsl(${Math.abs(hash) % 360}, 70%, 60%)`;
}

export default function WorldMap({
  peers,
  me,
  onPeerClick,
  canConnect,
  connectionDuration,
  formattedDuration,
}: {
  peers: PeerDot[];
  me: { lat: number; lng: number } | null;
  onPeerClick: (id: string) => void;
  canConnect: boolean;
  connectionDuration: number;
  formattedDuration: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapboxMap | null>(null);
  const markersRef = useRef<Map<string, Marker>>(new Map());
  const meMarkerRef = useRef<Marker | null>(null);

  const [ready, setReady] = useState(false);

  const onPeerClickRef = useRef(onPeerClick);
  const canConnectRef = useRef(canConnect);

  useEffect(() => {
    onPeerClickRef.current = onPeerClick;
    canConnectRef.current = canConnect;
  });

  // Initialize map
  useEffect(() => {
    if (!TOKEN || !containerRef.current) return;

    let cancelled = false;
    const markers = markersRef.current;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;

      if (cancelled || !containerRef.current) return;

      mapboxgl.accessToken = TOKEN;

      const map = new mapboxgl.Map({
        container: containerRef.current,
        style: "mapbox://styles/mapbox/dark-v11",
        center: me ? [me.lng, me.lat] : [0, 20],
        zoom: me ? 4 : 1.4,
        attributionControl: true,
      });

      map.on("load", () => {
        if (!cancelled) setReady(true);
      });

      mapRef.current = map;
    })();

    return () => {
      cancelled = true;

      markers.forEach((marker) => marker.remove());
      markers.clear();

      meMarkerRef.current?.remove();
      meMarkerRef.current = null;

      mapRef.current?.remove();
      mapRef.current = null;

      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update own location marker
  useEffect(() => {
    const map = mapRef.current;

    if (!map || !ready || !me) return;

    let cancelled = false;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;

      if (cancelled) return;

      if (!meMarkerRef.current) {
        const el = document.createElement("div");

        el.className = "pulse-me";
        el.title = "You are here";
        el.innerHTML = `<span class="pulse-me-label">You</span>📍`;

        meMarkerRef.current = new mapboxgl.Marker({
          element: el,
          anchor: "bottom",
        })
          .setLngLat([me.lng, me.lat])
          .addTo(map);
      } else {
        meMarkerRef.current.setLngLat([me.lng, me.lat]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [me, ready]);

  // Update peer markers
  useEffect(() => {
    const map = mapRef.current;

    if (!map || !ready) return;

    let cancelled = false;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;

      if (cancelled) return;

      const markers = markersRef.current;
      const seen = new Set<string>();

      for (const peer of peers) {
        seen.add(peer.id);

        let marker = markers.get(peer.id);

        if (!marker) {
          const el = document.createElement("button");

          el.className = "pulse-dot";
          el.style.background = dotColor(peer.id);
          el.title = "Tap to connect";
          el.setAttribute("aria-label", "Connect to stranger");

          el.addEventListener("click", (event) => {
            event.stopPropagation();

            if (canConnectRef.current) {
              onPeerClickRef.current(peer.id);
            }
          });

          marker = new mapboxgl.Marker({ element: el })
            .setLngLat([peer.lng, peer.lat])
            .addTo(map);

          markers.set(peer.id, marker);
        } else {
          marker.setLngLat([peer.lng, peer.lat]);
        }

        marker.getElement().style.opacity = peer.busy ? "0.35" : "1";

        marker.getElement().style.cursor = peer.busy
          ? "not-allowed"
          : "pointer";

        marker
          .getElement()
          .setAttribute(
            "aria-label",
            peer.busy ? "Stranger is busy" : "Available stranger",
          );
      }

      for (const [id, marker] of markers) {
        if (!seen.has(id)) {
          marker.remove();
          markers.delete(id);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [peers, ready]);

  const availableCount = peers.filter((peer) => !peer.busy).length;
  const busyCount = peers.length - availableCount;

  return (
    <div className="absolute inset-0 bg-zinc-950">
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {!TOKEN && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center">
          <p className="max-w-md rounded-2xl border border-white/10 bg-zinc-900 p-5 text-sm text-zinc-200 shadow-xl">
            Set{" "}
            <code className="text-emerald-400">NEXT_PUBLIC_MAPBOX_TOKEN</code>{" "}
            in <code>.env</code> to load the map.
          </p>
        </div>
      )}

      {/* Top branding */}
      <header className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-3 rounded-2xl border border-white/10 bg-zinc-950/85 px-4 py-3 shadow-xl backdrop-blur-xl sm:left-6 sm:top-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400/15 text-lg font-bold text-emerald-400">
          P
        </div>

        <div>
          <h1 className="text-lg font-bold tracking-tight text-white">
            Pulse<span className="text-emerald-400">.</span>
          </h1>

          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-500">
            Meet beyond boundaries
          </p>
        </div>
      </header>

      {/* Online status + connection timer */}
      <div className="absolute bottom-5 left-4 z-10 flex items-center gap-4 rounded-2xl border border-white/10 bg-zinc-950/90 px-4 py-3 shadow-xl backdrop-blur-xl sm:bottom-6 sm:left-6">
        <div className="flex items-center gap-3">
          <div className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
          </div>

          <div>
            <p className="text-sm font-semibold text-white">
              {peers.length} online
            </p>

            <p className="text-[11px] text-zinc-500">
              {availableCount} available · {busyCount} busy
            </p>
          </div>
        </div>

        {connectionDuration > 0 && (
          <>
            <div className="h-8 w-px bg-white/10" />

            <div className="flex items-center gap-2">
              <span className="text-emerald-400">◷</span>

              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Connected
                </p>

                <p className="font-mono text-sm font-semibold tabular-nums text-emerald-400">
                  {formattedDuration}
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Map legend */}
      <div className="absolute bottom-5 right-4 z-10 rounded-2xl border border-white/10 bg-zinc-950/90 p-3 shadow-xl backdrop-blur-xl sm:bottom-6 sm:right-6">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Map legend
        </p>

        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            Available
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-500 opacity-50" />
            Busy
          </div>

          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <span className="text-sm">📍</span>
            Your location
          </div>
        </div>
      </div>

      {/* Connection notice */}
      {!canConnect && (
        <div className="absolute left-1/2 top-6 z-10 -translate-x-1/2 rounded-full border border-amber-400/20 bg-zinc-950/90 px-4 py-2 text-xs font-medium text-amber-300 shadow-lg backdrop-blur-xl">
          Finish your current connection first
        </div>
      )}
    </div>
  );
}
