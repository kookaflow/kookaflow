import { describe, it, expect } from "vitest";
import {
  itemsForDay, carriedOverShift, dayStatus, workedSegments, periodTotals,
  overlapsExisting, templateRange, shiftInitials, suggestedRest, type AgendaItem,
} from "./calendarAgenda";

const d = (s: string) => new Date(s);
const shift = (id: string, s: string, e: string, title = "Night Shift"): AgendaItem => ({
  id, title, category: "work", start: d(s), end: d(e), source: "shiftsync",
});

describe("calendar agenda rules", () => {
  const night = shift("n", "2026-11-10T19:00", "2026-11-11T07:00");
  const early = shift("e", "2026-11-12T06:00", "2026-11-12T14:00", "Early");
  const late = shift("l", "2026-11-12T16:00", "2026-11-12T20:00", "Late");
  const all = [night, early, late];

  it("overnight shift belongs only to its start day", () => {
    expect(itemsForDay(all, d("2026-11-10T12:00")).map((e) => e.id)).toEqual(["n"]);
    expect(itemsForDay(all, d("2026-11-11T12:00"))).toEqual([]);
  });

  it("day after a night shift is a recovery day ending at 07:00", () => {
    expect(carriedOverShift(all, d("2026-11-11T12:00"))?.end.getHours()).toBe(7);
    expect(dayStatus(all, d("2026-11-11T12:00"))).toBe("recovering");
    expect(dayStatus(all, d("2026-11-10T12:00"))).toBe("working_night");
  });

  it("Sunday night shift carries into Monday of the next week", () => {
    const sun = shift("s", "2026-11-15T22:00", "2026-11-16T06:00");
    expect(dayStatus([sun], d("2026-11-16T09:00"))).toBe("recovering");
  });

  it("two shifts on one day are both listed in start order", () => {
    expect(itemsForDay(all, d("2026-11-12T00:00")).map((e) => e.id)).toEqual(["e", "l"]);
  });

  it("24h bar includes the morning part of yesterday's night shift", () => {
    const segs = workedSegments(all, d("2026-11-11T00:00"));
    expect(segs).toHaveLength(1);
    expect(segs[0]).toMatchObject({ from: 0, to: 420, fromYesterday: true });
  });

  it("totals count overnight hours once, on the start day's period", () => {
    expect(periodTotals(all, d("2026-11-10"), d("2026-11-10"), 40)).toEqual({ hours: 12, earnings: 480 });
    expect(periodTotals(all, d("2026-11-11"), d("2026-11-11"), 40).hours).toBe(0);
    expect(periodTotals(all, d("2026-11-09"), d("2026-11-15"), null)).toEqual({ hours: 24, earnings: null });
  });

  it("templates overlapping an existing item are flagged", () => {
    const r = templateRange(d("2026-11-12T00:00"), "13:00", "17:00");
    expect(overlapsExisting(all, r.start, r.end)).toBe(true);
    const r2 = templateRange(d("2026-11-12T00:00"), "21:00", "23:00");
    expect(overlapsExisting(all, r2.start, r2.end)).toBe(false);
    const r3 = templateRange(d("2026-11-12T00:00"), "22:00", "06:00");
    expect(r3.end.getDate()).toBe(13);
  });

  it("recovery rest starts 1h after the night shift ends", () => {
    const r = suggestedRest(all, d("2026-11-11T00:00"));
    expect(r?.start.getHours()).toBe(8);
    expect(r?.end.getHours()).toBe(16);
  });

  it("badge initials", () => {
    expect(shiftInitials("Night Shift")).toBe("NS");
    expect(shiftInitials("Early Morning")).toBe("EM");
    expect(shiftInitials("Early")).toBe("EA");
  });
});

