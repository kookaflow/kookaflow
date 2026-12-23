import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { addDays, endOfDay, format, startOfDay } from "date-fns";
import type { EventDTO } from "@/lib/events.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  scheduleShiftAlert,
  cancelShiftAlert,
} from "@/lib/shift-alerts.functions";
import type {
  CalendarEvent,
  EventDraft,
  ShiftType,
  RecurrencePattern,
  RecurringDeleteMode,
} from "@/types/event";

const QK = ["events"] as const;

interface Ctx {
  events: CalendarEvent[];
  isLoading: boolean;
  /**
   * True once any fetch has returned at least one event. Lets the UI tell
   * "brand-new account" apart from "this month happens to be empty".
   */
  hasAnyEvents: boolean;
  /** Non-null when the events query failed (e.g. 401 / network / CORS). */
  error: Error | null;
  createEvent: (draft: EventDraft) => Promise<CalendarEvent>;
  updateEvent: (id: string, patch: Partial<EventDraft>) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  /**
   * Delete an occurrence of a recurring event with Google/Apple-style scope:
   * "single" skips just that date, "future" ends the series before that date,
   * "all" removes the whole series.
   */
  deleteRecurringEvent: (id: string, mode: RecurringDeleteMode) => Promise<void>;
  getEvent: (id: string) => CalendarEvent | undefined;
  setVisibleRange: (from: Date, to: Date) => void;
  loadAllEvents: () => Promise<CalendarEvent[]>;
}

const EventsContext = createContext<Ctx | null>(null);

const EVENT_COLUMNS =
  "id,title,category,start_time,end_time,is_all_day,is_payday,shift_type,shift_role,location,notes,icon_name,icon_color,split_shift_first_start,split_shift_first_end,split_shift_break_duration,split_shift_second_start,split_shift_second_end,travel_duration_minutes,hourly_rate,calculated_earnings,is_recurring,recurrence_pattern,recurrence_days,recurrence_end_date,recurrence_excluded_dates,recurrence_group_id,template_id,look_customised";

function rowsToDtos(data: Awaited<ReturnType<typeof queryEvents>>["data"]): EventDTO[] {
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    category: row.category as EventDTO["category"],
    start: row.start_time,
    end: row.end_time,
    isAllDay: row.is_all_day,
    isPayday: row.is_payday,
    shiftType: row.shift_type as EventDTO["shiftType"],
    shiftRole: row.shift_role,
    location: row.location,
    notes: row.notes,
    iconName: row.icon_name,
    iconColor: row.icon_color,
    splitFirstStart: row.split_shift_first_start,
    splitFirstEnd: row.split_shift_first_end,
    splitBreakMinutes: row.split_shift_break_duration,
    splitSecondStart: row.split_shift_second_start,
    splitSecondEnd: row.split_shift_second_end,
    travelDurationMinutes: row.travel_duration_minutes,
    hourlyRate: row.hourly_rate,
    calculatedEarnings: row.calculated_earnings,
    isRecurring: row.is_recurring,
    recurrencePattern: row.recurrence_pattern,
    recurrenceDays: row.recurrence_days,
    recurrenceEndDate: row.recurrence_end_date,
    recurrenceExcludedDates: row.recurrence_excluded_dates,
    recurrenceGroupId: row.recurrence_group_id,
    templateId: row.template_id,
    lookCustomised: row.look_customised,
  }));
}

function queryEvents() {
  return supabase.from("events").select(EVENT_COLUMNS);
}

// Writes go through the authenticated browser client (same as reads above):
// in the Capacitor WebView the serverFn transport can resolve to an empty
// response, which previously surfaced as "undefined is not an object
// (evaluating 'a.category')" when the mutation read the missing reply.
type EventInput = ReturnType<typeof draftToInput>;

