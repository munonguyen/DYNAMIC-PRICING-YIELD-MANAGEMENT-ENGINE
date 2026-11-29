-- =====================================================================================
-- Migration V28: Extend court_floor_plans with full Venue Model Spec, Landmarks & Per-Court Metadata
-- =====================================================================================

ALTER TABLE court_floor_plans
    ADD COLUMN IF NOT EXISTS archetype   VARCHAR(40) NOT NULL DEFAULT 'PARALLEL_FACING',
    ADD COLUMN IF NOT EXISTS venue_model JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS landmarks   JSONB NOT NULL DEFAULT '[]'::jsonb;

