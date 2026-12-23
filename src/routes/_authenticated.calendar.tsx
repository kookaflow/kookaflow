import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  addDays,
  addMonths,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  format,
} from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  CalendarIcon,
  Plus,
  CalendarDays,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { MonthView } from "@/components/calendar-page/MonthView";
import { useEntryLook, type ResolvedLook } from "@/hooks/useEntryLook";
import { fmtTime, useTimeFormat } from "@/lib/timeFormat";
import { WeekAgenda } from "@/components/calendar-page/WeekAgenda";
import { DayStatusView } from "@/components/calendar-page/DayStatusView";
import { AddShiftSheet } from "@/components/calendar-page/AddShiftSheet";
import type { Earnings } from "@/components/calendar-page/agendaShared";
import { useSubscription } from "@/hooks/useSubscription";
import { supabase } from "@/integrations/supabase/client";
import { TodayPanel } from "@/components/calendar-page/TodayPanel";
import { EventDialog } from "@/components/events/EventDialog";
import { WeekSummaryDialog } from "@/components/calendar-page/WeekSummaryDialog";
import type { MockEvent, IconName } from "@/components/calendar-page/constants";
import type { ShiftType as MockShiftType } from "@/types/event";
import { useEvents } from "@/providers/EventsProvider";
import type { CalendarEvent } from "@/types/event";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  listGoogleEvents,
  triggerGoogleSync,
  getGoogleConnectionStatus,
} from "@/lib/google-calendar.functions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { format as fmt } from "date-fns";
import { PageHeader } from "@/components/layout/PageHeader";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import logo from "@/assets/kookaflow-logo.png";
import { StampProvider, useStamp } from "@/providers/StampProvider";
import { QuickAddFab } from "@/components/calendar/QuickAddFab";
import { QuickAddPanel } from "@/components/calendar/QuickAddPanel";
import { WellnessNudgeBanner } from "@/components/calendar/WellnessNudgeBanner";
import { EmptyState } from "@/components/shared/EmptyState";
import { KookaburraOnCalendar } from "@/components/shared/empty-illustrations";
import type { CategoryId } from "@/types/event";
import { PaywallModal } from "@/components/subscription/PaywallModal";
import { IS_NATIVE_IAP } from "@/lib/revenuecat";

type ViewMode = "month" | "week" | "day";

export const Route = createFileRoute("/_authenticated/calendar")({
  validateSearch: (search: Record<string, unknown>): { paywall?: "1" } => ({
    paywall: String(search.paywall ?? "") === "1" ? "1" : undefined,
  }),
  component: CalendarPage,
});

function NativePaywallFromUrl() {
  const [open, setOpen] = useState(false);
  const { paywall } = Route.useSearch();
  useEffect(() => {
    if (!IS_NATIVE_IAP || paywall !== "1") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("paywall");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setOpen(true);
  }, [paywall]);
  if (!IS_NATIVE_IAP) return null;
  return <PaywallModal open={open} onOpenChange={setOpen} />;
}

function CalendarPage() {
  return (
    <>
    <NativePaywallFromUrl />
    <StampProvider>
      <CalendarPageInner />
    </StampProvider>
    </>
  );
}

