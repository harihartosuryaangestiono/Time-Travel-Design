BEGIN;

CREATE TABLE IF NOT EXISTS public.rap_item_components (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  rap_item_id text NOT NULL REFERENCES public.rap_items(id) ON DELETE CASCADE,
  component_type text NOT NULL,
  name text NOT NULL,
  coefficient numeric(15, 4) NOT NULL DEFAULT 1,
  unit text NOT NULL,
  unit_price numeric(15, 2) NOT NULL DEFAULT 0,
  subtotal numeric(15, 2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS rap_item_components_item_idx
  ON public.rap_item_components (rap_item_id);

ALTER TABLE public.rap_item_components ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members view rap_item_components" ON public.rap_item_components;
CREATE POLICY "Org members view rap_item_components"
  ON public.rap_item_components FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.rap_items item
      JOIN public.rap_projects rap ON rap.id = item.rap_id
      WHERE item.id = rap_item_components.rap_item_id
        AND rap.organization_id = get_user_organization_id()
    )
  );

DROP POLICY IF EXISTS "Authorized members manage draft rap_item_components" ON public.rap_item_components;
CREATE POLICY "Authorized members manage draft rap_item_components"
  ON public.rap_item_components FOR ALL
  USING (
    get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rap_items item
      JOIN public.rap_projects rap ON rap.id = item.rap_id
      WHERE item.id = rap_item_components.rap_item_id
        AND rap.organization_id = get_user_organization_id()
        AND rap.status = 'DRAFT'
    )
  )
  WITH CHECK (
    get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1
      FROM public.rap_items item
      JOIN public.rap_projects rap ON rap.id = item.rap_id
      WHERE item.id = rap_item_components.rap_item_id
        AND rap.organization_id = get_user_organization_id()
        AND rap.status = 'DRAFT'
    )
  );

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

  SELECT * INTO v_rab
  FROM public.rab_projects
  WHERE id = p_rab_id
    AND organization_id = v_organization_id
    AND status = 'APPROVED'
    AND is_locked;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RAP requires an approved and locked RAB in this organization';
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

  -- Snapshot komponen RAB ke rap_item_components agar rincian material & upah
  -- tetap terjaga meskipun dokumen RAB sumber diubah atau dihapus di kemudian hari.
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

  -- Fallback dari Master AHSP untuk item RAB yang belum memiliki rab_item_components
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

REVOKE ALL ON FUNCTION public.create_rap_from_rab(text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_rap_from_rab(text, text, numeric) TO authenticated;

-- Backfill snapshot untuk seluruh RAP yang sudah ada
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
WHERE NOT EXISTS (
  SELECT 1
  FROM public.rap_item_components existing
  WHERE existing.rap_item_id = rap_item.id
);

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
JOIN public.rap_projects rap
  ON rap.id = rap_item.rap_id
LEFT JOIN public.rab_items rab_item
  ON rab_item.id = rap_item.rab_item_id
JOIN LATERAL (
  SELECT ahsp.id
  FROM public.master_ahsp ahsp
  WHERE ahsp.organization_id = rap.organization_id
    AND (
      (rab_item.item_code IS NOT NULL AND upper(trim(ahsp.code)) = upper(trim(rab_item.item_code)))
      OR (
        lower(trim(ahsp.name)) = lower(trim(COALESCE(rab_item.item_name, rap_item.item_name)))
        AND lower(trim(ahsp.unit)) = lower(trim(COALESCE(rab_item.unit, rap_item.unit)))
      )
    )
  ORDER BY
    CASE WHEN rab_item.item_code IS NOT NULL AND upper(trim(ahsp.code)) = upper(trim(rab_item.item_code)) THEN 0 ELSE 1 END
  LIMIT 1
) matched_ahsp ON TRUE
JOIN public.master_ahsp_components ahsp_comp
  ON ahsp_comp.ahsp_id = matched_ahsp.id
WHERE NOT EXISTS (
  SELECT 1
  FROM public.rap_item_components existing
  WHERE existing.rap_item_id = rap_item.id
);

COMMIT;

NOTIFY pgrst, 'reload schema';
