-- Every screen showing faces asks which pictures have changed, so keep that quick to answer.
-- It holds all the columns needed, which spares reading past the photos.
CREATE INDEX IF NOT EXISTS people_changes ON people (cartoon_at, id, version, cartoon);