function CalendarPageInner() {
  const [view, setView] = useState<ViewMode>("month");
  const [date, setDate] = useState<Date>(new Date());
  const {
    events: rawEvents,
    isLoading: eventsLoading,
    hasAnyEvents,
    setVisibleRange,
  } = useEvents();
  const fetchGoogle = useServerFn(listGoogleEvents);
  const fetchStatus = useServerFn(getGoogleConnectionStatus);
  const runSync = useServerFn(triggerGoogleSync);
  const { data: googleEvents = [] } = useQuery({
    queryKey: ["google-events"],
    queryFn: () => fetchGoogle({ data: {} }),
    staleTime: 5 * 60_000,
  });
  const { data: gStatus } = useQuery({
    queryKey: ["google-connection-status"],
    queryFn: () => fetchStatus(),
    staleTime: 5 * 60_000,
  });
  const visibleRange = useMemo(() => {
    if (view === "month") {
      return {
        from: startOfWeek(startOfMonth(date), { weekStartsOn: 1 }),
        to: endOfWeek(endOfMonth(date), { weekStartsOn: 1 }),
      };
    }
    if (view === "week") {
      return {
        from: addDays(startOfWeek(date, { weekStartsOn: 1 }), -1),
        to: endOfWeek(date, { weekStartsOn: 1 }),
      };
    }
    return { from: addDays(date, -1), to: date };
  }, [date, view]);
  useEffect(() => {
    setVisibleRange(visibleRange.from, visibleRange.to);
  }, [setVisibleRange, visibleRange]);
  const syncedOnceRef = useRef(false);
  useEffect(() => {
    if (!gStatus?.connected || syncedOnceRef.current) return;
    syncedOnceRef.current = true;
    runSync().catch(() => undefined);
  }, [gStatus?.connected, runSync]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dialogDefault, setDialogDefault] = useState<Date>(new Date());
  const [dialogCategory, setDialogCategory] = useState<CategoryId | undefined>(undefined);
  const [weekSummaryOpen, setWeekSummaryOpen] = useState(false);
  const [openDay, setOpenDay] = useState<Date | null>(null);
  const [shiftSheetDay, setShiftSheetDay] = useState<Date | null>(null);
  const { hasProAccess } = useSubscription();
  const { data: pay } = useQuery({
    queryKey: ["user-pay-settings"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase.from("user_preferences").select("hourly_rate,currency").eq("user_id", u.user.id).maybeSingle();
      return data ?? null;
    },
    staleTime: 5 * 60_000,
  });
  const earnings: Earnings = {
    rate: hasProAccess && pay?.hourly_rate != null ? Number(pay.hourly_rate) : null,
    currency: pay?.currency ?? "AUD",
  };
  const [googleDetail, setGoogleDetail] = useState<MockEvent | null>(null);
  const { selected: stamp, applyStamp, panelOpen } = useStamp();

  const lookOf = useEntryLook();
  useTimeFormat();
  const events = useMemo(() => {
    const local = rawEvents.map((e) => toMockEvent(e, lookOf(e)));
    const google: MockEvent[] = googleEvents.map((g) => ({
      id: `google:${g.id}`,
      title: g.summary ?? "(no title)",
      category: "personal" as const,
      // Google all-day events are stored as UTC midnights (end exclusive): pin them to local calendar days.
      start: g.isAllDay ? utcDateAsLocal(g.start) : new Date(g.start),
      end: g.isAllDay ? utcDateAsLocal(g.end) : new Date(g.end),
      allDay: g.isAllDay,
      location: g.location ?? undefined,
      source: "google" as const,
      externalUrl: g.htmlLink ?? undefined,
      googleColor: g.color ?? undefined,
    }));
    return [...local, ...google];
  }, [rawEvents, googleEvents, lookOf]);

  const handleDaySelect = (d: Date) => {
    if (stamp) {
      void applyStamp(d);
      return;
    }
    setDate(d);
    setOpenDay((cur) => (cur && cur.toDateString() === d.toDateString() ? null : d));
  };
  const openCustomShift = (d: Date) => {
    setShiftSheetDay(null);
    setEditingId(null);
    const at = new Date(d);
    at.setHours(9, 0, 0, 0);
    setDialogDefault(at);
    setDialogCategory("work");
    setDialogOpen(true);
  };
  const openAddEvent = (d: Date) => {
    const at = new Date(d);
    at.setHours(12, 0, 0, 0);
    openCreate(at);
  };
  const openAddRest = (start: Date) => {
    setEditingId(null);
    setDialogDefault(start);
    setDialogCategory("rest");
    setDialogOpen(true);
  };

  const goPrev = () => {
    if (view === "month") setDate((d) => addMonths(d, -1));
    else if (view === "week") setDate((d) => addDays(d, -7));
    else setDate((d) => addDays(d, -1));
  };

  const openCreate = (d?: Date) => {
    setEditingId(null);
    setDialogDefault(d ?? new Date());
    setDialogCategory(undefined);
    setDialogOpen(true);
  };
  const openCreateWithCategory = (category: CategoryId) => {
    setEditingId(null);
    setDialogDefault(new Date());
    setDialogCategory(category);
    setDialogOpen(true);
  };
  const openEdit = (e: MockEvent) => {
    if (e.source === "google") {
      setGoogleDetail(e);
      return;
    }
    setEditingId(e.id);
    setDialogCategory(undefined);
    setDialogOpen(true);
  };
  const goNext = () => {
    if (view === "month") setDate((d) => addMonths(d, 1));
    else if (view === "week") setDate((d) => addDays(d, 7));
    else setDate((d) => addDays(d, 1));
  };

  const weekDays = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(date, { weekStartsOn: 1 }),
        end: endOfWeek(date, { weekStartsOn: 1 }),
      }),
    [date],
  );

  const heading =
    view === "month"
      ? format(date, "MMMM yyyy")
      : view === "week"
        ? `${format(weekDays[0], "MMM d")} – ${format(weekDays[6], "MMM d, yyyy")}`
        : format(date, "EEEE, MMM d, yyyy");

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background text-foreground">
      {/* Compact mobile header (under md) */}
      {!panelOpen && (
        <header
          className="md:hidden grid w-full min-w-0 max-w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 text-white shrink-0"
          style={{
            height: 44,
            background:
              "radial-gradient(ellipse at 80% 20%, #ffc338 0%, #fb862a 25%, #7e294d 60%, #251074 100%)",
          }}
        >
          <img src={logo} alt="Kookaflow" style={{ height: 32, width: "auto" }} className="overflow-hidden rounded-[22%] object-contain" />
          <span className="min-w-0 truncate text-center text-sm font-bold">{format(date, "MMM yyyy")}</span>
          <ThemeToggle />
        </header>
      )}

      {/* Desktop hero header */}
      {!panelOpen && (
      <div className="hidden md:block">
      <PageHeader
        title={heading}
        subtitle={`${events.length} events this period`}
        right={
          <>
            <ThemeToggle />
            <Button
              size="sm"
              onClick={() => openCreate(date)}
              className="gap-1.5 bg-white/20 text-white hover:bg-white/30"
            >
              <Plus className="size-4" />
              <span className="hidden sm:inline">Add event</span>
            </Button>
          </>
        }
      >
        <div className="flex items-center gap-1 rounded-full border border-white/20 bg-white/10 p-1 backdrop-blur">
          {(["month", "week", "day"] as ViewMode[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium capitalize transition-all duration-200",
                view === v
                  ? "bg-white/25 text-white shadow"
                  : "text-white/80 hover:text-white",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setDate(new Date())}
          className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
        >
          Today
        </Button>
        <div className="flex items-center rounded-md border border-white/30 bg-white/10">
          <button
            type="button"
            onClick={goPrev}
            className="flex h-11 w-11 items-center justify-center text-white transition-colors hover:bg-white/20"
            aria-label="Previous"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            className="flex h-11 w-11 items-center justify-center border-l border-white/30 text-white transition-colors hover:bg-white/20"
            aria-label="Next"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              <CalendarIcon className="size-4" />
              <span className="hidden sm:inline">{heading}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="end">
            <Calendar
              mode="single"
              selected={date}
              onSelect={(d) => d && setDate(d)}
              initialFocus
              className={cn("p-3 pointer-events-auto")}
            />
          </PopoverContent>
        </Popover>
      </PageHeader>
      </div>
      )}

      {/* Mobile compact controls row */}
      <div className="md:hidden grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-1 border-b border-border px-2 shrink-0" style={{ height: 44 }}>
        <div className="flex w-fit min-w-0 max-w-full items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5">
          {(["month", "week", "day"] as ViewMode[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[12px] font-medium capitalize transition-colors",
                view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous"
            className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-muted"
          >
            <ChevronLeft className="size-4" />
          </button>
          <Button variant="outline" size="sm" onClick={() => setDate(new Date())} className="h-8 px-3 text-xs">
            Today
          </Button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next"
            className="flex size-8 items-center justify-center rounded-md border border-border hover:bg-muted"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {/* Desktop sub header */}
      <div className="hidden md:flex items-center justify-between border-b border-border px-5 py-2.5">
        <h1 className="text-base font-semibold">{heading}</h1>
        <div className="flex items-center gap-3">
          {view === "week" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWeekSummaryOpen(true)}
              className="gap-1.5"
            >
              <CalendarDays className="size-3.5" />
              Week summary
            </Button>
          )}
          <span className="text-xs text-muted-foreground">
            {events.length} events this period
          </span>
        </div>
      </div>

      <WellnessNudgeBanner
        events={events}
        anchor={date}
        onAction={openCreateWithCategory}
      />

      {/* Body */}
      <div
        className="flex min-h-0 min-w-0 flex-1 overflow-hidden transition-[padding] duration-200"
        style={{ paddingBottom: panelOpen ? "28vh" : 0 }}
      >
        <main className="min-w-0 flex-1 overflow-hidden">
          {events.length === 0 && eventsLoading && !hasAnyEvents ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Loading your calendar…
            </div>
          ) : events.length === 0 && !hasAnyEvents ? (
            <EmptyState
              illustration={<KookaburraOnCalendar className="w-full h-auto" />}
              title="Your calendar is empty"
              subtitle="Add your first shift to get started 🦅"
              actionLabel="Add Event"
              onAction={() => openCreate(date)}
            />
          ) : view === "month" ? (
            <MonthView
              cursor={date}
              selected={date}
              events={events}
              openDay={openDay}
              earnings={earnings}
              onSelect={handleDaySelect}
              onEventClick={openEdit}
              onAddShift={setShiftSheetDay}
              onAddEvent={openAddEvent}
              onClosePanel={() => setOpenDay(null)}
            />
          ) : view === "week" ? (
            <WeekAgenda
              days={weekDays}
              events={events}
              openDay={openDay}
              earnings={earnings}
              onDayTap={handleDaySelect}
              onEventClick={openEdit}
              onAddShift={setShiftSheetDay}
              onAddEvent={openAddEvent}
              onClosePanel={() => setOpenDay(null)}
            />
          ) : (
            <DayStatusView
              day={date}
              events={events}
              earnings={earnings}
              onEventClick={openEdit}
              onAddShift={setShiftSheetDay}
              onAddEvent={openAddEvent}
              onAddRest={openAddRest}
            />
          )}
        </main>
        <TodayPanel date={date} events={events} onEventClick={openEdit} />
      </div>

      <EventDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        eventId={editingId}
        defaultStart={dialogDefault}
        defaultCategory={dialogCategory}
      />

      <WeekSummaryDialog
        open={weekSummaryOpen}
        onOpenChange={setWeekSummaryOpen}
        weekAnchor={date}
        events={events}
      />

      <AddShiftSheet
        day={shiftSheetDay}
        events={events}
        onOpenChange={(o) => !o && setShiftSheetDay(null)}
        onCustomTimes={openCustomShift}
      />

      <Dialog
        open={!!googleDetail}
        onOpenChange={(o) => !o && setGoogleDetail(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" className="size-4 text-muted-foreground" fill="currentColor" aria-hidden="true">
                <path d="M19 3h-1V1h-2v2H8V1H6v2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 18H5V8h14v13z" />
              </svg>
              {googleDetail?.title || "(no title)"}
            </DialogTitle>
            <DialogDescription>From Google Calendar · read-only</DialogDescription>
          </DialogHeader>
          {googleDetail && (
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Date:</span>{" "}
                {fmt(googleDetail.start, "EEEE, MMM d, yyyy")}
              </p>
              <p>
                <span className="text-muted-foreground">Time:</span>{" "}
                {fmtTime(googleDetail.start)} – {fmtTime(googleDetail.end)}
              </p>
              {googleDetail.location && (
                <p>
                  <span className="text-muted-foreground">Location:</span>{" "}
                  {googleDetail.location}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            {googleDetail?.externalUrl && (
              <a
                href={googleDetail.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted-foreground underline hover:text-foreground"
              >
                Open in Google Calendar ↗
              </a>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QuickAddFab />
      <QuickAddPanel
        onOpenDetailedEvent={() => {
          openCreate(date);
        }}
      />
    </div>
  );
}

function utcDateAsLocal(iso: string): Date {
  const u = new Date(iso);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
}

function toMockEvent(e: CalendarEvent, look: ResolvedLook): MockEvent {
  // Custom-template shifts have shiftType === "custom" in app state but no
  // matching system shift colour/icon. Surface them as `undefined` so the
  // month/week views fall through to the event's own iconColor + iconName.
  const rawShiftType = e.shift?.shiftType;
  const mockShiftType =
    rawShiftType && rawShiftType !== "custom"
      ? (rawShiftType as MockShiftType)
      : undefined;
  return {
    id: e.id,
    title: look.name,
    // Stored category: drives shift detection and hours/pay totals, never the template.
    category: e.category,
    displayCategory: look.category,
    fromTemplate: look.fromTemplate,
    start: new Date(e.start),
    end: new Date(e.end),
    allDay: !!e.allDay,
    shiftType: mockShiftType,
    location: e.shift?.location,
    notes: e.notes,
    iconName: (look.iconName ?? undefined) as IconName | undefined,
    iconColor: look.colour,
    recurrence: e.recurrencePattern
      ? e.recurrencePattern === "custom"
        ? { kind: "custom", days: (e.recurrenceDays ?? []).map(weekdayKeyToIndex).filter((n): n is number => n != null) }
        : { kind: e.recurrencePattern }
      : { kind: "none" },
  };
}

const WEEKDAY_INDEX: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};
function weekdayKeyToIndex(k: string): number | null {
  return WEEKDAY_INDEX[k] ?? null;
}