function inputToRow(input: EventInput, userId: string) {
  return {
    user_id: userId,
    title: input.title,
    category: input.category,
    start_time: input.start,
    end_time: input.end,
    is_all_day: input.isAllDay,
    is_payday: input.isPayday,
    shift_type: input.shiftType,
    shift_role: input.shiftRole,
    location: input.location,
    notes: input.notes,
    icon_name: input.iconName,
    icon_color: input.iconColor,
    template_id: input.templateId,
    look_customised: input.lookCustomised,
    split_shift_first_start: input.splitFirstStart,
    split_shift_first_end: input.splitFirstEnd,
    split_shift_break_duration: input.splitBreakMinutes,
    split_shift_second_start: input.splitSecondStart,
    split_shift_second_end: input.splitSecondEnd,
    travel_duration_minutes: input.travelDurationMinutes,
    hourly_rate: null,
    calculated_earnings: null,
    is_recurring: !!input.recurrencePattern,
    recurrence_pattern: input.recurrencePattern,
    recurrence_days: input.recurrenceDays,
    recurrence_end_date: input.recurrenceEndDate,
    recurrence_excluded_dates: input.recurrenceExcludedDates,
  };
}

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Not signed in");
  return data.user.id;
}

async function insertEvent(input: EventInput): Promise<EventDTO> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from("events")
    .insert(inputToRow(input, userId))
    .select(EVENT_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to create event");
  return rowsToDtos([data])[0];
}

