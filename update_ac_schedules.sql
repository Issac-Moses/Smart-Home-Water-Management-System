-- Modify the existing ac_schedules table to support independent AC scheduling
-- This adds the target_ac column which stores which AC the schedule belongs to.
-- Possible values: '1' (AC 1), '2' (AC 2), or 'both'

ALTER TABLE public.ac_schedules 
ADD COLUMN IF NOT EXISTS target_ac VARCHAR DEFAULT '1';

-- Update Realtime publication if it was somehow lost (optional, just to be safe)
ALTER PUBLICATION supabase_realtime ADD TABLE public.ac_schedules;
