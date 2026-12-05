/**
 * Pure app-lock timing rules (no Capacitor imports, so it is unit-testable).
 * The lock is a UI layer only; it never touches the sign-in session.
 */
export const LOCK_AFTER_MS = 60_000;
/** A flow that never finishes can't keep the lock off forever. */
export const SUSPEND_EXPIRY_MS = 10 * 60_000;

export type SuspendReason = "purchase" | "restore" | "google" | "share" | "biometric";

export type LockState = {
  enabled: boolean;
  locked: boolean;
  backgroundedAt: number | null;
  suspensions: Map<SuspendReason, number>;
};

export function initialLockState(enabled: boolean): LockState {
  // Opening the app with the lock on always starts locked.
  return { enabled, locked: enabled, backgroundedAt: null, suspensions: new Map() };
}

export function isSuspended(s: LockState, now: number): boolean {
  for (const [reason, at] of s.suspensions) {
    if (now - at < SUSPEND_EXPIRY_MS) return true;
    s.suspensions.delete(reason);
  }
  return false;
}

export function suspend(s: LockState, reason: SuspendReason, now: number): void {
  s.suspensions.set(reason, now);
  s.backgroundedAt = null;
}

export function resume(s: LockState, reason: SuspendReason): void {
  s.suspensions.delete(reason);
  // Time spent inside the flow never counts toward the lock.
  s.backgroundedAt = null;
}

/** App fully entered the background (not a brief inactive moment). */
export function onBackground(s: LockState, now: number): void {
  if (!s.enabled || s.locked || isSuspended(s, now)) return;
  s.backgroundedAt = now;
}

/** App came back to the foreground; returns whether it is now locked. */
export function onForeground(s: LockState, now: number): boolean {
  const since = s.backgroundedAt;
  s.backgroundedAt = null;
  if (s.enabled && !s.locked && since !== null && !isSuspended(s, now) && now - since > LOCK_AFTER_MS) {
    s.locked = true;
  }
  return s.locked;
}

export type BiometryKind = "face" | "touch" | "fingerprint" | "other";

/** Values follow the plugin's BiometryType enum. */
export function biometryKind(type: number): BiometryKind {
  if (type === 2) return "face";
  if (type === 1) return "touch";
  if (type === 3) return "fingerprint";
  return "other";
}

export function lockToggleLabel(kind: BiometryKind, platform: string): string {
  if (kind === "face") return platform === "ios" ? "Lock with Face ID" : "Lock with face unlock";
  if (kind === "touch") return "Lock with Touch ID";
  if (kind === "fingerprint") return "Lock with fingerprint";
  return "Lock with Face ID / fingerprint";
}
