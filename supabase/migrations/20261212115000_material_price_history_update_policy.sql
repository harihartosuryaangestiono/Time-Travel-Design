BEGIN;

DROP POLICY IF EXISTS "Authorized members update material_price_history" ON public.material_price_history;
CREATE POLICY "Authorized members update material_price_history"
  ON public.material_price_history FOR UPDATE
  USING (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
  )
  WITH CHECK (
    organization_id = get_user_organization_id()
    AND get_user_role() IN ('OWNER', 'FINANCE', 'PROJECT_MANAGER')
    AND EXISTS (
      SELECT 1 FROM public.master_materials material
      WHERE material.id = material_price_history.material_id
        AND material.organization_id = get_user_organization_id()
        AND lower(material.purchase_unit) = lower(material_price_history.unit)
    )
    AND (
      project_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.projects project
        WHERE project.id = material_price_history.project_id
          AND project.organization_id = get_user_organization_id()
      )
    )
    AND (
      vendor_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.vendors vendor
        WHERE vendor.id = material_price_history.vendor_id
          AND vendor.organization_id = get_user_organization_id()
      )
    )
    AND (
      expense_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.expenses expense
        WHERE expense.id = material_price_history.expense_id
          AND expense.organization_id = get_user_organization_id()
      )
    )
  );

DROP TRIGGER IF EXISTS material_price_history_sync_average ON public.material_price_history;
CREATE CONSTRAINT TRIGGER material_price_history_sync_average
  AFTER INSERT OR UPDATE OR DELETE ON public.material_price_history
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_material_average_price();

COMMIT;
