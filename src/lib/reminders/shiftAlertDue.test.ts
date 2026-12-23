import { describe, expect, it } from "vitest";
import { alertState, alertWindow, ALERT_GRACE_MS } from "./shiftAlertDue";

const now = new Date("2026-12-24T01:00:00Z");

describe("shift alerts: no catch-up for the past", () => {
  it("sends an alert that is due now", () => {
    expect(alertState("2026-12-24T00:59:30Z", now)).toBe("send");
    expect(alertState(now, now)).toBe("send");
  });
  it("does not send an alert for a shift weeks ago", () => {
    expect(alertState("2026-11-11T00:50:00Z", now)).toBe("expired");
  });
  it("expires anything more than 15 minutes late", () => {
    expect(alertState("2026-12-24T00:45:00Z", now)).toBe("send");
    expect(alertState("2026-12-24T00:44:59Z", now)).toBe("expired");
  });
  it("leaves future alerts alone", () => {
    expect(alertState("2026-12-24T01:00:01Z", now)).toBe("not_due");
  });
  it("query window matches the rule", () => {
    const w = alertWindow(now);
    expect(new Date(w.nowIso).getTime() - new Date(w.staleBeforeIso).getTime()).toBe(ALERT_GRACE_MS);
  });
});
