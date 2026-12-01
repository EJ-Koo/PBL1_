-- Add search metadata only. Existing diaries, planets, positions and items are preserved.
ALTER TABLE public.stars ADD COLUMN IF NOT EXISTS search_keywords text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.stars ADD COLUMN IF NOT EXISTS search_keywords_hash text;
