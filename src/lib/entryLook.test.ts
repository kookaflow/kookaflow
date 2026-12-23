import { describe, expect, it } from "vitest";
import { isLookCustomised, resolveEntryLook, type LookEntry, type LookTemplate } from "./entryLook";
import { periodTotals, type AgendaItem } from "./calendarAgenda";
import { clockRange, effectiveTimeFormat, fmtTime, fmtTimeCompact } from "./timeFormat";
import { itemColour, itemIcon, itemName } from "@/components/calendar-page/agendaShared";
import { iconByName } from "@/hooks/useEntryLook";
import type { MockEvent } from "@/components/calendar-page/constants";

const tafe: LookTemplate = { id: "t1", name: "TAFE", colour: "#D4A017", iconName: null, category: "working" };
const gym: LookTemplate = { id: "t2", name: "Gym", colour: "#22C55E", iconName: "dumbbell", category: "non_working" };
const entry = (o: Partial<LookEntry> = {}): LookEntry => ({ title: "Gym", category: "rest", iconColor: "#22C55E", iconName: "dumbbell", templateId: "t2", ...o });

/** What every calendar view does: resolve the look, then read colour, icon and name from the shared helpers. */
function asShown(e: LookEntry, t?: LookTemplate | null): MockEvent {
  const look = resolveEntryLook(e, t);
  return {
    id: "x", title: look.name, category: e.category, displayCategory: look.category, fromTemplate: look.fromTemplate,
    iconColor: look.colour ?? undefined, iconName: look.iconName ?? undefined,
    start: new Date(2026, 11, 26, 10), end: new Date(2026, 11, 26, 11),
  };
}

describe("entry look", () => {
  it("an entry shows its template's name, colour, icon and category in the shared view helpers", () => {
    const shown = asShown(entry(), gym);
    expect(itemName(shown)).toBe("Gym");
    expect(itemColour(shown)).toBe("#22C55E"); // light green is no longer swapped for the category colour
    expect(itemIcon(shown)).toBe(iconByName("dumbbell"));
    expect(shown.displayCategory).toBe("personal");
    expect(itemColour(asShown(entry({ title: "TAFE", category: "work", iconColor: "#D4A017", iconName: null, templateId: "t1" }), tafe))).toBe("#D4A017");
  });

  it("changing a template's colour, icon or name updates its existing entries", () => {
    const look = resolveEntryLook(entry(), { ...gym, colour: "#EF4444", iconName: "heart", name: "Gym session" });
    expect(look).toMatchObject({ colour: "#EF4444", iconName: "heart", name: "Gym session" });
  });

  it("a hand-picked colour or icon on one entry is kept when the template changes", () => {
    const custom = entry({ iconColor: "#0EA5E9", iconName: "zap", lookCustomised: true });
    expect(resolveEntryLook(custom, { ...gym, colour: "#EF4444", iconName: "heart" })).toMatchObject({ colour: "#0EA5E9", iconName: "zap" });
  });

  it("entries of a deleted template keep the copy stored on them", () => {
    expect(resolveEntryLook(entry(), null)).toMatchObject({ name: "Gym", colour: "#22C55E", iconName: "dumbbell", category: "rest", fromTemplate: false });
  });

  it("only rest items count as Rest / Sleep; non-working template items are Personal", () => {
    expect(resolveEntryLook(entry(), gym).category).toBe("personal");
    expect(resolveEntryLook(entry({ category: "family" }), gym).category).toBe("family");
    expect(resolveEntryLook({ title: "Rest Day", category: "rest" }).category).toBe("rest");
    expect(resolveEntryLook(entry({ category: "work", templateId: "t1" }), tafe).category).toBe("work");
  });

  it("detects a hand-picked look when saving", () => {
    expect(isLookCustomised({ iconColor: "#22c55e", iconName: "Dumbbell" }, gym)).toBe(false);
    expect(isLookCustomised({ iconColor: "#22C55E", iconName: "moon" }, gym)).toBe(true);
  });

  it("hours and pay totals are the same before and after entries are linked to templates", () => {
    const d = (s: string) => new Date(s);
    const rows: (LookEntry & { start: Date; end: Date })[] = [
      { title: "TAFE", category: "work", iconColor: "#D4A017", start: d("2026-12-26T09:30"), end: d("2026-12-26T13:30") },
      { title: "Gym", category: "rest", iconColor: "#22C55E", start: d("2026-12-27T10:00"), end: d("2026-12-27T11:00") },
      { title: "BaptistCare", category: "work", iconColor: "#3B82F6", start: d("2026-12-28T22:30"), end: d("2026-12-29T07:00") },
    ];
    const total = (linked: boolean) => {
      const items: AgendaItem[] = rows.map((r, i) => {
        const look = resolveEntryLook({ ...r, templateId: linked ? "t" : null }, linked ? (r.title === "Gym" ? gym : { ...tafe, name: r.title }) : null);
        return { id: String(i), title: look.name, category: r.category, start: r.start, end: r.end };
      });
      return periodTotals(items, d("2026-12-01T00:00"), d("2026-12-31T00:00"), 55);
    };
    expect(total(true)).toEqual(total(false));
    expect(total(true)).toEqual({ hours: 12.5, earnings: 687.5 });
  });
});

describe("time format", () => {
  const t = new Date(2026, 11, 26, 22, 30);
  it("is 24-hour unless the person chose 12-hour themselves", () => {
    expect(effectiveTimeFormat("12h", false)).toBe("24h");
    expect(effectiveTimeFormat("12h", true)).toBe("12h");
    expect(effectiveTimeFormat("24h", true)).toBe("24h");
    expect(fmtTime(t, "24h")).toBe("22:30");
    expect(fmtTime(t, "12h")).toBe("10:30 PM");
    expect(fmtTimeCompact(t, "12h")).toBe("10:30pm");
  });
  it("a shift type with no times reads All day, never undefined", () => {
    expect(clockRange(undefined, undefined)).toBe("All day");
    expect(clockRange("22:30:00", "07:00:00", "24h")).toBe("22:30 – 07:00");
  });
});