import { labelCandidates, fitLabel } from "./calendarAgenda";
describe("chip labels", () => {
  const fits8 = (t: string) => t.length <= 8;
  it("uses the full name when it fits", () => {
    expect(fitLabel(labelCandidates("Pilates"), fits8)).toBe("Pilates");
  });
  it("keeps whole words before cutting", () => {
    expect(fitLabel(labelCandidates("Lakes Grammar Event"), fits8)).toBe("Lakes");
    expect(fitLabel(labelCandidates("Anglican ND"), fits8)).toBe("Anglican");
  });
  it("shortens a shared first word to 4 letters", () => {
    const names = ["Baptistcare Night", "Baptistcare AM"];
    expect(fitLabel(labelCandidates(names[0], names), (t) => t.length <= 10)).toBe("Bapt Night");
    expect(fitLabel(labelCandidates(names[1], names), fits8)).toBe("Bapt AM");
  });
  it("cuts mid-word only when the first word doesn't fit", () => {
    expect(fitLabel(labelCandidates("Gymnastics"), fits8)).toBe("Gymnast…");
  });
  it("does not shorten when no sibling shares the first word", () => {
    expect(labelCandidates("Gym", ["Gymnastics"])).toEqual(["Gym"]);
  });
});

import { monthCellItems } from "./calendarAgenda";
describe("month cell items", () => {
  const ev = (id: string, s: string): AgendaItem => ({ id, title: id, category: "personal", start: d(s), end: d(s), source: "shiftsync" });
  it("shifts first by start, then events, capped with +N more", () => {
    const items = [ev("e1", "2026-11-12T08:00"), shift("s2", "2026-11-12T14:00", "2026-11-12T18:00"), shift("s1", "2026-11-12T06:00", "2026-11-12T10:00"), ev("e2", "2026-11-12T09:00")];
    const r = monthCellItems(items, d("2026-11-12T12:00"), 3);
    expect(r.visible.map((x) => x.item.id)).toEqual(["s1", "s2", "e1"]);
    expect(r.more).toBe(1);
  });
  it("no overflow when within the limit", () => {
    expect(monthCellItems([ev("e1", "2026-11-12T08:00")], d("2026-11-12T12:00"), 4).more).toBe(0);
  });
});

