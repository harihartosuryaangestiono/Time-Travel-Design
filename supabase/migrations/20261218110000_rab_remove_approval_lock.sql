BEGIN;

UPDATE public.rab_projects
SET status = 'DRAFT',
    is_locked = false,
    approved_by = NULL,
    approved_at = NULL
WHERE status <> 'DRAFT'
   OR is_locked
   OR approved_by IS NOT NULL
   OR approved_at IS NOT NULL;

ALTER TABLE public.rab_projects
  DROP CONSTRAINT IF EXISTS rab_projects_draft_only_check,
  DROP CONSTRAINT IF EXISTS rab_projects_unlocked_check;

ALTER TABLE public.rab_projects
  ADD CONSTRAINT rab_projects_draft_only_check CHECK (status = 'DRAFT'),
  ADD CONSTRAINT rab_projects_unlocked_check CHECK (is_locked = false);

DROP POLICY IF EXISTS "Authorized members update editable rab_projects" ON public.rab_projects;
DROP POLICY IF EXISTS "Authorized members update rab_projects" ON public.rab_projects;
DROP POLICY IF EXISTS "Owners and project managers delete editable rab_projects" ON public.rab_projects;
DROP POLICY IF EXISTS "Owners and project managers delete rab_projects" ON public.rab_projects;

CREATE POLICY "Authorized members update rab_projects"
  ON public.rab_projects FOR UPDATE
  USING (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
  )
  WITH CHECK (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.projects project
      WHERE project.id = rab_projects.project_id
        AND project.organization_id = get_user_organization_id()
    )
  );

CREATE POLICY "Owners and project managers delete rab_projects"
  ON public.rab_projects FOR DELETE
  USING (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'PROJECT_MANAGER')
  );

DROP POLICY IF EXISTS "Authorized members create rab_items" ON public.rab_items;
DROP POLICY IF EXISTS "Authorized members update editable rab_items" ON public.rab_items;
DROP POLICY IF EXISTS "Authorized members update rab_items" ON public.rab_items;
DROP POLICY IF EXISTS "Authorized members delete editable rab_items" ON public.rab_items;
DROP POLICY IF EXISTS "Authorized members delete rab_items" ON public.rab_items;

CREATE POLICY "Authorized members create rab_items"
  ON public.rab_items FOR INSERT
  WITH CHECK (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rab_projects rab
      WHERE rab.id = rab_items.rab_id
        AND rab.organization_id = get_user_organization_id()
    )
  );

CREATE POLICY "Authorized members update rab_items"
  ON public.rab_items FOR UPDATE
  USING (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rab_projects rab
      WHERE rab.id = rab_items.rab_id
        AND rab.organization_id = get_user_organization_id()
    )
  )
  WITH CHECK (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rab_projects rab
      WHERE rab.id = rab_items.rab_id
        AND rab.organization_id = get_user_organization_id()
    )
  );

CREATE POLICY "Authorized members delete rab_items"
  ON public.rab_items FOR DELETE
  USING (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rab_projects rab
      WHERE rab.id = rab_items.rab_id
        AND rab.organization_id = get_user_organization_id()
    )
  );

DROP POLICY IF EXISTS "Authorized members manage editable rab_item_components" ON public.rab_item_components;
DROP POLICY IF EXISTS "Authorized members manage rab_item_components" ON public.rab_item_components;
DROP POLICY IF EXISTS "Org staff manage rab_item_components" ON public.rab_item_components;

CREATE POLICY "Authorized members manage rab_item_components"
  ON public.rab_item_components FOR ALL
  USING (
    get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rab_items item
      JOIN public.rab_projects rab ON rab.id = item.rab_id
      WHERE item.id = rab_item_components.rab_item_id
        AND item.organization_id = get_user_organization_id()
        AND rab.organization_id = get_user_organization_id()
    )
  )
  WITH CHECK (
    get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rab_items item
      JOIN public.rab_projects rab ON rab.id = item.rab_id
      WHERE item.id = rab_item_components.rab_item_id
        AND item.organization_id = get_user_organization_id()
        AND rab.organization_id = get_user_organization_id()
    )
  );

DROP POLICY IF EXISTS "Authorized members create rap_projects" ON public.rap_projects;

CREATE POLICY "Authorized members create rap_projects"
  ON public.rap_projects FOR INSERT
  WITH CHECK (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.projects project
      WHERE project.id = rap_projects.project_id
        AND project.organization_id = get_user_organization_id()
    )
    AND (
      rap_projects.rab_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.rab_projects rab
        WHERE rab.id = rap_projects.rab_id
          AND rab.organization_id = get_user_organization_id()
          AND rab.project_id = rap_projects.project_id
      )
    )
  );

