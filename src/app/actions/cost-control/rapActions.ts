"use server";

import { revalidatePath } from "next/cache";
import { requireAuthUser } from "@/lib/auth/auth";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit/auditLogger";
import { convertMaterialQuantityToUsageUnit } from "@/lib/cost-control/materialUnits";
import {
  buildRapTakeoff,
  normalizeAhspMatchText,
  normalizeAhspUnit,
  type MaterialTakeoffBreakdown,
  type RawRabComponentRow,
} from "@/lib/cost-control/rapTakeoff";

const RAP_EDITOR_ROLES = ["OWNER", "FINANCE", "PROJECT_MANAGER"];

function assertRapEditor(role: string) {
  if (!RAP_EDITOR_ROLES.includes(role)) {
    throw new Error("Hanya Owner, Finance, atau Project Manager yang dapat mengelola RAP.");
  }
}

export interface RapItemComponent {
  id: string;
  component_type: "MATERIAL" | "LABOR" | "EQUIPMENT";
  name: string;
  coefficient: number;
  unit: string;
  unit_price: number;
  subtotal: number;
  base_quantity: number;
  waste_percent: number;
  planned_quantity: number;
  planned_total_cost: number;
}

export interface ProjectMaterialTakeoffItem {
  name: string;
  unit: string;
  total_base_qty: number;
  waste_percent: number;
  total_planned_qty: number;
  unit_price: number;
  total_cost: number;
  used_in_items: string[];
  breakdowns: MaterialTakeoffBreakdown[];
}

export interface ProjectLaborTakeoffItem {
  name: string;
  unit: string;
  total_volume: number;
  unit_rate: number;
  total_cost: number;
  used_in_items: string[];
}

export interface RapWorkItem {
  id: string;
  rap_id: string;
  rab_item_id?: string | null;
  division: string;
  sub_division?: string | null;
  item_name: string;
  unit: string;
  volume: number;
  target_material_cost: number;
  target_labor_cost: number;
  target_equipment_cost: number;
  target_unit_price: number;
  total_budget: number;
  procurement_schedule?: string | null;
  execution_schedule?: string | null;
  pic_name?: string | null;
  sort_order: number;
  components?: RapItemComponent[];
}

export interface RapProjectItem {
  id: string;
  organization_id: string;
  project_id: string;
  rab_id?: string | null;
  rap_number: string;
  title: string;
  version: number;
  status: "DRAFT" | "APPROVED" | "ACTIVE" | "COMPLETED";
  total_planned_budget: number;
  target_savings: number;
  total_material_budget?: number;
  total_labor_budget?: number;
  material_takeoff?: ProjectMaterialTakeoffItem[];
  labor_takeoff?: ProjectLaborTakeoffItem[];
  notes?: string | null;
  created_at: string;
  project?: { id: string; name: string; code: string };
  rab?: { rab_number: string; title: string; grand_total: number };
  items?: RapWorkItem[];
}

export interface BudgetVsActualComparison {
  projectId: string;
  projectName: string;
  projectCode: string;
  contractValue: number;
  rabTotal: number | null;
  rapTotal: number | null;
  actualMaterialCost: number;
  actualLaborCost: number;
  actualOtherCost: number;
  totalActualCost: number;
  costVarianceVsRap: number | null; // positive = under budget / savings, negative = overrun
  costVarianceVsRab: number | null;
  forecastFinalCost: number | null;
  projectedProfit: number | null;
  projectedMarginPercent: number | null;
  items: Array<{
    division: string;
    item_name: string;
    unit: string;
    volume: number;
    rap_budget: number;
    actual_cost: number | null;
    variance: number | null;
    status: "ON_BUDGET" | "NEAR_LIMIT" | "OVER_BUDGET" | "UNALLOCATED";
  }>;
}

// ----------------------------------------------------
// 1. RAP PROJECTS & ITEMS
// ----------------------------------------------------

