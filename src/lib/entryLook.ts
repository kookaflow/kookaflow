import type { CategoryId } from "@/types/event";

/** The parts of an entry that decide how it looks. */
export interface LookEntry {
  title: string;
  category: CategoryId;
  iconName?: string | null;
  iconColor?: string | null;
  templateId?: string | null;
  /** True when the user picked this entry's colour or icon by hand. */
  lookCustomised?: boolean;
}

export interface LookTemplate {
  id: string;
  name: string;
  colour: string;
  iconName: string | null;
  category: string; // "working" | "leave" | "non_working"
}

export interface EntryLook {
  name: string;
  /** Hex colour, or null when neither the entry nor a template supplies one. */
  colour: string | null;
  iconName: string | null;
  /** Category used for display and life-balance hours; never for work totals. */
  category: CategoryId;
  fromTemplate: boolean;
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
export function hexOrNull(c: string | null | undefined): string | null {
  return c && HEX.test(c.trim()) ? c.trim() : null;
}

/**
 * One source for how an entry looks, in this order:
 * (a) a hand-picked colour or icon on the entry,
 * (b) the linked template's current look,
 * (c) the copy stored on the entry (also used once a template is deleted).
 * Times, pay and the stored category are never read from the template.
 */
export function resolveEntryLook(entry: LookEntry, template?: LookTemplate | null): EntryLook {
  const stored = hexOrNull(entry.iconColor);
  const custom = !!entry.lookCustomised;
  if (!template) {
    return { name: entry.title, colour: stored, iconName: entry.iconName ?? null, category: entry.category, fromTemplate: false };
  }
  return {
    name: template.name,
    colour: (custom ? stored : null) ?? hexOrNull(template.colour) ?? stored,
    iconName: (custom ? entry.iconName : null) ?? template.iconName ?? null,
    // Non-working templates (gym, school events) are personal time, not sleep.
    category: template.category === "non_working" && entry.category === "rest" ? "personal" : entry.category,
    fromTemplate: true,
  };
}

/** Whether an entry saved with this look differs from its template (a hand-picked change). */
export function isLookCustomised(
  picked: { iconColor?: string | null; iconName?: string | null },
  template: LookTemplate,
): boolean {
  const colour = (picked.iconColor ?? "").toLowerCase();
  const icon = (picked.iconName ?? "").toLowerCase();
  return colour !== template.colour.toLowerCase() || icon !== (template.iconName ?? "").toLowerCase();
}
