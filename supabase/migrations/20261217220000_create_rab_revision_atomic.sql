BEGIN;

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
    RAISE EXCEPTION 'Role tidak memiliki izin untuk membuat revisi RAB';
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
  IF v_source.status <> 'APPROVED' OR NOT v_source.is_locked THEN
    RAISE EXCEPTION 'Revisi hanya dapat dibuat dari RAB yang sudah approved dan terkunci';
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
    v_source.title || ' (Revisi V' || v_next_version || ')',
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
    'Dibuat dari versi ' || v_source.version,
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

REVOKE ALL ON FUNCTION public.create_rab_revision(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_rab_revision(text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
