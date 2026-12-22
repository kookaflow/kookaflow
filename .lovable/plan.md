# Show multi-day events on every day they cover

## What is wrong today
- The calendar decides which day an item belongs to by its start day only (`itemsForDay` in `src/lib/calendarAgenda.ts`). Month, Week, Day, the Day panel and the side Today panel all rely on that, so a 10–12 Feb event appears on 10 Feb only.
- The calendar views do not receive an event's "all day" flag. They guess it from "starts at 00:00 and lasts about 24 hours", so an all-day event covering several days is treated as a long timed event, and Google all-day events (stored as midnight UTC) can start at an odd local time.
- Kookaflow events are already loaded for any day they overlap, so no loading change is needed there. Google events are loaded by start date from 30 days back, which is enough for this fix.

## The rule
An item spreads across days only if it is not a shift and either
- it is timed and longer than 24 hours, or
- it is all-day and covers more than one calendar day.

Everything else stays on its start day exactly as now. That includes every shift, overnight shifts such as 22:30 to 07:00, and short events that cross midnight (for example 20:00 to 02:00).

For each day a spreading event covers, it gets a per-day label:

```text
Timed, 10 Feb 08:00 -> 12 Feb 16:00
  10 Feb   from 08:00
  11 Feb   all day
  12 Feb   until 16:00

All-day, 30 Jan -> 2 Feb
  30 Jan, 31 Jan, 1 Feb, 2 Feb   all day
```

An event that ends exactly at midnight does not appear on the following day.

## What changes in each view
- Month view: the same light event chip appears on every covered day, including across month boundaries and in the faded days of neighbouring months. First day shows the start time, middle days show the title only, last day shows the end time when the cell is wide enough. Order in a cell: shifts first, then continuing multi-day events, then the day's other events by start time. The "+N more" count includes them.
- Week view and the Day panel: the event is listed on each covered day with "from 08:00", "all day" or "until 16:00" in the time column. No duration is shown on continuing days.
- Day view: same list entry with the per-day label. The status line and 24-hour bar stay shift-only, as now.
- Side Today panel (desktop) and the week summary: the event is listed on each covered day; the balance chart counts only the part that falls inside that day or week.
- Google Calendar events follow the same rule, timed and all-day. Tapping one on any covered day still opens the read-only details.
- Tapping a Kookaflow event on any covered day opens the same edit form for the whole event.

## Totals and shifts
- Hours worked and estimated pay keep their current calculation: only worked shifts, counted once on their start day. Multi-day events are never added to them, and the footers in Week and Month do not change.
- Overnight shifts keep one chip on the start day, with the existing "Continuing…" and recovery-day lines the next day.

## Tests
Added to `src/lib/calendarAgenda.test.ts`:
- 3-day timed event (10 Feb 08:00 to 12 Feb 16:00): appears on 10, 11, 12 with "from 08:00", "all day", "until 16:00"; not on 9 or 13.
- Multi-day all-day event: appears on each covered day as "all day"; ends on the right day.
- Overnight shift 22:30 to 07:00: appears only on its start day, and hours and pay totals are unchanged.
- Month boundary (30 Jan to 2 Feb): appears on 30 Jan, 31 Jan, 1 Feb and 2 Feb.
- A multi-day event in the same week as shifts leaves the week's hours and pay totals unchanged.
- An event ending exactly at midnight does not show on the next day.

## Technical details
- `src/lib/calendarAgenda.ts`
  - Add optional `allDay` to `AgendaItem`.
  - Add `spansDays(item)` (the rule above) and `daySlice(item, day)` returning `"single" | "first" | "middle" | "last"`.
  - Add `occurrencesForDay(items, day)`: start-day items plus spreading items that overlap the day, each with its slice; `itemsForDay` stays as is for shift logic (`dayStatus`, `carriedOverShift`, `suggestedRest`, `periodTotals`, `nextShift` untouched).
  - `monthCellItems` uses `occurrencesForDay`.
- `src/components/calendar-page/constants.ts` and `src/routes/_authenticated.calendar.tsx`: pass `allDay` through for Kookaflow events and Google events; convert Google all-day dates (midnight UTC, exclusive end) to local calendar days.
- `src/components/calendar-page/agendaShared.tsx`: `timeLabel` and `durationLabel` take the slice ("from HH:mm", "All day", "until HH:mm").
- `MonthView.tsx`, `WeekAgenda.tsx`, `DayPanel.tsx`, `DayStatusView.tsx`, `TodayPanel.tsx`, `WeekSummaryDialog.tsx`: switch their day lists to `occurrencesForDay`; list keys include the day so one event can render on several days.
- `src/lib/selectors.ts` (`getEventsForDay`, used by the older Today list): check its filter and apply the same rule if it is start-day only.
- No database change. Website changes go live on Publish; the phone apps need a new build.

## Optional ideas
- Use the same per-day wording in the daily and weekly reminder emails and push messages.
