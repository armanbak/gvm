-- Remove the podcasts feature. Episode sections go first (their links follow
-- through the section_words cascade while the words themselves stay in the
-- library); the auto-created Podcasts category goes only when left empty;
-- the episodes table and its indexes die with the DROP.
DELETE FROM sections WHERE id IN (SELECT section_id FROM episodes);
DELETE FROM categories
WHERE lower(name) = 'podcasts'
  AND NOT EXISTS (SELECT 1 FROM sections WHERE sections.category_id = categories.id);
DROP TABLE episodes;
