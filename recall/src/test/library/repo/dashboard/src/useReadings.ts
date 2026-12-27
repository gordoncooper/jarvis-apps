import { useEffect, useRef, useState } from "react";
import type { Point } from "./chart.js";

interface State {
  points: Point[];
  status: "loading" | "live" | "reconnecting" | "failed";
  error?: string;
}

/** After this long without an event or a comment the stream is dead, whatever the browser believes. */
const SILENCE_LIMIT_MS = 45_000;
const BASE = "/api/v3";

export function useReadings(channel: string, hours: number): State {
  const [state, setState] = useState<State>({ points: [], status: "loading" });
  const lastHeard = useRef(Date.now());

  useEffect(() => {
    const aborter = new AbortController();
    let source: EventSource | undefined;
    let watchdog: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      source?.close();
      source = new EventSource(`${BASE}/stream?channel=${encodeURIComponent(channel)}`);
      source.addEventListener("reading", (event) => {
        lastHeard.current = Date.now();
        const { at, value } = JSON.parse((event as MessageEvent<string>).data) as { at: number; value: number };
        setState((s) => ({ status: "live", points: appendPoint(s.points, at, value, hours) }));
      });
      source.addEventListener("open", () => (lastHeard.current = Date.now()));
      source.addEventListener("error", () => setState((s) => ({ ...s, status: "reconnecting" })));
    };

    async function load() {
      const from = new Date(Date.now() - hours * 3_600_000).toISOString();
      const res = await fetch(`${BASE}/channels/${encodeURIComponent(channel)}/readings?from=${from}&time=ms`, {
        signal: aborter.signal,
      });
      const body = await res.json();
      if (!res.ok) return setState({ points: [], status: "failed", error: body.error.message });
      setState({ points: body.readings, status: "live" });
      connect();
      watchdog = setInterval(() => {
        if (Date.now() - lastHeard.current > SILENCE_LIMIT_MS) {
          lastHeard.current = Date.now();
          connect();
        }
      }, 5000);
    }

    load().catch((err: unknown) => {
      if (!aborter.signal.aborted) setState({ points: [], status: "failed", error: String(err) });
    });
    return () => {
      aborter.abort();
      source?.close();
      clearInterval(watchdog);
    };
  }, [channel, hours]);

  return state;
}

/** Joins the reading to the step it belongs to, and lets go of what has moved off the left edge. */
export function appendPoint(points: Point[], at: number, value: number, hours: number): Point[] {
  const oldest = at - hours * 3_600_000;
  const last = points.at(-1);
  const minute = Math.floor(at / 60_000) * 60_000;
  const next = last && last.at === minute
    ? [...points.slice(0, -1), { at: minute, min: Math.min(last.min, value), max: Math.max(last.max, value), mean: (last.mean + value) / 2 }]
    : [...points, { at: minute, min: value, max: value, mean: value }];
  const start = next.findIndex((p) => p.at >= oldest);
  return start > 0 ? next.slice(start) : next;
}
