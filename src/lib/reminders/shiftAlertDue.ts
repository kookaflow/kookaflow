/**
 * Which queued shift alerts may still be sent.
 * An alert is only useful close to its time: once it is more than
 * ALERT_GRACE_MS late it is expired instead of sent, so an outage of the
 * scheduler never produces a burst of catch-up alerts for past shifts.
 */
export const ALERT_GRACE_MS = 15 * 60_000;

export type AlertState = "not_due" | "send" | "expired";

export function alertState(fireAt: string | Date, now: Date): AlertState {
  const fire = new Date(fireAt).getTime();
  const t = now.getTime();
  if (fire > t) return "not_due";
  if (t - fire > ALERT_GRACE_MS) return "expired";
  return "send";
}

/** ISO bounds for the database query: send within [staleBefore, now]. */
export function alertWindow(now: Date) {
  return {
    nowIso: now.toISOString(),
    staleBeforeIso: new Date(now.getTime() - ALERT_GRACE_MS).toISOString(),
  };
}
