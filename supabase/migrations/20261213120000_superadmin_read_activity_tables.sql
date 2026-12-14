-- Let superadmins read audience activity so the Overview can count it.
--
-- The Overview reads caption votes, caption requests, shares, screenshots, and
-- study activity with the signed-in admin's JWT. These tables only had
-- "own rows" read policies, so an admin saw none of other people's activity and
-- Active people, Scored votes, and Study votes read 0 across the full history
-- (the owner-run v_caption_controversy view confirms thousands of votes exist).
--
-- This adds one permissive SELECT policy per table. Policies are OR-ed, so the
-- existing per-user policies and all write access are unchanged. No
-- service-role key is needed. Run it in the project's SQL Editor.

BEGIN;

DO $activity_reads$
DECLARE
  table_name text;
  table_oid regclass;
BEGIN
  IF to_regprocedure('public.is_superadmin(uuid)') IS NULL THEN
    RAISE EXCEPTION 'public.is_superadmin(uuid) is missing. Complete the schema restore first.';
  END IF;

  FOREACH table_name IN ARRAY ARRAY[
    'caption_votes',
    'caption_requests',
    'shares',
    'screenshots',
    'study_participations',
    'study_caption_vote_events'
  ]
  LOOP
    table_oid := to_regclass(format('public.%I', table_name));
    IF table_oid IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', table_name);

    -- Without RLS the grant alone is enough.
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = table_oid) THEN
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_policy
      WHERE polrelid = table_oid
        AND polname = 'Superadmins can read activity'
    ) THEN
      CONTINUE;
    END IF;

    EXECUTE format(
      'CREATE POLICY "Superadmins can read activity" ON public.%I
       FOR SELECT TO authenticated
       USING (
         (SELECT public.is_superadmin(auth.uid()))
         AND coalesce(((SELECT auth.jwt()) ->> ''is_anonymous'')::boolean, false) IS FALSE
       )',
      table_name
    );
  END LOOP;
END;
$activity_reads$;

COMMIT;

-- Display the policies created. Refresh the Overview afterwards.
SELECT tablename AS table_name, policyname, roles, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND policyname = 'Superadmins can read activity'
ORDER BY tablename;
