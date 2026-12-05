import { describe, expect, it } from "vitest";
import {
  initialLockState,
  onBackground,
  onForeground,
  resume,
  suspend,
  lockToggleLabel,
  biometryKind,
} from "./appLockState";

const unlocked = () => {
  const s = initialLockState(true);
  s.locked = false;
  return s;
};

describe("app lock timing", () => {
  it("opening the app with the lock on starts locked; off by default stays open", () => {
    expect(initialLockState(true).locked).toBe(true);
    expect(initialLockState(false).locked).toBe(false);
  });
  it("locks only after more than 1 minute in the background", () => {
    const a = unlocked();
    onBackground(a, 0);
    expect(onForeground(a, 59_000)).toBe(false);
    const b = unlocked();
    onBackground(b, 0);
    expect(onForeground(b, 61_000)).toBe(true);
  });
  it("purchase in progress → no lock", () => {
    const s = unlocked();
    suspend(s, "purchase", 0);
    onBackground(s, 0);
    expect(onForeground(s, 120_000)).toBe(false);
    resume(s, "purchase");
    expect(onForeground(s, 130_000)).toBe(false);
  });
  it("Google connect return → no lock, whichever order resume and the link arrive", () => {
    const s = unlocked();
    suspend(s, "google", 0);
    onBackground(s, 1_000);
    resume(s, "google"); // deep link handled first
    expect(onForeground(s, 200_000)).toBe(false);
    const t = unlocked();
    suspend(t, "google", 0);
    onBackground(t, 1_000);
    expect(onForeground(t, 200_000)).toBe(false); // foreground first
    resume(t, "google");
    expect(t.locked).toBe(false);
  });
  it("the biometric prompt doesn't trigger another lock", () => {
    const s = unlocked();
    suspend(s, "biometric", 0);
    onBackground(s, 0);
    expect(onForeground(s, 90_000)).toBe(false);
    resume(s, "biometric");
    expect(s.locked).toBe(false);
  });
  it("a flow that never finishes stops blocking the lock after 10 minutes", () => {
    const s = unlocked();
    suspend(s, "share", 0);
    onBackground(s, 11 * 60_000);
    expect(onForeground(s, 13 * 60_000)).toBe(true);
  });
  it("lock off never locks", () => {
    const s = initialLockState(false);
    onBackground(s, 0);
    expect(onForeground(s, 999_999)).toBe(false);
  });
  it("labels match the device", () => {
    expect(lockToggleLabel(biometryKind(2), "ios")).toBe("Lock with Face ID");
    expect(lockToggleLabel(biometryKind(1), "ios")).toBe("Lock with Touch ID");
    expect(lockToggleLabel(biometryKind(3), "android")).toBe("Lock with fingerprint");
  });
});
