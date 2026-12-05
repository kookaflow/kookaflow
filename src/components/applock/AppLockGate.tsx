import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import logo from "@/assets/kookaflow-logo.png";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { clearNativeSession } from "@/lib/nativeAuthPersistence";
import { authenticate, clearAppLock, isAppLockPlatform, startAppLock, unlockApp, useAppLock } from "@/lib/appLock";

/** Native-only UI lock over signed-in pages. Never touches the session. */
export function AppLockGate({ children }: { children: ReactNode }) {
  const native = isAppLockPlatform();
  const lock = useAppLock();
  useEffect(() => {
    void startAppLock();
  }, []);
  if (!native) return <>{children}</>;
  if (!lock.ready) return null;
  if (lock.enabled && lock.locked) return <LockScreen />;
  return <>{children}</>;
}

function LockScreen() {
  const navigate = useNavigate();
  const busy = useRef(false);
  const tryUnlock = async () => {
    if (busy.current) return;
    busy.current = true;
    const ok = await authenticate("Unlock to see your calendar");
    busy.current = false;
    if (ok) unlockApp();
  };
  useEffect(() => {
    void tryUnlock();
  }, []);
  const signOut = async () => {
    await clearAppLock();
    await clearNativeSession();
    await supabase.auth.signOut();
    navigate({ to: "/login" });
  };
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-background px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <img src={logo} alt="Kookaflow" className="size-20 rounded-2xl" />
      <p className="text-center text-sm text-muted-foreground">Kookaflow is locked</p>
      <Button size="lg" className="w-full max-w-xs" onClick={tryUnlock}>
        Unlock
      </Button>
      <button type="button" onClick={signOut} className="text-sm text-muted-foreground underline">
        Sign out instead
      </button>
    </div>
  );
}
