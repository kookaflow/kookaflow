import { Fragment, useEffect, useState } from "react";
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  isSameMonth, isSameDay, isToday, isBefore, startOfToday, format, addDays,
} from "date-fns";
import { type MockEvent } from "./constants";
import { isTimed, monthCellItems, occurrencesForDay, periodTotals } from "@/lib/calendarAgenda";
import { fmtTimeCompact } from "@/lib/timeFormat";
import { cn } from "@/lib/utils";
import { DayPanel } from "./DayPanel";
import { PeriodFooter, isBadgeItem, isShift, itemColour, itemName, partChipTime, type Earnings } from "./agendaShared";
import { ShiftChip } from "./ShiftChip";
import { EventChip } from "./EventChip";
import { useShiftTemplates } from "@/providers/ShiftTemplatesProvider";

interface Props {
  cursor: Date;
  selected: Date;
  events: MockEvent[];
  openDay: Date | null;
  earnings: Earnings;
  onSelect: (d: Date) => void;
  onEventClick: (e: MockEvent) => void;
  onAddShift: (d: Date) => void;
  onAddEvent: (d: Date) => void;
  onClosePanel: () => void;
}

function useMaxItems() {
  const [max, setMax] = useState(3);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const set = () => setMax(mq.matches ? 4 : 3);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);
  return max;
}

export function MonthView({ cursor, selected, events, openDay, earnings, onSelect, onEventClick, onAddShift, onAddEvent, onClosePanel }: Props) {
  const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
  const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start, end });
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const headers = Array.from({ length: 7 }, (_, i) => format(addDays(start, i), "EEE"));
  const maxItems = useMaxItems();
  const { templates } = useShiftTemplates();
  const templateNames = templates.map((t) => t.name);
  const overrideFor = (name: string) =>
    templates.find((t) => t.name.trim().toLowerCase() === name.trim().toLowerCase())?.shortLabel ?? null;
  const totals = periodTotals(events, startOfMonth(cursor), endOfMonth(cursor), earnings.rate);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col animate-in fade-in duration-200">
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden p-0.5 sm:p-2">
        <div className="grid shrink-0 grid-cols-7 gap-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {headers.map((d) => <div key={d} className="px-1 py-0.5">{d}</div>)}
        </div>
        {weeks.map((week) => {
          const panelDay = openDay && week.find((d) => isSameDay(d, openDay));
          return (
            <Fragment key={week[0].toISOString()}>
              <div className="grid min-h-[64px] flex-1 grid-cols-7 gap-px sm:gap-0.5">
                {week.map((day) => {
                  const items = occurrencesForDay(events, day).map((o) => o.item);
                  const shifts = items.filter(isShift);
                  const others = items.filter((e) => !isShift(e));
                  const cell = monthCellItems(events, day, maxItems);
                  const isSel = isSameDay(day, selected) && !!openDay;
                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      onClick={() => onSelect(day)}
                      aria-label={`${format(day, "EEEE d MMMM")}, ${shifts.length} shifts, ${others.length} events`}
                      className={cn(
                        "flex min-h-0 min-w-0 flex-col gap-0.5 overflow-hidden rounded-md border border-border/60 bg-card/40 p-px text-left transition-colors hover:border-primary/60 hover:bg-card/80",
                        !isSameMonth(day, cursor) && "opacity-40",
                        isSameMonth(day, cursor) && isBefore(day, startOfToday()) && "opacity-60",
                        isToday(day) && "border-2 border-today bg-today-soft hover:border-today",
                        isSel && "border-primary ring-2 ring-primary/30 bg-card",
                      )}
                    >
                      <span className={cn("flex size-5 items-center justify-center rounded-full text-[11px] font-semibold", isToday(day) && "bg-today text-today-foreground")}>
                        {format(day, "d")}
                      </span>
                      <span className="flex w-full min-w-0 flex-col gap-0.5">
                        {cell.visible.map(({ item: s, part }) => {
                          const name = s.title || itemName(s);
                          return isBadgeItem(s) ? (
                            <ShiftChip key={s.id} name={name} siblingNames={templateNames} override={overrideFor(name)} time={isTimed(s) ? fmtTimeCompact(s.start) : "All day"} colour={itemColour(s)} />
                          ) : (
                            <EventChip key={s.id} title={name} time={partChipTime(s, part)} colour={itemColour(s)} />
                          );
                        })}
                        {cell.more > 0 && <span className="px-0.5 text-[10px] font-medium leading-none text-muted-foreground">+{cell.more} more</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
              {panelDay && (
                <DayPanel day={panelDay} events={events} onEventClick={onEventClick} onAddShift={onAddShift} onAddEvent={onAddEvent} onClose={onClosePanel} />
              )}
            </Fragment>
          );
        })}
      </div>
      <PeriodFooter label={format(cursor, "MMMM")} hours={totals.hours} earnings={totals.earnings} currency={earnings.currency} />
    </div>
  );
}