import { occurrencesForDay, spansDays, hoursWithin } from "./calendarAgenda";
describe("multi-day events", () => {
  const ev = (id: string, s: string, e: string, allDay = false, source: "shiftsync" | "google" = "shiftsync"): AgendaItem => ({
    id, title: id, category: "personal", start: d(s), end: d(e), source, allDay,
  });
  const parts = (items: AgendaItem[], day: string) => occurrencesForDay(items, d(day)).map((o) => `${o.item.id}:${o.part}`);

  it("a 3-day timed event shows on each day with from / all day / until", () => {
    const trip = ev("trip", "2027-02-10T08:00", "2027-02-12T16:00");
    expect(parts([trip], "2027-02-09T12:00")).toEqual([]);
    expect(parts([trip], "2027-02-10T12:00")).toEqual(["trip:from"]);
    expect(parts([trip], "2027-02-11T12:00")).toEqual(["trip:allDay"]);
    expect(parts([trip], "2027-02-12T12:00")).toEqual(["trip:until"]);
    expect(parts([trip], "2027-02-13T12:00")).toEqual([]);
  });

  it("a multi-day all-day event is all day on every day it covers", () => {
    const local = ev("hol", "2027-02-10T00:00", "2027-02-12T23:59", true);
    const google = ev("g", "2027-02-10T00:00", "2027-02-13T00:00", true, "google"); // exclusive end
    for (const day of ["2027-02-10T09:00", "2027-02-11T09:00", "2027-02-12T09:00"]) {
      expect(parts([local, google], day).sort()).toEqual(["g:allDay", "hol:allDay"]);
    }
    expect(parts([local, google], "2027-02-13T09:00")).toEqual([]);
    expect(parts([local, google], "2027-02-09T09:00")).toEqual([]);
  });

  it("a single all-day event and a short event crossing midnight stay on one day", () => {
    const one = ev("one", "2027-02-10T00:00", "2027-02-10T23:59", true);
    const party = ev("party", "2027-02-10T20:00", "2027-02-11T02:00");
    expect(spansDays(one)).toBe(false);
    expect(spansDays(party)).toBe(false);
    expect(parts([one, party], "2027-02-10T12:00")).toEqual(["one:single", "party:single"]);
    expect(parts([one, party], "2027-02-11T12:00")).toEqual([]);
  });

  it("an overnight shift does not spread and totals are unchanged", () => {
    const night = shift("n", "2027-02-10T22:30", "2027-02-11T07:00");
    const long = shift("long", "2027-02-14T08:00", "2027-02-15T12:00"); // even a 28h shift stays put
    expect(spansDays(night)).toBe(false);
    expect(spansDays(long)).toBe(false);
    expect(parts([night], "2027-02-10T12:00")).toEqual(["n:single"]);
    expect(parts([night], "2027-02-11T12:00")).toEqual([]);
    expect(monthCellItems([night], d("2027-02-11T12:00"), 3).visible).toEqual([]);
    expect(periodTotals([night], d("2027-02-08T00:00"), d("2027-02-14T00:00"), 30)).toEqual({ hours: 8.5, earnings: 255 });
  });

  it("multi-day events never add to hours worked or pay", () => {
    const night = shift("n", "2027-02-10T22:30", "2027-02-11T07:00");
    const trip = ev("trip", "2027-02-10T08:00", "2027-02-12T16:00");
    const hol = ev("hol", "2027-02-08T00:00", "2027-02-12T23:59", true);
    expect(periodTotals([night, trip, hol], d("2027-02-08T00:00"), d("2027-02-14T00:00"), 30))
      .toEqual(periodTotals([night], d("2027-02-08T00:00"), d("2027-02-14T00:00"), 30));
  });

  it("spreads across a month boundary (30 Jan to 2 Feb)", () => {
    const timed = ev("t", "2027-01-30T09:00", "2027-02-02T17:00");
    const allDay = ev("a", "2027-01-30T00:00", "2027-02-02T23:59", true);
    expect(parts([timed], "2027-01-29T12:00")).toEqual([]);
    expect(parts([timed], "2027-01-30T12:00")).toEqual(["t:from"]);
    expect(parts([timed], "2027-01-31T12:00")).toEqual(["t:allDay"]);
    expect(parts([timed], "2027-02-01T12:00")).toEqual(["t:allDay"]);
    expect(parts([timed], "2027-02-02T12:00")).toEqual(["t:until"]);
    expect(parts([timed], "2027-02-03T12:00")).toEqual([]);
    for (const day of ["2027-01-30T12:00", "2027-01-31T12:00", "2027-02-01T12:00", "2027-02-02T12:00"]) {
      expect(parts([allDay], day)).toEqual(["a:allDay"]);
    }
    expect(monthCellItems([timed], d("2027-02-01T12:00"), 3).visible.map((o) => o.item.id)).toEqual(["t"]);
  });

  it("an event ending exactly at midnight does not show on the next day", () => {
    const e = ev("m", "2027-02-10T08:00", "2027-02-12T00:00");
    expect(parts([e], "2027-02-11T12:00")).toEqual(["m:allDay"]);
    expect(parts([e], "2027-02-12T12:00")).toEqual([]);
  });

  it("month cell keeps shifts first, then continuing events, then the day's events", () => {
    const trip = ev("trip", "2027-02-10T08:00", "2027-02-12T16:00");
    const dentist = ev("dent", "2027-02-11T09:00", "2027-02-11T10:00");
    const early = shift("s", "2027-02-11T06:00", "2027-02-11T14:00", "Early");
    expect(monthCellItems([dentist, trip, early], d("2027-02-11T12:00"), 4).visible.map((o) => o.item.id)).toEqual(["s", "trip", "dent"]);
  });

  it("balance hours count only the part of a multi-day event inside the day", () => {
    const trip = ev("trip", "2027-02-10T08:00", "2027-02-12T16:00");
    expect(hoursWithin(trip, d("2027-02-10T00:00"), d("2027-02-11T00:00"))).toBe(16);
    expect(hoursWithin(trip, d("2027-02-11T00:00"), d("2027-02-12T00:00"))).toBe(24);
    expect(hoursWithin(trip, d("2027-02-12T00:00"), d("2027-02-13T00:00"))).toBe(16);
  });
});
