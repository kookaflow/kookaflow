ALTER TABLE public.scheduled_push_alerts ADD COLUMN IF NOT EXISTS expired_at timestamptz;
COMMENT ON COLUMN public.scheduled_push_alerts.expired_at IS 'Set when an alert was too late to send (more than 15 minutes past fire_at); such alerts are never sent.';
UPDATE public.scheduled_push_alerts SET expired_at = now() WHERE sent_at IS NULL AND fire_at < now();