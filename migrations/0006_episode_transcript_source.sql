-- Episodes remember where their transcript came from: fetched from the
-- publisher's feed ('rss') or pasted by hand ('pasted').

ALTER TABLE episodes ADD COLUMN transcript_source TEXT;
