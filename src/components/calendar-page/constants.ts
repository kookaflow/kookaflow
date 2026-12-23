import type { CategoryId, ShiftType } from "@/types/event";

export type IconName = string;

export interface MockEvent {
  id: string;
  title: string;
  category: CategoryId;
  start: Date;
  end: Date;
  shiftType?: ShiftType;
  location?: string;
  notes?: string;
  iconName?: IconName;
  iconColor?: string;
  /** Made from one of the user's shift templates (drawn as a solid chip). */
  fromTemplate?: boolean;
  /** Category for display and life-balance hours; totals keep using `category`. */
  displayCategory?: CategoryId;
  recurrence?: Recurrence;
  isPayday?: boolean;
  source?: "shiftsync" | "google";
  /** All-day flag for events (used to spread multi-day events across days). */
  allDay?: boolean;
  externalUrl?: string;
  /** Google Calendar colour for synced events. */
  googleColor?: string;
}

export type Recurrence =
  | { kind: "none" }
  | { kind: "daily" }
  | { kind: "weekly" }
  | { kind: "fortnightly" }
  | { kind: "custom"; days: number[] }; // 0=Sun..6=Sat