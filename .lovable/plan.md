# Calendar entries must match their shift template

## What I found (checked in the code and your data)

**B) Why TAFE and Gym look wrong, and Anglican ND and BaptistCare don't (priority, affects phones too)**

- The entries did not lose anything. The TAFE entry on 26 Dec has gold (#D4A017) saved on it, and both Gym entries have green (#22C55E) and the dumbbell saved.
- The calendar has a "readable colour" rule: any colour it judges too light for white text is thrown away and replaced by the life-category colour. Gold and green fail that rule; Anglican pink (#EC4899) and BaptistCare blue (#3B82F6) pass. So TAFE becomes the Work colour (dark blue) and Gym becomes the Rest colour (purple, shown as a pale lavender chip).
- The same rule also hits Pilates, School Holidays and, on another account, a "Day" template. It is in the shared calendar code, so website and phone apps behave the same.
- Gym also shows a moon because non-working templates are saved under the "Rest / Sleep" category, and several screens draw the category icon instead of the entry's icon.

**Your three questions**

- Do entries store a copy? Yes. Each entry copies the template's name, colour, icon and category when created. There is no link back to the template.
- Does editing a template update old entries? No. Old entries keep the old copy.
- Do some add routes skip the template? No route skips it: "+ Add shift", quick add and the event form all copy the template's colour and icon. Repeats copy from the first entry. I found no "Magic add" or copy feature in the code. The event form saves the template name in a separate field, the other two don't, so nothing reliable identifies the template afterwards.

**A) Desktop side Today panel**

Confirmed. It draws every item with its life-category colour and icon (Work = blue briefcase, Rest = purple moon) and never reads the entry's own colour or icon.

**Other points**

- "undefined – undefined": the Shifts list prints start and end times for "No Shift", which has none.
- Time format: calendar views use 24-hour, the side Today panel and Google event details use 12-hour, and the "Time format" setting in More is saved but not used by these screens.
- Today's hours: Gym, Pilates and school events land in "Rest / Sleep" because of the non-working → Rest mapping above.

## The fix

1. **Link entries to templates.** Each entry gets a link to its template. A linked entry shows the template's current name, colour, icon and category, so editing a template updates all its entries, past and future. Colour and icon are saved on the entry only when the user changes them by hand on that entry, and those win over the template. Every add route (Add shift sheet, quick add, event form, repeats) saves the link.
2. **One source for the look.** One shared helper decides name, colour, icon and category for an entry. Month, Week, Day, Day panel, side Today panel, the phone Today page, shift alerts and the edit form all use it. The edit form opens with the template selected and its current look.
3. **Show the real colour.** Remove the rule that swaps light colours for the category colour. Chips keep the chosen colour and switch between white and dark text, whichever is easier to read on it.
4. **Repair existing entries.** One logged step links existing entries to a template by exact name match on the same account. Times, pay and hours are not touched.
   - 29 of 187 entries match a template name, across 3 accounts, none ambiguous.
   - 7 of those are built-in shifts (Morning, Night) that only share a name with a template. I leave them unlinked.
   - 22 get linked. 20 have the same look as their template and will follow it from now on. 2 (School Holidays with a hand-picked icon) keep their own icon as a manual change.
   - Entries whose title was changed can't be matched and stay as they are.
5. **Today's hours.** My choice: non-working items (Gym, Pilates, school events) count as **Personal / Leisure**. Only items in the Rest category count as "Rest / Sleep": rest days, "Add rest time" and events filed under Rest. An entry the user filed under another category (for example Family) keeps it. Work hours and pay are calculated the same way as now.
6. **"No Shift"** shows "All day" when there are no times.
7. **One time format.** One formatter used everywhere, following the "Time format" setting in More, with 24-hour as the default. Needs your OK: every account's setting currently says 12-hour by default even though the calendar shows 24-hour, so I'd set all accounts to 24-hour once (logged). People who prefer 12-hour switch it back in More, and then every screen follows.

## Tests

- A linked entry returns the template's name, colour, icon and category from the shared helper used by every view.
- Changing a template's colour changes its existing entries.
- An entry with a hand-picked colour or icon keeps it after the template changes.
- Non-working template items count as Personal, not Rest; rest items count as Rest.
- "No Shift" label with no times reads "All day".
- Time formatter: 24-hour by default, 12-hour when chosen.
- Totals unchanged: month hours and pay for a fixed set of entries are identical before and after linking. I'll also read December for your account before and after the repair and confirm it still shows 169h.

## Going live

- Publish: database link, repair, and all website screens.
- New iOS and Android builds: the same fixes inside the phone apps. Until then the phone apps keep the wrong colours, but nothing breaks.

## Technical details

- Migration: `events.template_id uuid null` referencing `shift_templates(id) on delete set null`, index on it; backfill by `lower(trim(name))` match on `title` or `shift_role` where `shift_type is null`; clear `icon_color`/`icon_name` on linked rows where they equal the template's; set `user_preferences.time_format` default to `'24h'` and update existing rows.
- `src/lib/entryLook.ts` (new, pure): `resolveEntryLook(event, templatesById)` → `{ name, colour, iconName, category, isTemplate }`; tests beside it. Template category mapping: working/leave → work, non_working → personal.
- `src/lib/shiftConfig.ts`: drop `ensureReadableBadgeColour` from the calendar path; `badgeTextColour` picks the higher-contrast text.
- `src/lib/timeFormat.ts` (new) + hook over `use-user-settings`; replace every `format(…, "HH:mm")` / `"h:mm a"` in calendar-page, today, calendar and notifications components.
- Carry `templateId` through `events.functions.ts`, `EventsProvider.tsx`, `StampProvider.buildDraftFromStamp`, `AddShiftSheet`, `EventForm`, the calendar route's event mapping and recurrence copies.
- Update `agendaShared.tsx` (`itemName`, `itemColour`, new `ItemIcon`), `TodayPanel.tsx`, `DayStatusView.tsx`, `DayPanel.tsx`, `WeekAgenda.tsx`, `MonthView.tsx`, `today/ShiftCard.tsx`, `today/TodayEventsList.tsx`, `ShiftAlertWatcher.tsx`, `_authenticated.shifts.tsx`.
- `isShift`/`isWorkedShift`/`periodTotals` in `calendarAgenda.ts` stay as they are, reading the stored category, so totals cannot move.

## Optional ideas

- Use the template look in reminder emails and push messages.
