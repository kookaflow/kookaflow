import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { effectiveTimeFormat, setTimeFormat } from "@/lib/timeFormat";

export type TimeFormat = "12h" | "24h";

export interface UserSettings {
  week_starts_on: 0 | 1;
  time_format: TimeFormat;
  show_week_numbers: boolean;
  show_public_holidays: boolean;
}

const DEFAULTS: UserSettings = {
  week_starts_on: 1,
  time_format: "24h",
  show_week_numbers: false,
  show_public_holidays: true,
};

/**
 * Lightweight client-side hook that reads/writes the user-level calendar &
 * display preferences directly against Supabase (RLS scopes to current user).
 */
export function useUserSettings() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULTS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        if (!cancelled) setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("user_preferences")
        .select("week_starts_on,time_format,time_format_chosen,show_week_numbers,show_public_holidays")
        .eq("user_id", u.user.id)
        .maybeSingle();
      if (cancelled) return;
      if (data) {
        setSettings({
          week_starts_on: (data.week_starts_on === 0 ? 0 : 1) as 0 | 1,
          time_format: effectiveTimeFormat(data.time_format, data.time_format_chosen),
          show_week_numbers: !!data.show_week_numbers,
          show_public_holidays: data.show_public_holidays ?? true,
        });
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function update(patch: Partial<UserSettings>) {
    setSettings((p) => ({ ...p, ...patch }));
    // Picking a time format records it as the person's own choice.
    const row = patch.time_format ? { ...patch, time_format_chosen: true } : patch;
    if (patch.time_format) setTimeFormat(patch.time_format);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    await supabase
      .from("user_preferences")
      .update(row as never)
      .eq("user_id", u.user.id);
  }

  return { settings, loading, update };
}

/** Loads the signed-in person's time format once so every screen shows times the same way. */
export function useTimeFormatSync() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user.id;
      if (!uid) return;
      const { data } = await supabase
        .from("user_preferences")
        .select("time_format,time_format_chosen")
        .eq("user_id", uid)
        .maybeSingle();
      if (!cancelled && data) setTimeFormat(effectiveTimeFormat(data.time_format, data.time_format_chosen));
    })();
    return () => {
      cancelled = true;
    };
  }, []);
}
