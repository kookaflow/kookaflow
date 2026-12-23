# Roadmap

No open tasks.

## Scheduled jobs and database clean-up (23 Dec 2026)
- [ ] Publish so the live site accepts the new scheduled calls (waits on the user's OK; also ships the calendar changes).
- [ ] After publishing: confirm scheduled responses are 200, send a test shift alert to the owner's phone.
- [ ] Finish clearing job history older than 7 days (about 500,000 rows left; 20,000 cleared) with the schedule-history clean-up tool, then reclaim the space and confirm the database size dropped.
- [ ] Daily 7-day trim of job history: plain SQL on the job-history tables is refused, so it needs another route.
- [ ] Stored responses are kept about 6 hours by the system setting, not 7 days; not changed.
- [ ] Re-read the rolled-back transaction count (150,409 at 14:00 UTC 23 Dec) once the jobs succeed.