async function updateEventRow(id: string, input: EventInput): Promise<EventDTO> {
  const userId = await currentUserId();
  const { user_id: _u, ...patch } = inputToRow(input, userId);
  void _u;
  const { data, error } = await supabase
    .from("events")
    .update(patch)
    .eq("id", id)
    .select(EVENT_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Failed to update event");
  return rowsToDtos([data])[0];
}

async function deleteEventRow(id: string): Promise<void> {
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

async function updateRecurrenceScopeRow(
  id: string,
  mode: "exclude_date" | "end_before",
  date: string,
): Promise<void> {
  if (mode === "exclude_date") {
    const { data: row, error } = await supabase
      .from("events")
      .select("recurrence_excluded_dates")
      .eq("id", id)
      .single();
    if (error) throw new Error(error.message);
    const dates: string[] = (row?.recurrence_excluded_dates as string[] | null) ?? [];
    if (!dates.includes(date)) dates.push(date);
    const { error: upErr } = await supabase
      .from("events")
      .update({ recurrence_excluded_dates: dates })
      .eq("id", id);
    if (upErr) throw new Error(upErr.message);
  } else {
    const { error: upErr } = await supabase
      .from("events")
      .update({ recurrence_end_date: date })
      .eq("id", id);
    if (upErr) throw new Error(upErr.message);
  }
}

async function listEventsForCurrentUser(from: string, to: string): Promise<EventDTO[]> {
  const todayFrom = startOfDay(addDays(new Date(), -7)).toISOString();
  const todayTo = endOfDay(addDays(new Date(), 31)).toISOString();
  const recurringFloor = addDays(new Date(from < todayFrom ? from : todayFrom), -840).toISOString();
  const recurringCeiling = to > todayTo ? to : todayTo;
  const [overlapping, current, recurring] = await Promise.all([
    queryEvents()
      .lt("start_time", to)
      .gt("end_time", from)
      .order("start_time", { ascending: true }),
    queryEvents()
      .lt("start_time", todayTo)
      .gt("end_time", todayFrom)
      .order("start_time", { ascending: true }),
    queryEvents()
      .eq("is_recurring", true)
      .gte("start_time", recurringFloor)
      .lte("start_time", recurringCeiling)
      .order("start_time", { ascending: true }),
  ]);
  if (overlapping.error) throw new Error(overlapping.error.message);
  if (current.error) throw new Error(current.error.message);
  if (recurring.error) throw new Error(recurring.error.message);
  const byId = new Map<string, EventDTO>();
  for (const dto of [
    ...rowsToDtos(overlapping.data),
    ...rowsToDtos(current.data),
    ...rowsToDtos(recurring.data),
  ]) {
    byId.set(dto.id, dto);
  }
  return [...byId.values()].sort((a, b) => a.start.localeCompare(b.start));
}

async function listAllEventsForCurrentUser(): Promise<EventDTO[]> {
  const { data, error } = await queryEvents().order("start_time", { ascending: true });
  if (error) throw new Error(error.message);
  return rowsToDtos(data);
}

function dtoToCalendarEvent(d: EventDTO): CalendarEvent {
  const hasShift =
    d.category === "work" &&
    (d.shiftType || d.shiftRole || d.location || d.splitFirstStart);
  return {
    id: d.id,
    title: d.title,
    category: d.category,
    start: d.start,
    end: d.end,
    allDay: d.isAllDay,
    iconName: d.iconName ?? undefined,
    iconColor: d.iconColor ?? undefined,
    templateId: d.templateId ?? null,
    lookCustomised: !!d.lookCustomised,
    notes: d.notes ?? undefined,
    isPayday: d.isPayday,
    shift: hasShift
      ? {
          // shift_type is null for custom templates — fall back to "custom"
          // (NOT "morning") so the UI keeps the template's icon/colour.
          shiftType: (d.shiftType ?? "custom") as ShiftType,
          role: d.shiftRole ?? "",
          location: d.location ?? "",
          customLabel: d.shiftType ? undefined : d.shiftRole ?? undefined,
          split:
            d.splitFirstStart &&
            d.splitFirstEnd &&
            d.splitSecondStart &&
            d.splitSecondEnd
              ? {
                  firstStart: d.splitFirstStart.slice(0, 5),
                  firstEnd: d.splitFirstEnd.slice(0, 5),
                  breakMinutes: d.splitBreakMinutes ?? 60,
                  secondStart: d.splitSecondStart.slice(0, 5),
                  secondEnd: d.splitSecondEnd.slice(0, 5),
                }
              : undefined,
        }
      : undefined,
    recurrencePattern: (d.recurrencePattern as RecurrencePattern | null) ?? null,
    recurrenceDays: d.recurrenceDays ?? null,
    recurrenceEndDate: d.recurrenceEndDate ?? null,
    recurrenceExcludedDates: d.recurrenceExcludedDates ?? null,
    createdAt: d.start,
    updatedAt: d.start,
  };
}

function draftToInput(draft: EventDraft) {
  const isWork = draft.category === "work";
  const shift = isWork ? draft.shift : undefined;
  // "custom" is not in the DB enum — persist as null shift_type, label goes in shift_role.
  const shiftTypeForDb =
    shift?.shiftType === "custom" ? null : (shift?.shiftType ?? null);
  const roleForDb =
    shift?.shiftType === "custom"
      ? shift.customLabel || shift.role || null
      : shift?.role || null;
  return {
    title: draft.title,
    category: draft.category,
    start: draft.start,
    end: draft.end,
    isAllDay: !!draft.allDay,
    isPayday: !!draft.isPayday,
    shiftType: shiftTypeForDb,
    shiftRole: roleForDb,
    location: shift?.location || null,
    notes: draft.notes ?? null,
    iconName: draft.iconName ?? null,
    iconColor: draft.iconColor ?? draft.iconGradient ?? null,
    templateId: draft.templateId ?? null,
    lookCustomised: !!draft.templateId && !!draft.lookCustomised,
    travelDurationMinutes: draft.travelDurationMinutes ?? null,
    splitFirstStart: shift?.split?.firstStart ?? null,
    splitFirstEnd: shift?.split?.firstEnd ?? null,
    splitBreakMinutes: shift?.split?.breakMinutes ?? null,
    splitSecondStart: shift?.split?.secondStart ?? null,
    splitSecondEnd: shift?.split?.secondEnd ?? null,
    recurrencePattern: draft.recurrencePattern ?? null,
    recurrenceDays: draft.recurrenceDays ?? null,
    recurrenceEndDate: draft.recurrenceEndDate ?? null,
    recurrenceExcludedDates: draft.recurrenceExcludedDates ?? null,
  };
}

// Maximum number of recurring occurrences we materialise client-side. Matches
// the previous per-route cap and covers ~1 year of weekly / ~3 months of daily.
const MAX_RECURRING_OCCURRENCES = 60;

// Synthetic occurrences of a recurring event use ids of the form
// `<baseUuid>::rec-<n>`. Server mutations only accept the real UUID, so
// strip the suffix before calling create/update/delete.
function baseEventId(id: string): string {
  const i = id.indexOf("::rec-");
  return i === -1 ? id : id.slice(0, i);
}

const WEEKDAY_INDEX: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

function expandRecurring(base: CalendarEvent): CalendarEvent[] {
  const pattern = base.recurrencePattern;
  if (!pattern) return [base];

  const startDate = new Date(base.start);
  const endDate = new Date(base.end);
  const durationMs = endDate.getTime() - startDate.getTime();
  const endLimit = base.recurrenceEndDate
    ? new Date(`${base.recurrenceEndDate}T23:59:59`)
    : addDays(startDate, 365);

  const out: CalendarEvent[] = [];
  // Dates the user removed via "delete this event only" never materialise.
  const excluded = new Set(base.recurrenceExcludedDates ?? []);
  const pushAt = (d: Date, idx: number) => {
    const s = new Date(d);
    if (excluded.has(format(s, "yyyy-MM-dd"))) return;
    const e = new Date(s.getTime() + durationMs);
    out.push(
      idx === 0
        ? { ...base, start: s.toISOString(), end: e.toISOString() }
        : {
            ...base,
            id: `${base.id}::rec-${idx}`,
            start: s.toISOString(),
            end: e.toISOString(),
          },
    );
  };

  if (pattern === "daily") {
    for (let i = 0; i < MAX_RECURRING_OCCURRENCES; i++) {
      const d = addDays(startDate, i);
      if (d > endLimit) break;
      pushAt(d, i);
    }
  } else if (pattern === "weekly") {
    for (let i = 0; i < MAX_RECURRING_OCCURRENCES; i++) {
      const d = addDays(startDate, i * 7);
      if (d > endLimit) break;
      pushAt(d, i);
    }
  } else if (pattern === "fortnightly") {
    for (let i = 0; i < MAX_RECURRING_OCCURRENCES; i++) {
      const d = addDays(startDate, i * 14);
      if (d > endLimit) break;
      pushAt(d, i);
    }
  } else if (pattern === "custom") {
    const days = new Set(
      (base.recurrenceDays ?? [])
        .map((k) => WEEKDAY_INDEX[k])
        .filter((n): n is number => n != null),
    );
    if (days.size === 0) return [base];
    let count = 0;
    let idx = 0;
    for (let offset = 0; count < MAX_RECURRING_OCCURRENCES; offset++) {
      const d = addDays(startDate, offset);
      if (d > endLimit) break;
      if (!days.has(d.getDay())) continue;
      pushAt(d, idx);
      idx++;
      count++;
    }
  }

  // No fallback to [base] here: an empty list is valid when every occurrence
  // was excluded or the series end date precedes its start.
  return out;
}

export function EventsProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const scheduleAlert = useServerFn(scheduleShiftAlert);
  const cancelAlert = useServerFn(cancelShiftAlert);
  const [range, setRange] = useState(() => ({
    from: startOfDay(addDays(new Date(), -31)).toISOString(),
    to: endOfDay(addDays(new Date(), 180)).toISOString(),
  }));
  const setVisibleRange = useCallback((from: Date, to: Date) => {
    const next = {
      from: startOfDay(from).toISOString(),
      to: endOfDay(to).toISOString(),
    };
    setRange((current) =>
      current.from === next.from && current.to === next.to ? current : next,
    );
  }, []);

  const { data, isLoading, error, status } = useQuery({
    queryKey: [...QK, range.from, range.to],
    // Reads can safely use the authenticated browser client: RLS still limits
    // results to the signed-in user, and this avoids cross-origin serverFn
    // transport differences in Capacitor WebViews.
    queryFn: () => listEventsForCurrentUser(range.from, range.to),
    // Keep the previous month's rows on screen while the next range loads so
    // moving between months never blanks the calendar.
    placeholderData: (previous) => previous,
  });

  // Sticky: once we've seen any event we know the account isn't empty, even if
  // the month currently in view has nothing in it.
  const seenEventsRef = useRef(false);
  if ((data?.length ?? 0) > 0) seenEventsRef.current = true;
  const hasAnyEvents = seenEventsRef.current;

  // Observability: this query previously failed silently (undefined data ->
  // empty array -> "Your calendar is empty"). Log every state change so the
  // real cause is visible in device consoles / Safari Web Inspector.
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.info(
      "[events] status",
      status,
      "count",
      data?.length,
      "error",
      error instanceof Error ? error.message : error,
    );
  }, [status, data, error]);

  const events = useMemo(
    () => {
      const todayFrom = startOfDay(addDays(new Date(), -7)).toISOString();
      const todayTo = endOfDay(addDays(new Date(), 31)).toISOString();
      return (data ?? [])
        .map(dtoToCalendarEvent)
        .flatMap(expandRecurring)
        .filter(
          (event) =>
            (event.start < range.to && event.end > range.from) ||
            (event.start < todayTo && event.end > todayFrom),
        );
    },
    [data, range],
  );

  const createMut = useMutation({
    mutationFn: async (draft: EventDraft) => {
      const dto = await insertEvent(draftToInput(draft));
      if (!dto) throw new Error("Couldn't save event — please try again.");
      if (dto.category === "work") {
        scheduleAlert({ data: { eventId: dto.id } }).catch((e) =>
          console.warn("scheduleShiftAlert failed", e),
        );
      }
      return dto;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QK }),
  });

  const updateMut = useMutation({
    mutationFn: async (args: { id: string; patch: Partial<EventDraft> }) => {
      const existing = events.find((e) => e.id === args.id);
      if (!existing) throw new Error("Event not found");
      const merged: EventDraft = { ...existing, ...args.patch };
      const realId = baseEventId(args.id);
      const dto = await updateEventRow(realId, draftToInput(merged));
      if (!dto) throw new Error("Couldn't save event — please try again.");
      if (dto.category === "work") {
        scheduleAlert({ data: { eventId: dto.id } }).catch((e) =>
          console.warn("scheduleShiftAlert failed", e),
        );
      } else {
        cancelAlert({ data: { eventId: dto.id } }).catch(() => undefined);
      }
      return dto;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QK }),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const realId = baseEventId(id);
      cancelAlert({ data: { eventId: realId } }).catch(() => undefined);
      return deleteEventRow(realId);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: QK }),
  });

  const value: Ctx = {
    events,
    isLoading,
    hasAnyEvents,
    error:
      error instanceof Error
        ? error
        : error
          ? new Error(String(error))
          : null,
    createEvent: async (draft) => {
      const dto = await createMut.mutateAsync(draft);
      return dtoToCalendarEvent(dto);
    },
    updateEvent: async (id, patch) => {
      await updateMut.mutateAsync({ id, patch });
    },
    deleteEvent: async (id) => {
      await deleteMut.mutateAsync(id);
    },
    deleteRecurringEvent: async (id, mode) => {
      const occurrence = events.find((e) => e.id === id);
      if (!occurrence) throw new Error("Event not found");
      const realId = baseEventId(id);
      if (mode === "all") {
        await deleteMut.mutateAsync(id);
        return;
      }
      // "This and future" starting from the very first occurrence is
      // equivalent to deleting the whole series.
      const isFirstOccurrence = !id.includes("::rec-");
      if (mode === "future" && isFirstOccurrence) {
        await deleteMut.mutateAsync(id);
        return;
      }
      const occDate = format(new Date(occurrence.start), "yyyy-MM-dd");
      if (mode === "single") {
        await updateRecurrenceScopeRow(realId, "exclude_date", occDate);
      } else {
        const endDate = format(
          addDays(new Date(occurrence.start), -1),
          "yyyy-MM-dd",
        );
        await updateRecurrenceScopeRow(realId, "end_before", endDate);
      }
      queryClient.invalidateQueries({ queryKey: QK });
    },
    getEvent: (id) => events.find((e) => e.id === id),
    setVisibleRange,
    loadAllEvents: async () =>
      (await listAllEventsForCurrentUser()).map(dtoToCalendarEvent).flatMap(expandRecurring),
  };

  return (
    <EventsContext.Provider value={value}>{children}</EventsContext.Provider>
  );
}

export function useEvents() {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error("useEvents must be used within EventsProvider");
  return ctx;
}