CREATE OR REPLACE FUNCTION public.create_rab_revision(p_rab_id text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_organization_id text;
  v_source public.rab_projects%ROWTYPE;
  v_revision public.rab_projects%ROWTYPE;
  v_item public.rab_items%ROWTYPE;
  v_revision_item_id text;
  v_next_version integer;
  v_base_rab_number text;
BEGIN
  v_organization_id := get_user_organization_id();
  IF v_organization_id IS NULL
    OR get_user_role() NOT IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER') THEN
    RAISE EXCEPTION 'Role tidak memiliki izin untuk membuat alternatif RAB';
  END IF;

  SELECT *
  INTO v_source
  FROM public.rab_projects
  WHERE id = p_rab_id
    AND organization_id = v_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RAB tidak ditemukan di organisasi ini';
  END IF;

  PERFORM 1
  FROM public.projects
  WHERE id = v_source.project_id
    AND organization_id = v_organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proyek RAB tidak ditemukan di organisasi ini';
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_next_version
  FROM public.rab_projects
  WHERE organization_id = v_organization_id
    AND project_id = v_source.project_id;

  v_base_rab_number := regexp_replace(v_source.rab_number, '-V[0-9]+$', '');

  INSERT INTO public.rab_projects (
    organization_id,
    project_id,
    rab_number,
    title,
    client_name,
    project_location,
    date,
    version,
    status,
    is_locked,
    profit_type,
    profit_percentage,
    overhead_percentage,
    contingency_percentage,
    tax_percentage,
    notes,
    created_by
  )
  VALUES (
    v_organization_id,
    v_source.project_id,
    v_base_rab_number || '-V' || v_next_version,
    v_source.title || ' (Alternatif V' || v_next_version || ')',
    v_source.client_name,
    v_source.project_location,
    now(),
    v_next_version,
    'DRAFT',
    false,
    v_source.profit_type,
    v_source.profit_percentage,
    v_source.overhead_percentage,
    v_source.contingency_percentage,
    v_source.tax_percentage,
    'Alternatif dari versi ' || v_source.version,
    auth.uid()::text
  )
  RETURNING * INTO v_revision;

  FOR v_item IN
    SELECT *
    FROM public.rab_items
    WHERE rab_id = v_source.id
      AND organization_id = v_organization_id
    ORDER BY sort_order, id
  LOOP
    INSERT INTO public.rab_items (
      organization_id,
      rab_id,
      division,
      sub_division,
      item_code,
      item_name,
      notes,
      unit,
      volume,
      material_unit_cost,
      labor_unit_cost,
      equipment_unit_cost,
      unit_hpp,
      total_hpp,
      unit_price,
      total_price,
      sort_order
    )
    VALUES (
      v_organization_id,
      v_revision.id,
      v_item.division,
      v_item.sub_division,
      v_item.item_code,
      v_item.item_name,
      v_item.notes,
      v_item.unit,
      v_item.volume,
      v_item.material_unit_cost,
      v_item.labor_unit_cost,
      v_item.equipment_unit_cost,
      v_item.unit_hpp,
      v_item.total_hpp,
      v_item.unit_price,
      v_item.total_price,
      v_item.sort_order
    )
    RETURNING id INTO v_revision_item_id;

    INSERT INTO public.rab_item_components (
      rab_item_id,
      component_type,
      name,
      coefficient,
      unit,
      unit_price,
      subtotal
    )
    SELECT
      v_revision_item_id,
      component_type,
      name,
      coefficient,
      unit,
      unit_price,
      subtotal
    FROM public.rab_item_components
    WHERE rab_item_id = v_item.id;
  END LOOP;

  RETURN v_revision.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_rap_from_rab(
  p_rab_id text,
  p_rap_number text,
  p_target_savings_percent numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_organization_id text;
  v_profile_id text;
  v_role text;
  v_rab public.rab_projects%ROWTYPE;
  v_rap public.rap_projects%ROWTYPE;
  v_multiplier numeric;
  v_version integer;
  v_total_budget numeric(15, 2);
BEGIN
  v_organization_id := get_user_organization_id();
  v_profile_id := auth.uid()::text;
  v_role := get_user_role();

  IF v_organization_id IS NULL OR v_profile_id IS NULL
     OR v_role NOT IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER') THEN
    RAISE EXCEPTION 'Unauthorized to create RAP';
  END IF;
  IF NULLIF(trim(p_rap_number), '') IS NULL
     OR p_target_savings_percent IS NULL
     OR p_target_savings_percent < 0 OR p_target_savings_percent > 30 THEN
    RAISE EXCEPTION 'Invalid RAP number or target savings percentage';
  END IF;

  SELECT *
  INTO v_rab
  FROM public.rab_projects
  WHERE id = p_rab_id
    AND organization_id = v_organization_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RAB tidak ditemukan di organisasi ini';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.rab_items
    WHERE rab_id = v_rab.id AND organization_id = v_organization_id
  ) THEN
    RAISE EXCEPTION 'RAB must contain at least one item';
  END IF;

  v_multiplier := 1 - (p_target_savings_percent / 100);
  SELECT COALESCE(SUM(
    ROUND((
      ROUND(material_unit_cost * v_multiplier, 2)
      + ROUND(labor_unit_cost * v_multiplier, 2)
      + ROUND(equipment_unit_cost * v_multiplier, 2)
    ) * volume, 2)
  ), 0)
  INTO v_total_budget
  FROM public.rab_items
  WHERE rab_id = v_rab.id AND organization_id = v_organization_id;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_version
  FROM public.rap_projects
  WHERE organization_id = v_organization_id AND project_id = v_rab.project_id;

  INSERT INTO public.rap_projects (
    organization_id, project_id, rab_id, rap_number, title, version, status,
    total_planned_budget, target_savings, notes, created_by
  ) VALUES (
    v_organization_id, v_rab.project_id, v_rab.id, trim(p_rap_number),
    'RAP - ' || v_rab.title, v_version, 'DRAFT', v_total_budget,
    GREATEST(0, v_rab.total_hpp - v_total_budget),
    'Diturunkan dari ' || v_rab.rab_number || ' dengan target efisiensi '
      || p_target_savings_percent || '%',
    v_profile_id
  )
  RETURNING * INTO v_rap;

  INSERT INTO public.rap_items (
    rap_id, rab_item_id, division, sub_division, item_name, unit, volume,
    target_material_cost, target_labor_cost, target_equipment_cost,
    target_unit_price, total_budget, procurement_schedule, execution_schedule,
    pic_name, sort_order
  )
  SELECT
    v_rap.id,
    item.id,
    item.division,
    item.sub_division,
    item.item_name,
    item.unit,
    item.volume,
    ROUND(item.material_unit_cost * v_multiplier, 2),
    ROUND(item.labor_unit_cost * v_multiplier, 2),
    ROUND(item.equipment_unit_cost * v_multiplier, 2),
    ROUND(item.material_unit_cost * v_multiplier, 2)
      + ROUND(item.labor_unit_cost * v_multiplier, 2)
      + ROUND(item.equipment_unit_cost * v_multiplier, 2),
    ROUND((
      ROUND(item.material_unit_cost * v_multiplier, 2)
      + ROUND(item.labor_unit_cost * v_multiplier, 2)
      + ROUND(item.equipment_unit_cost * v_multiplier, 2)
    ) * item.volume, 2),
    'Minggu ke-1 s/d ke-2',
    'Sesuai milestone',
    'Site Manager',
    item.sort_order
  FROM public.rab_items item
  WHERE item.rab_id = v_rab.id
    AND item.organization_id = v_organization_id;

  INSERT INTO public.rap_item_components (
    rap_item_id, component_type, name, coefficient, unit, unit_price, subtotal
  )
  SELECT
    rap_item.id,
    comp.component_type,
    comp.name,
    comp.coefficient,
    comp.unit,
    comp.unit_price,
    comp.subtotal
  FROM public.rap_items rap_item
  JOIN public.rab_item_components comp
    ON comp.rab_item_id = rap_item.rab_item_id
  WHERE rap_item.rap_id = v_rap.id;

  INSERT INTO public.rap_item_components (
    rap_item_id, component_type, name, coefficient, unit, unit_price, subtotal
  )
  SELECT
    rap_item.id,
    ahsp_comp.component_type,
    ahsp_comp.name,
    ahsp_comp.coefficient,
    ahsp_comp.unit,
    ahsp_comp.unit_price,
    ahsp_comp.subtotal
  FROM public.rap_items rap_item
  JOIN public.rab_items rab_item
    ON rab_item.id = rap_item.rab_item_id
   AND rab_item.organization_id = v_organization_id
  JOIN LATERAL (
    SELECT ahsp.id
    FROM public.master_ahsp ahsp
    WHERE ahsp.organization_id = v_organization_id
      AND (
        (rab_item.item_code IS NOT NULL AND upper(trim(ahsp.code)) = upper(trim(rab_item.item_code)))
        OR (lower(trim(ahsp.name)) = lower(trim(rab_item.item_name)) AND lower(trim(ahsp.unit)) = lower(trim(rab_item.unit)))
      )
    ORDER BY
      CASE WHEN rab_item.item_code IS NOT NULL AND upper(trim(ahsp.code)) = upper(trim(rab_item.item_code)) THEN 0 ELSE 1 END
    LIMIT 1
  ) matched_ahsp ON TRUE
  JOIN public.master_ahsp_components ahsp_comp
    ON ahsp_comp.ahsp_id = matched_ahsp.id
  WHERE rap_item.rap_id = v_rap.id
    AND NOT EXISTS (
      SELECT 1
      FROM public.rap_item_components existing
      WHERE existing.rap_item_id = rap_item.id
    );

  RETURN to_jsonb(v_rap);
END;
$$;

REVOKE ALL ON FUNCTION public.create_rab_revision(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_rab_revision(text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_rap_from_rab(text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_rap_from_rab(text, text, numeric) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
