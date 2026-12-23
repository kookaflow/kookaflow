import { useCallback, useMemo } from "react";
import { Sparkles, type LucideIcon } from "lucide-react";
import { ICON_MAP } from "@/components/events/IconPicker";
import { getCategoryConfig, getShiftConfig, SHIFT_CONFIG } from "@/lib/shiftConfig";
import { resolveEntryLook, type EntryLook, type LookEntry } from "@/lib/entryLook";
import { useShiftTemplates } from "@/providers/ShiftTemplatesProvider";

/** Finds an icon by its saved name, whatever its letter case ("moon", "Moon"). */
export function iconByName(name?: string | null): LucideIcon | null {
  if (!name) return null;
  return (
    ICON_MAP[name] ??
    ICON_MAP[name.toLowerCase()] ??
    ICON_MAP[name.charAt(0).toUpperCase() + name.slice(1)] ??
    null
  );
}

export interface ResolvedLook extends EntryLook {
  colour: string;
  Icon: LucideIcon;
}

type Entry = LookEntry & { shiftType?: string | null; isPayday?: boolean };

/** Colour and icon for any entry, from the same source in every view. */
export function useEntryLook(): (entry: Entry) => ResolvedLook {
  const { templates } = useShiftTemplates();
  const byId = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  return useCallback(
    (entry: Entry) => {
      const look = resolveEntryLook(entry, entry.templateId ? byId.get(entry.templateId) : null);
      const cfg = getShiftConfig(entry.shiftType === "custom" ? null : entry.shiftType) ?? (entry.isPayday ? SHIFT_CONFIG.payday : null);
      const cat = getCategoryConfig(look.category);
      return {
        ...look,
        colour: look.colour ?? cfg?.colour ?? cat.colour,
        Icon: iconByName(look.iconName) ?? (look.fromTemplate ? Sparkles : (cfg?.Icon ?? cat.Icon)),
      };
    },
    [byId],
  );
}
