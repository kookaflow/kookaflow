import { useSyncExternalStore } from "react";
import { format } from "date-fns";

export type TimeFormat = "12h" | "24h";

/** 24-hour unless the person chose 12-hour themselves in More. */
export function effectiveTimeFormat(value: string | null | undefined, chosen: boolean | null | undefined): TimeFormat {
  return chosen && value === "12h" ? "12h" : "24h";
}

let current: TimeFormat = "24h";
const listeners = new Set<() => void>();

export function setTimeFormat(f: TimeFormat) {
  if (f === current) return;
  current = f;
  listeners.forEach((l) => l());
}
export function getTimeFormat(): TimeFormat {
  return current;
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** Re-renders the caller when the time format changes. */
export function useTimeFormat(): TimeFormat {
  return useSyncExternalStore(subscribe, getTimeFormat, () => "24h" as TimeFormat);
}

/** "22:30" or "10:30 PM". */
export function fmtTime(d: Date, f: TimeFormat = current): string {
  return format(d, f === "12h" ? "h:mm a" : "HH:mm");
}
/** For narrow chips: "22:30" or "10:30pm". */
export function fmtTimeCompact(d: Date, f: TimeFormat = current): string {
  return f === "12h" ? format(d, "h:mma").toLowerCase() : format(d, "HH:mm");
}
/** Formats a stored clock value such as "22:30:00". */
export function fmtClock(hhmm: string, f: TimeFormat = current): string {
  const [h, m] = hhmm.split(":").map(Number);
  return fmtTime(new Date(2000, 0, 1, h || 0, m || 0), f);
}
/** "All day" when a shift type has no times, otherwise its range. */
export function clockRange(start?: string | null, end?: string | null, f: TimeFormat = current): string {
  if (!start || !end) return "All day";
  return `${fmtClock(start, f)} – ${fmtClock(end, f)}`;
}
