import { useSyncExternalStore } from "react";
import {
  initialLockState,
  onBackground,
  onForeground,
  resume,
  suspend,
  type SuspendReason,
  biometryKind,
  lockToggleLabel,
} from "@/lib/appLockState";

const PREF_KEY = "app_lock_enabled";
let state = initialLockState(false);
let ready = false;
const listeners = new Set<() => void>();
let snapshot = { ready, enabled: false, locked: false };

function emit() {
  snapshot = { ready, enabled: state.enabled, locked: state.locked };
  listeners.forEach((l) => l());
}

export function isAppLockPlatform(): boolean {
  if (import.meta.env.VITE_IS_MOBILE_BUILD !== true || typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

async function prefs() {
  return import("@capacitor/preferences");
}
async function bio() {
  return import("@capgo/capacitor-native-biometric");
}

export function suspendAppLock(reason: SuspendReason) {
  suspend(state, reason, Date.now());
}
export function resumeAppLock(reason: SuspendReason) {
  resume(state, reason);
}

/** Run a flow (purchase, share, …) without the lock kicking in meanwhile. */
export async function withAppLockSuspended<T>(reason: SuspendReason, fn: () => Promise<T>): Promise<T> {
  suspendAppLock(reason);
  try {
    return await fn();
  } finally {
    resumeAppLock(reason);
  }
}

export type BiometryInfo = { available: boolean; label: string };

export async function getBiometryInfo(): Promise<BiometryInfo> {
  if (!isAppLockPlatform()) return { available: false, label: "" };
  try {
    const mod = await bio();
    const { Capacitor } = await import("@capacitor/core");
    const r = await mod.NativeBiometric.isAvailable({ useFallback: true });
    return {
      available: r.isAvailable === true,
      label: lockToggleLabel(biometryKind(r.biometryType), Capacitor.getPlatform()),
    };
  } catch (e) {
    console.warn("[app-lock] availability check failed", e);
    return { available: false, label: "" };
  }
}

/** Ask for biometrics (device passcode allowed). Resolves true on success. */
export async function authenticate(reason: string): Promise<boolean> {
  return withAppLockSuspended("biometric", async () => {
    try {
      const mod = await bio();
      await mod.NativeBiometric.verifyIdentity({
        reason,
        title: "Unlock Kookaflow",
        subtitle: reason,
        useFallback: true,
        fallbackTitle: "Use passcode",
      });
      return true;
    } catch {
      return false;
    }
  });
}

let started = false;
/** Load the saved setting and listen for background/foreground. Native only. */
export async function startAppLock(): Promise<void> {
  if (started) return;
  started = true;
  if (!isAppLockPlatform()) {
    ready = true;
    emit();
    return;
  }
  try {
    const mod = await prefs();
    const { value } = await mod.Preferences.get({ key: PREF_KEY });
    state = initialLockState(value === "true");
  } catch (e) {
    console.warn("[app-lock] could not read setting", e);
  }
  ready = true;
  emit();
  try {
    const { App } = await import("@capacitor/app");
    // pause/resume fire only for a full background, never for brief inactivity.
    await App.addListener("pause", () => onBackground(state, Date.now()));
    await App.addListener("resume", () => {
      const was = state.locked;
      if (onForeground(state, Date.now()) && !was) emit();
    });
  } catch (e) {
    console.warn("[app-lock] listener setup failed", e);
  }
}

export async function setAppLockEnabled(on: boolean): Promise<void> {
  const mod = await prefs();
  if (on) await mod.Preferences.set({ key: PREF_KEY, value: "true" });
  else await mod.Preferences.remove({ key: PREF_KEY });
  state.enabled = on;
  state.locked = false;
  emit();
}

export function unlockApp() {
  state.locked = false;
  emit();
}

/** Turn the lock off; called on sign-out and account deletion. */
export async function clearAppLock(): Promise<void> {
  if (!isAppLockPlatform()) return;
  try {
    await setAppLockEnabled(false);
  } catch (e) {
    console.warn("[app-lock] clear failed", e);
  }
}

export function useAppLock() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => snapshot,
  );
}
