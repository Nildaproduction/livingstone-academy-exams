-- Automation & Intelligence release: additive private recovery storage + guarded cleanup.
CREATE SCHEMA IF NOT EXISTS la_exam_admin_private;
REVOKE ALL ON SCHEMA la_exam_admin_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA la_exam_admin_private TO authenticated;
CREATE TABLE IF NOT EXISTS la_exam_admin_private.pre_release_exam_snapshot (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT now(),
 exams jsonb NOT NULL,
 attempts jsonb NOT NULL,
 assignments jsonb NOT NULL
);
ALTER TABLE la_exam_admin_private.pre_release_exam_snapshot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE la_exam_admin_private.pre_release_exam_snapshot FROM PUBLIC, anon, authenticated;
-- Snapshot only the three affected tables; remains in the private database.
-- This is not a full disaster-recovery backup.
INSERT INTO la_exam_admin_private.pre_release_exam_snapshot(exams,attempts,assignments)
SELECT
 coalesce((select jsonb_agg(to_jsonb(e)) from la_private.exams e),'[]'::jsonb),
 coalesce((select jsonb_agg(to_jsonb(a)) from la_private.attempts a),'[]'::jsonb),
 coalesce((select jsonb_agg(to_jsonb(x)) from la_private.assignments x),'[]'::jsonb);
CREATE TABLE IF NOT EXISTS la_exam_admin_private.test_exam_cleanup_log (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('delete_test_exam','delete_test_attempt')),
 target_id uuid NOT NULL,
 exam_id uuid NOT NULL,
 deleted_attempts integer NOT NULL CHECK(deleted_attempts >= 0),
 recovery_payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE la_exam_admin_private.test_exam_cleanup_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE la_exam_admin_private.test_exam_cleanup_log FROM PUBLIC, anon, authenticated;
-- This RPC intentionally uses the existing server-side teacher authorization,
-- never browser role flags or user-editable metadata.
CREATE OR REPLACE FUNCTION la_exam_admin_private.cleanup(p_action text, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
 u uuid := auth.uid();
 target uuid;
 parent_exam uuid;
 n integer := 0;
 rec la_private.attempts%ROWTYPE;
 snapshot jsonb;
BEGIN
 IF u IS NULL OR (public.la_portal('profile','{}'::jsonb)->>'teacher') IS DISTINCT FROM 'true' THEN
   RAISE EXCEPTION 'Teacher only';
 END IF;
 IF (p_data->'confirm_test') IS DISTINCT FROM 'true'::jsonb THEN
   RAISE EXCEPTION 'Confirm that this is a test record';
 END IF;
 target := (p_data->>'id')::uuid;
 IF target IS NULL THEN RAISE EXCEPTION 'Record required'; END IF;
 IF p_action = 'delete_test_exam' THEN
   -- Exclusive parent row lock serializes against FK references from new starts.
   SELECT e.id INTO parent_exam FROM la_private.exams e
       WHERE e.id=target AND e.kind <> 'legacy-practice' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Test examination not found'; END IF;
   PERFORM a.id FROM la_private.attempts a WHERE a.exam_id=target ORDER BY a.id FOR UPDATE;
   IF EXISTS(SELECT 1 FROM la_private.attempts a WHERE a.exam_id=target AND (a.submitted_at IS NOT NULL OR a.released IS TRUE)) THEN
     RAISE EXCEPTION 'Submitted and released work is protected';
   END IF;
   SELECT jsonb_build_object('exam',(select to_jsonb(e) from la_private.exams e where e.id=target),
     'attempts',coalesce((select jsonb_agg(to_jsonb(a)) from la_private.attempts a where a.exam_id=target),'[]'::jsonb),
     'assignments',coalesce((select jsonb_agg(to_jsonb(x)) from la_private.assignments x where x.exam_id=target),'[]'::jsonb))
     INTO snapshot;
   DELETE FROM la_private.attempts WHERE exam_id=target;
   GET DIAGNOSTICS n = ROW_COUNT;
   DELETE FROM la_private.assignments WHERE exam_id=target;
   DELETE FROM la_private.exams WHERE id=target;
 ELSIF p_action = 'delete_test_attempt' THEN
   SELECT * INTO rec FROM la_private.attempts a WHERE a.id=target FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Test attempt not found'; END IF;
   IF rec.submitted_at IS NOT NULL OR rec.released IS TRUE THEN
     RAISE EXCEPTION 'Submitted and released work is protected';
   END IF;
   parent_exam := rec.exam_id;
   snapshot := jsonb_build_object('attempt',to_jsonb(rec));
   DELETE FROM la_private.attempts WHERE id=target;
   GET DIAGNOSTICS n = ROW_COUNT;
 ELSE
   RAISE EXCEPTION 'Unknown cleanup action';
 END IF;
 INSERT INTO la_exam_admin_private.test_exam_cleanup_log(actor,action,target_id,exam_id,deleted_attempts,recovery_payload)
 VALUES(u,p_action,target,parent_exam,n,snapshot);
 RETURN jsonb_build_object('deleted',true,'deleted_attempts',n);
END
$fn$;
REVOKE ALL ON FUNCTION la_exam_admin_private.cleanup(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION la_exam_admin_private.cleanup(text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.la_exam_test_cleanup(p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $wrapper$ SELECT la_exam_admin_private.cleanup(p_action,p_data); $wrapper$;
REVOKE ALL ON FUNCTION public.la_exam_test_cleanup(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.la_exam_test_cleanup(text,jsonb) TO authenticated;
