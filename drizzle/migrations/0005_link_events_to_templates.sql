ALTER TABLE public.events
  ADD COLUMN template_id uuid REFERENCES public.shift_templates(id) ON DELETE SET NULL,
  ADD COLUMN look_customised boolean NOT NULL DEFAULT false;

CREATE INDEX events_template_id_idx ON public.events (template_id);

WITH matches AS (
  SELECT e.id AS event_id, min(t.id::text)::uuid AS template_id, count(*) AS n
  FROM public.events e
  JOIN public.shift_templates t
    ON t.user_id = e.user_id
   AND lower(trim(t.name)) IN (lower(trim(e.title)), lower(trim(coalesce(e.shift_role, ''))))
  WHERE e.shift_type IS NULL
  GROUP BY e.id
)
UPDATE public.events e
SET template_id = m.template_id,
    look_customised = NOT (
      e.icon_color IS NOT DISTINCT FROM t.colour
      AND lower(coalesce(e.icon_name, '')) = lower(coalesce(t.icon_name, ''))
    )
FROM matches m
JOIN public.shift_templates t ON t.id = m.template_id
WHERE m.n = 1 AND e.id = m.event_id;

ALTER TABLE public.user_preferences
  ADD COLUMN time_format_chosen boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_preferences ALTER COLUMN time_format SET DEFAULT '24h';
UPDATE public.user_preferences SET time_format_chosen = true WHERE time_format = '24h';