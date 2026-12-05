import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { authenticate, getBiometryInfo, isAppLockPlatform, setAppLockEnabled, useAppLock } from "@/lib/appLock";

/** Native-only; hidden when the device has no biometrics or passcode. */
export function AppLockToggle() {
  const lock = useAppLock();
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isAppLockPlatform()) return;
    void getBiometryInfo().then((i) => setLabel(i.available ? i.label : null));
  }, []);
  if (!label) return null;
  const change = async (on: boolean) => {
    setBusy(true);
    try {
      if (on && !(await authenticate("Confirm to turn on app lock"))) return;
      await setAppLockEnabled(on);
    } catch {
      toast.error("Couldn't change app lock — please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <div className="min-w-0">
        <Label htmlFor="app-lock">{label}</Label>
        <p className="text-xs text-muted-foreground">Ask to unlock when you open the app or return after a minute away.</p>
      </div>
      <Switch id="app-lock" checked={lock.enabled} disabled={busy} onCheckedChange={change} />
    </div>
  );
}