export async function getRapProjects(projectId?: string): Promise<RapProjectItem[]> {
  const user = await requireAuthUser();
  const supabase = await createClient();

  let query = supabase
    .from("rap_projects")
    .select(`
      *,
      project:projects(id, name, code),
      rab:rab_projects(rab_number, title, grand_total)
    `)
    .eq("organization_id", user.organizationId)
    .order("created_at", { ascending: false });

  if (projectId && projectId !== "ALL") {
    query = query.eq("project_id", projectId);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Gagal memuat daftar RAP: ${error.message}`);

  return (data || []).map((r: any) => ({
    ...r,
    total_planned_budget: Number(r.total_planned_budget),
    target_savings: Number(r.target_savings),
    rab: r.rab ? { ...r.rab, grand_total: Number(r.rab.grand_total) } : undefined,
  }));
}

export async function getRapProjectDetail(
  rapId: string,
  options?: { wastePercent?: number },
): Promise<RapProjectItem> {
  const user = await requireAuthUser();
  const supabase = await createClient();

  const { data: rap, error } = await supabase
    .from("rap_projects")
    .select(`
      *,
      project:projects(id, name, code),
      rab:rab_projects(id, rab_number, title, grand_total),
      items:rap_items(*)
    `)
    .eq("id", rapId)
    .eq("organization_id", user.organizationId)
    .single();

  if (error || !rap) throw new Error(`RAP tidak ditemukan: ${error?.message}`);

  const rawItems = rap.items || [];
  const rapItemIds = rawItems.map((i: any) => i.id).filter(Boolean) as string[];
  const rabItemIds = Array.from(
    new Set(rawItems.map((i: any) => i.rab_item_id).filter(Boolean)),
  ) as string[];

  const componentsByRapItemId: Record<string, RawRabComponentRow[]> = {};
  if (rapItemIds.length > 0) {
    const { data: rapComps, error: rapCompsError } = await supabase
      .from("rap_item_components")
      .select("*")
      .in("rap_item_id", rapItemIds);

    if (rapCompsError) {
      const code = (rapCompsError as { code?: string }).code;
      if (code !== "42P01" && code !== "PGRST205") {
        throw new Error(`Gagal memuat snapshot komponen RAP: ${rapCompsError.message}`);
      }
    } else {
      for (const comp of rapComps || []) {
        if (!componentsByRapItemId[comp.rap_item_id]) {
          componentsByRapItemId[comp.rap_item_id] = [];
        }
        componentsByRapItemId[comp.rap_item_id].push(comp as RawRabComponentRow);
      }
    }
  }

  const componentsByRabItemId: Record<string, RawRabComponentRow[]> = {};
  const rabMetaById = new Map<string, { id: string; item_code?: string | null; item_name: string; unit: string }>();
  if (rabItemIds.length > 0) {
    const [{ data: comps, error: compsError }, { data: rabItemsMeta, error: rabItemsError }] =
      await Promise.all([
        supabase
          .from("rab_item_components")
          .select("*")
          .in("rab_item_id", rabItemIds),
        supabase
          .from("rab_items")
          .select("id, item_code, item_name, unit")
          .eq("organization_id", user.organizationId)
          .in("id", rabItemIds),
      ]);

    if (compsError) {
      throw new Error(`Gagal memuat komponen material RAB: ${compsError.message}`);
    }
    if (rabItemsError) {
      throw new Error(`Gagal memuat referensi item RAB: ${rabItemsError.message}`);
    }

    for (const comp of comps || []) {
      if (!componentsByRabItemId[comp.rab_item_id]) {
        componentsByRabItemId[comp.rab_item_id] = [];
      }
      componentsByRabItemId[comp.rab_item_id].push(comp as RawRabComponentRow);
    }

    for (const ri of rabItemsMeta || []) {
      rabMetaById.set(ri.id, ri as { id: string; item_code?: string | null; item_name: string; unit: string });
    }
  }

  // Assign rab_item_components to any rap_item not yet satisfied by rap_item_components
  for (const item of rawItems) {
    if (!(componentsByRapItemId[item.id]?.length > 0) && item.rab_item_id) {
      const rabComps = componentsByRabItemId[item.rab_item_id];
      if (rabComps && rabComps.length > 0) {
        componentsByRapItemId[item.id] = rabComps;
      }
    }
  }

  // Fallback ke Master AHSP untuk setiap item RAP yang belum punya komponen
  // (termasuk saat RAB sumber telah dihapus sehingga rab_item_id menjadi NULL,
  // atau saat item sebelumnya hanya punya komponen non-material padahal target_material_cost > 0).
  const itemsNeedingAhspFallback = rawItems.filter((item: any) => {
    const existing = componentsByRapItemId[item.id] || [];
    if (existing.length === 0) return true;
    const hasMaterial = existing.some(
      (c) => String(c.component_type || "").trim().toUpperCase() === "MATERIAL",
    );
    return !hasMaterial && Number(item.target_material_cost || 0) > 0;
  });

  if (itemsNeedingAhspFallback.length > 0) {
    const { data: ahspList, error: ahspError } = await supabase
      .from("master_ahsp")
      .select(`
        id,
        code,
        name,
        unit,
        components:master_ahsp_components(
          id,
          component_type,
          name,
          coefficient,
          unit,
          unit_price,
          subtotal
        )
      `)
      .eq("organization_id", user.organizationId);

    if (ahspError) {
      throw new Error(`Gagal memuat Master AHSP fallback: ${ahspError.message}`);
    }

    const ahspByCode = new Map<string, any>();
    const ahspByNameUnit = new Map<string, any>();
    const ahspByName = new Map<string, any[]>();
    for (const ahsp of ahspList || []) {
      if (ahsp.code) {
        ahspByCode.set(String(ahsp.code).trim().toUpperCase(), ahsp);
      }
      const normName = normalizeAhspMatchText(ahsp.name);
      const normUnit = normalizeAhspUnit(ahsp.unit);
      ahspByNameUnit.set(`${normName}__${normUnit}`, ahsp);
      const list = ahspByName.get(normName) || [];
      list.push(ahsp);
      ahspByName.set(normName, list);
    }

    for (const item of itemsNeedingAhspFallback) {
      const rabMeta = item.rab_item_id ? rabMetaById.get(item.rab_item_id) : undefined;
      const candidateCode = rabMeta?.item_code;
      const candidateName = rabMeta?.item_name || item.item_name;
      const candidateUnit = rabMeta?.unit || item.unit;

      const byCode = candidateCode
        ? ahspByCode.get(String(candidateCode).trim().toUpperCase())
        : undefined;
      const normName = normalizeAhspMatchText(candidateName);
      const normUnit = normalizeAhspUnit(candidateUnit);
      const byNameUnit = ahspByNameUnit.get(`${normName}__${normUnit}`);
      const nameMatches = ahspByName.get(normName) || [];
      const uniqueByName = nameMatches.length === 1 ? nameMatches[0] : undefined;

      const matchedAhsp = byCode || byNameUnit || uniqueByName;
      if (matchedAhsp?.components?.length) {
        const existing = componentsByRapItemId[item.id] || [];
        const matchedComps = matchedAhsp.components as RawRabComponentRow[];
        if (existing.length === 0) {
          componentsByRapItemId[item.id] = matchedComps;
        } else {
          const ahspMaterials = matchedComps.filter(
            (c) => String(c.component_type || "").trim().toUpperCase() === "MATERIAL",
          );
          if (ahspMaterials.length > 0) {
            componentsByRapItemId[item.id] = [...existing, ...ahspMaterials];
          }
        }
      }
    }
  }

  const wastePercent = options?.wastePercent !== undefined ? options.wastePercent : 0;
  const takeoff = buildRapTakeoff({
    items: rawItems,
    componentsByRapItemId,
    componentsByRabItemId,
    wastePercent,
  });

  return {
    ...rap,
    total_planned_budget: Number(rap.total_planned_budget),
    target_savings: Number(rap.target_savings),
    total_material_budget: takeoff.totalMaterialBudget > 0 ? takeoff.totalMaterialBudget : undefined,
    total_labor_budget: takeoff.totalLaborBudget > 0 ? takeoff.totalLaborBudget : undefined,
    material_takeoff: takeoff.materialTakeoff,
    labor_takeoff: takeoff.laborTakeoff,
    items: takeoff.items,
  };
}

export async function syncRapMaterialsToProjectPlan(
  rapId: string,
  wastePercent: number = 0,
): Promise<{ syncedCount: number; unmatchedNames: string[] }> {
  const user = await requireAuthUser();
  assertRapEditor(user.role);
  const supabase = await createClient();

  const detail = await getRapProjectDetail(rapId, { wastePercent });
  const takeoff = detail.material_takeoff || [];
  if (takeoff.length === 0) {
    return { syncedCount: 0, unmatchedNames: [] };
  }

  const { data: masterMaterials, error: matError } = await supabase
    .from("master_materials")
    .select("id, name, purchase_unit, usage_unit, conversion_factor, standard_price, waste_tolerance_percent")
    .eq("organization_id", user.organizationId)
    .eq("is_active", true);

  if (matError) throw new Error(`Gagal memuat master material: ${matError.message}`);

  const materialByName = new Map<string, any>();
  for (const mat of masterMaterials || []) {
    materialByName.set(String(mat.name || "").trim().toLowerCase(), mat);
  }

  let syncedCount = 0;
  const unmatchedNames: string[] = [];

  for (const item of takeoff) {
    const mat = materialByName.get(item.name.trim().toLowerCase());
    if (!mat) {
      unmatchedNames.push(item.name);
      continue;
    }

    let plannedUsageQty = item.total_planned_qty;
    let budgetUnitPrice = item.unit_price;
    const factor = Number(mat.conversion_factor || 1);
    try {
      plannedUsageQty = convertMaterialQuantityToUsageUnit(item.total_planned_qty, item.unit, {
        purchaseUnit: mat.purchase_unit,
        usageUnit: mat.usage_unit,
        conversionFactor: factor,
      });
      if (
        item.unit.trim().toLowerCase() === String(mat.purchase_unit || "").trim().toLowerCase() &&
        item.unit.trim().toLowerCase() !== String(mat.usage_unit || "").trim().toLowerCase() &&
        factor > 0
      ) {
        budgetUnitPrice = item.unit_price / factor;
      }
    } catch {
      unmatchedNames.push(`${item.name} (satuan ${item.unit} tidak cocok dengan ${mat.purchase_unit}/${mat.usage_unit})`);
      continue;
    }

    const totalBudget = Math.round(plannedUsageQty * budgetUnitPrice * 100) / 100;
    const { error: upsertErr } = await supabase
      .from("project_materials")
      .upsert(
        {
          organization_id: user.organizationId,
          project_id: detail.project_id,
          material_id: mat.id,
          planned_quantity: plannedUsageQty,
          unit: mat.usage_unit,
          budget_unit_price: budgetUnitPrice,
          total_budget: totalBudget,
          waste_tolerance_percent: wastePercent,
          notes: `Ditarik dari ${detail.rap_number}`,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "project_id, material_id" },
      );

    if (upsertErr) {
      throw new Error(`Gagal menyinkronkan material '${item.name}': ${upsertErr.message}`);
    }
    syncedCount += 1;
  }

  revalidatePath("/cost-control/material-recap");
  revalidatePath(`/cost-control/rap/${rapId}`);
  return { syncedCount, unmatchedNames };
}

export async function createRapFromRab(rabId: string, options?: { targetSavingsPercent?: number }) {
  const user = await requireAuthUser();
  assertRapEditor(user.role);
  const supabase = await createClient();
  const savingsPct = options?.targetSavingsPercent !== undefined ? options.targetSavingsPercent : 5.0; // target 5% internal cost reduction
  if (!Number.isFinite(savingsPct) || savingsPct < 0 || savingsPct > 30) {
    throw new Error("Target efisiensi RAP harus berada di antara 0 dan 30 persen.");
  }

  // Ensure RAB exists and is approved/locked so RPC succeeds
  const { data: rab, error: rabErr } = await supabase
    .from("rab_projects")
    .select("id, status, is_locked, title")
    .eq("id", rabId)
    .eq("organization_id", user.organizationId)
    .single();

  if (rabErr || !rab) throw new Error("RAB tidak ditemukan di organisasi ini.");

  if (rab.status !== "APPROVED" || !rab.is_locked) {
    await supabase
      .from("rab_projects")
      .update({
        status: "APPROVED",
        is_locked: true,
        approved_by: user.profileId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", rabId)
      .eq("organization_id", user.organizationId);
  }

  const rapNumber = `RAP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const { data, error } = await supabase.rpc("create_rap_from_rab", {
    p_rab_id: rabId,
    p_rap_number: rapNumber,
    p_target_savings_percent: savingsPct,
  });
  if (error) throw new Error(`Gagal membuat RAP dari RAB: ${error.message}`);
  const rap = data as RapProjectItem | null;
  if (!rap?.id) throw new Error("Pembuatan RAP tidak menghasilkan dokumen.");

  await logAudit(user, {
    action: "CREATE_RAP_FROM_RAB",
    entityType: "rap_projects",
    entityId: rap.id,
    metadata: { rap_number: rapNumber, rab_id: rabId, total_planned_budget: rap.total_planned_budget },
  });

  revalidatePath("/cost-control/rap");
  return rap;
}

export async function updateRapItem(
  itemId: string,
  rapId: string,
  input: {
    target_material_cost?: number;
    target_labor_cost?: number;
    target_equipment_cost?: number;
    procurement_schedule?: string;
    execution_schedule?: string;
    pic_name?: string;
  }
) {
  const user = await requireAuthUser();
  assertRapEditor(user.role);
  const supabase = await createClient();

  const { data: rap, error: rapError } = await supabase
    .from("rap_projects")
    .select("id, status")
    .eq("id", rapId)
    .eq("organization_id", user.organizationId)
    .maybeSingle();
  if (rapError) throw new Error(`Gagal memvalidasi RAP: ${rapError.message}`);
  if (!rap) throw new Error("RAP tidak ditemukan.");
  if (rap.status !== "DRAFT") throw new Error("Hanya RAP berstatus DRAFT yang dapat diubah.");

  const { data: existing, error: itemError } = await supabase
    .from("rap_items")
    .select("*")
    .eq("id", itemId)
    .eq("rap_id", rapId)
    .maybeSingle();

  if (itemError) throw new Error(`Gagal memuat item RAP: ${itemError.message}`);
  if (!existing) throw new Error("Item RAP tidak ditemukan.");

  const mat = input.target_material_cost !== undefined ? input.target_material_cost : Number(existing.target_material_cost);
  const lab = input.target_labor_cost !== undefined ? input.target_labor_cost : Number(existing.target_labor_cost);
  const eq = input.target_equipment_cost !== undefined ? input.target_equipment_cost : Number(existing.target_equipment_cost);
  if (![mat, lab, eq].every((cost) => Number.isFinite(cost) && cost >= 0)) {
    throw new Error("Biaya material, upah, dan peralatan harus berupa angka valid dan tidak negatif.");
  }
  const unitPrice = mat + lab + eq;
  const totalBudget = unitPrice * Number(existing.volume);

  const { data, error } = await supabase
    .from("rap_items")
    .update({
      target_material_cost: mat,
      target_labor_cost: lab,
      target_equipment_cost: eq,
      target_unit_price: unitPrice,
      total_budget: totalBudget,
      procurement_schedule: input.procurement_schedule !== undefined ? input.procurement_schedule : existing.procurement_schedule,
      execution_schedule: input.execution_schedule !== undefined ? input.execution_schedule : existing.execution_schedule,
      pic_name: input.pic_name !== undefined ? input.pic_name : existing.pic_name,
    })
    .eq("id", itemId)
    .eq("rap_id", rapId)
    .select()
    .single();

  if (error) throw new Error(`Gagal memperbarui item RAP: ${error.message}`);

  // Re-sum RAP total
  const { data: allItems, error: itemsError } = await supabase
    .from("rap_items")
    .select("total_budget")
    .eq("rap_id", rapId);
  if (itemsError) throw new Error(`Gagal menghitung total RAP: ${itemsError.message}`);

  const sumTotal = (allItems || []).reduce((acc, it) => acc + Number(it.total_budget || 0), 0);
  const { error: totalError } = await supabase
    .from("rap_projects")
    .update({ total_planned_budget: sumTotal })
    .eq("id", rapId)
    .eq("organization_id", user.organizationId)
    .eq("status", "DRAFT");
  if (totalError) throw new Error(`Gagal memperbarui total RAP: ${totalError.message}`);

  revalidatePath(`/cost-control/rap/${rapId}`);
  return data;
}

// ----------------------------------------------------
// 2. BUDGET VS ACTUAL & PROFITABILITAS PROYEK
// ----------------------------------------------------

export async function getBudgetVsActualComparison(projectId: string): Promise<BudgetVsActualComparison> {
  const user = await requireAuthUser();
  const supabase = await createClient();

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, name, code, contract_value")
    .eq("id", projectId)
    .eq("organization_id", user.organizationId)
    .single();

  if (projectError) throw new Error(`Gagal memuat proyek: ${projectError.message}`);
  if (!project) throw new Error("Proyek tidak ditemukan.");

  const [{ data: rabs, error: rabError }, { data: raps, error: rapError }] = await Promise.all([
    supabase
      .from("rab_projects")
      .select("id, grand_total, total_hpp, version")
      .eq("organization_id", user.organizationId)
      .eq("project_id", projectId)
      .eq("status", "APPROVED")
      .eq("is_locked", true)
      .order("version", { ascending: false }),
    supabase
      .from("rap_projects")
      .select("id, total_planned_budget, version")
      .eq("organization_id", user.organizationId)
      .eq("project_id", projectId)
      .in("status", ["APPROVED", "ACTIVE", "COMPLETED"])
      .order("version", { ascending: false }),
  ]);
  if (rabError) throw new Error(`Gagal memuat RAB disetujui: ${rabError.message}`);
  if (rapError) throw new Error(`Gagal memuat RAP aktif: ${rapError.message}`);

  const activeRab = rabs?.[0];
  const activeRap = raps?.[0];

  const rabTotal = activeRab
    ? Number(activeRab.grand_total || activeRab.total_hpp || 0)
    : null;
  const rapTotal = activeRap ? Number(activeRap.total_planned_budget || 0) : null;

  let rapItems: any[] = [];
  if (activeRap?.id) {
    const { data: items, error: itemsError } = await supabase
      .from("rap_items")
      .select("*")
      .eq("rap_id", activeRap.id)
      .order("sort_order", { ascending: true });
    if (itemsError) throw new Error(`Gagal memuat item RAP: ${itemsError.message}`);
    rapItems = items || [];
  }

  const { data: expenses, error: expensesError } = await supabase
    .from("expenses")
    .select("total_amount, source")
    .eq("organization_id", user.organizationId)
    .eq("project_id", projectId)
    .in("status", ["APPROVED", "POSTED"])
    .not("cash_account_id", "is", null);
  if (expensesError) throw new Error(`Gagal memuat pengeluaran yang sudah dibayar: ${expensesError.message}`);

  const paidExpenses = expenses || [];
  const actualMaterialCost = paidExpenses
    .filter((expense) => expense.source === "MATERIAL_PURCHASE")
    .reduce((sum, expense) => sum + Number(expense.total_amount || 0), 0);
  const actualLaborCost = paidExpenses
    .filter((expense) => expense.source === "LABOR_CLAIM")
    .reduce((sum, expense) => sum + Number(expense.total_amount || 0), 0);
  const actualOtherCost = paidExpenses
    .filter((expense) => !["MATERIAL_PURCHASE", "LABOR_CLAIM"].includes(expense.source || ""))
    .reduce((sum, expense) => sum + Number(expense.total_amount || 0), 0);

  const totalActualCost = actualMaterialCost + actualLaborCost + actualOtherCost;
  const costVarianceVsRap = rapTotal === null ? null : rapTotal - totalActualCost;
  const costVarianceVsRab = rabTotal === null ? null : rabTotal - totalActualCost;

  const [{ data: schedules, error: schedulesError }, { data: progressRecords, error: progressError }] = await Promise.all([
    supabase
      .from("project_schedules")
      .select("id, weight_percentage")
      .eq("organization_id", user.organizationId)
      .eq("project_id", projectId),
    supabase
      .from("project_progress_records")
      .select("schedule_id, period_week, actual_progress_percent")
      .eq("organization_id", user.organizationId)
      .eq("project_id", projectId)
      .not("verified_by", "is", null)
      .not("verified_at", "is", null)
      .order("period_week", { ascending: false }),
  ]);
  if (schedulesError) throw new Error(`Gagal memuat jadwal proyek: ${schedulesError.message}`);
  if (progressError) throw new Error(`Gagal memuat progres terverifikasi: ${progressError.message}`);

  const latestProgress = new Map<string, number>();
  (progressRecords || []).forEach((record) => {
    if (!latestProgress.has(record.schedule_id)) {
      latestProgress.set(record.schedule_id, Number(record.actual_progress_percent));
    }
  });
  const actualProgressPercent = (schedules || []).reduce(
    (sum, schedule) =>
      sum + (Number(schedule.weight_percentage) * (latestProgress.get(schedule.id) || 0)) / 100,
    0,
  );
  const forecastFinalCost = actualProgressPercent > 0
    ? totalActualCost / (actualProgressPercent / 100)
    : null;
  const contractVal = Number(project.contract_value || 0);
  const projectedProfit = forecastFinalCost === null || contractVal <= 0
    ? null
    : contractVal - forecastFinalCost;
  const projectedMarginPercent = projectedProfit === null
    ? null
    : (projectedProfit / contractVal) * 100;

  const items = rapItems.map((it) => {
    const itemBudget = Number(it.total_budget || 0);

    return {
      division: it.division,
      item_name: it.item_name,
      unit: it.unit,
      volume: Number(it.volume),
      rap_budget: itemBudget,
      actual_cost: null,
      variance: null,
      status: "UNALLOCATED" as const,
    };
  });

  return {
    projectId,
    projectName: project.name,
    projectCode: project.code,
    contractValue: contractVal,
    rabTotal,
    rapTotal,
    actualMaterialCost,
    actualLaborCost,
    actualOtherCost,
    totalActualCost,
    costVarianceVsRap,
    costVarianceVsRab,
    forecastFinalCost,
    projectedProfit,
    projectedMarginPercent: projectedMarginPercent === null
      ? null
      : Math.round(projectedMarginPercent * 10) / 10,
    items,
  };
}

export async function getRapManagementPermissions() {
  const user = await requireAuthUser();
  return {
    canEdit: RAP_EDITOR_ROLES.includes(user.role),
    canDelete: user.role === "OWNER",
  };
}

export async function deleteRapProject(rapId: string) {
  const user = await requireAuthUser();
  if (user.role !== "OWNER") {
    throw new Error("Hanya Owner (Dustin / Emir) yang dapat menghapus RAP.");
  }

  const supabase = await createClient();
  const { data: rap, error: lookupError } = await supabase
    .from("rap_projects")
    .select("id")
    .eq("id", rapId)
    .eq("organization_id", user.organizationId)
    .maybeSingle();

  if (lookupError) throw new Error(`Gagal memeriksa RAP sebelum dihapus: ${lookupError.message}`);
  if (!rap) throw new Error("RAP tidak ditemukan.");

  const { data: deleted, error } = await supabase
    .from("rap_projects")
    .delete()
    .eq("id", rapId)
    .eq("organization_id", user.organizationId)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`Gagal menghapus RAP: ${error.message}`);
  if (!deleted) throw new Error("RAP tidak ditemukan atau tidak dapat dihapus.");

  await logAudit(user, {
    action: "DELETE_RAP_PROJECT",
    entityType: "rap_projects",
    entityId: rapId,
  });

  revalidatePath("/cost-control/rap");
  revalidatePath("/cost-control");
  return { success: true };
}
