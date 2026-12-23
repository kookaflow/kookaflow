export type CategoryId =
  | "work"
  | "business"
  | "rest"
  | "wellness"
  | "exercise"
  | "social"
  | "family"
  | "personal"
  | "travel";

export type ShiftType =
  | "morning"
  | "afternoon"
  | "night"
  | "oncall"
  | "split"
  | "side_hustle"
  | "sick_leave"
  | "annual_leave"
  | "travel"
  | "payday"
  | "custom";

export interface SplitShiftMeta {
  firstStart: string; // "HH:mm"
  firstEnd: string;
  breakMinutes: number;
  secondStart: string;
  secondEnd: string;
}

export interface ShiftMeta {
  shiftType: ShiftType;
  role: string;
  location: string;
  split?: SplitShiftMeta;
  /** Free-text label when shiftType is "custom" */
  customLabel?: string;
}

export type GradientId =
  | "sunrise"
  | "ocean"
  | "forest"
  | "lavender"
  | "slate"
  | "coral";

export type RecurrencePattern = "daily" | "weekly" | "fortnightly" | "custom";

/** Scope choices when deleting an occurrence of a recurring event. */
export type RecurringDeleteMode = "single" | "future" | "all";

export interface CalendarEvent {
  id: string;
  title: string;
  category: CategoryId;
  start: string; // ISO
  end: string; // ISO
  allDay: boolean;
  icon?: string;
  iconName?: string;
  iconGradient?: GradientId;
  iconColor?: string;
  colorTag?: string;
  /** Shift template this entry was made from, if any. */
  templateId?: string | null;
  /** True when the colour or icon was picked by hand on this entry. */
  lookCustomised?: boolean;
  notes?: string;
  shift?: ShiftMeta;
  isPayday?: boolean;
  travelDurationMinutes?: number | null;
  recurrencePattern?: RecurrencePattern | null;
  recurrenceDays?: string[] | null;
  recurrenceEndDate?: string | null;
  /** Local dates (yyyy-MM-dd) of individual occurrences the user deleted. */
  recurrenceExcludedDates?: string[] | null;
  createdAt: string;
  updatedAt: string;
}

export type EventDraft = Omit<CalendarEvent, "id" | "createdAt" | "updatedAt">;