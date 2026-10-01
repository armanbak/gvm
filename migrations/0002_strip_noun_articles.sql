-- The article lives in details_json and in its own badge, so a lemma that
-- repeats it ("der Tisch") is stored once, as "Tisch".
UPDATE words
SET lemma = trim(substr(lemma, 5))
WHERE type = 'noun'
  AND (
    lower(lemma) LIKE 'der %'
    OR lower(lemma) LIKE 'die %'
    OR lower(lemma) LIKE 'das %'
  );
