BEGIN;

DROP POLICY IF EXISTS "Authorized members delete draft rap_projects"
  ON public.rap_projects;

DROP POLICY IF EXISTS "Owners delete rap_projects"
  ON public.rap_projects;

CREATE POLICY "Owners delete rap_projects"
  ON public.rap_projects FOR DELETE
  USING (
    organization_id = get_user_organization_id()
    AND get_user_role() = 'OWNER'
  );

COMMIT;
