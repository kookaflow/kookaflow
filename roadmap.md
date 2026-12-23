# Roadmap

No open tasks.

## Scheduled jobs and database clean-up (23 Dec 2026)
- [ ] Owner to confirm the test shift alert (sent 14:30 UTC 23 Dec) showed on the phone.
- [ ] Old CRON_SECRET still in project secrets: removal was declined; no code uses it.
- [ ] No automatic 7-day trim of job history is possible from here (job-history tables refuse SQL, functions and SQL cron jobs); clear on request with the schedule-history clean-up tool, or make shift alerts event-driven.
- [ ] Rolled-back transaction count still creeping (150,461 at 15:07 UTC 23 Dec); cause not identified.
