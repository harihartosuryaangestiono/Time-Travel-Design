export interface RawRabComponentRow {
  id: string;
  component_type: "MATERIAL" | "LABOR" | "EQUIPMENT";
  name: string;
  coefficient: number | string;
  unit: string;
  unit_price: number | string;
  subtotal?: number | string | null;
}

export interface RawRapWorkItemRow {
  id: string;
  rap_id: string;
  rab_item_id?: string | null;
  division: string;
  sub_division?: string | null;
  item_name: string;
  unit: string;
  volume: number | string;
  target_material_cost: number | string;
  target_labor_cost: number | string;
  target_equipment_cost: number | string;
  target_unit_price: number | string;
  total_budget: number | string;
  procurement_schedule?: string | null;
  execution_schedule?: string | null;
  pic_name?: string | null;
  sort_order: number;
}

export interface RapItemComponentCalculated {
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

export interface MaterialTakeoffBreakdown {
  item_name: string;
  work_volume: number;
  work_unit: string;
  coefficient: number;
  base_quantity: number;
  planned_quantity: number;
}

export interface ProjectMaterialTakeoffCalculated {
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

export interface ProjectLaborTakeoffCalculated {
  name: string;
  unit: string;
  total_volume: number;
  unit_rate: number;
  total_cost: number;
  used_in_items: string[];
}

export interface RapWorkItemCalculated {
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
  components: RapItemComponentCalculated[];
}

function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatRapQuantity(value: number): string {
  const safe = Number.isFinite(value) ? roundQty(value) : 0;
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  }).format(safe);
}

export function normalizeAhspMatchText(value: string | null | undefined): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

const UNIT_ALIAS_MAP: Record<string, string> = {
  "m²": "m2",
  "m³": "m3",
  "m'": "m1",
  "m": "m1",
  "btg": "batang",
  "lbr": "lembar",
  "bh": "buah",
  "pcs": "buah",
  "unit": "buah",
  "gln": "galon",
};

export function normalizeAhspUnit(unit: string | null | undefined): string {
  const normalized = normalizeAhspMatchText(unit);
  return UNIT_ALIAS_MAP[normalized] ?? normalized;
}

/**
 * Menghitung kebutuhan material (Material Take-Off) dan upah (Labor Take-Off)
 * untuk seluruh item pekerjaan RAP berdasarkan koefisien komponen AHSP x volume RAB.
 */
export function buildRapTakeoff(params: {
  items: RawRapWorkItemRow[];
  componentsByRabItemId?: Record<string, RawRabComponentRow[]>;
  componentsByRapItemId?: Record<string, RawRabComponentRow[]>;
  wastePercent?: number;
}): {
  items: RapWorkItemCalculated[];
  materialTakeoff: ProjectMaterialTakeoffCalculated[];
  laborTakeoff: ProjectLaborTakeoffCalculated[];
  totalMaterialBudget: number;
  totalLaborBudget: number;
} {
  const safeWastePercent =
    typeof params.wastePercent === "number" &&
    Number.isFinite(params.wastePercent) &&
    params.wastePercent >= 0
      ? params.wastePercent
      : 0;
  const wasteMultiplier = 1 + safeWastePercent / 100;

  const materialMap = new Map<string, ProjectMaterialTakeoffCalculated>();
  const laborMap = new Map<string, ProjectLaborTakeoffCalculated>();

  let totalMaterialBudget = 0;
  let totalLaborBudget = 0;

  const formattedItems: RapWorkItemCalculated[] = [...params.items]
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
    .map((item) => {
      const vol = Number(item.volume || 0);
      const byRapItem = params.componentsByRapItemId?.[item.id];
      const byRabItem = item.rab_item_id
        ? params.componentsByRabItemId?.[item.rab_item_id]
        : undefined;
      const rawComps = (byRapItem && byRapItem.length > 0 ? byRapItem : byRabItem) || [];

      const itemComponents: RapItemComponentCalculated[] = rawComps.map((c) => {
        const coeff = Number(c.coefficient || 0);
        const up = Number(c.unit_price || 0);
        const sub = Number(c.subtotal ?? coeff * up);
        const baseQty = roundQty(vol * coeff);
        const compType = String(c.component_type || "").trim().toUpperCase() as
          | "MATERIAL"
          | "LABOR"
          | "EQUIPMENT";

        const isMaterial = compType === "MATERIAL";
        const wastePct = isMaterial ? safeWastePercent : 0;
        const plannedQty = isMaterial ? roundQty(baseQty * wasteMultiplier) : baseQty;
        const plannedCost = roundCurrency(plannedQty * up);

        const cleanName = c.name.trim();
        const cleanUnit = c.unit.trim();
        const key = `${cleanName.toLowerCase()}__${cleanUnit.toLowerCase()}`;

        if (isMaterial) {
          totalMaterialBudget += plannedCost;
          const breakdown: MaterialTakeoffBreakdown = {
            item_name: item.item_name,
            work_volume: vol,
            work_unit: item.unit,
            coefficient: coeff,
            base_quantity: baseQty,
            planned_quantity: plannedQty,
          };
          const existing = materialMap.get(key);
          if (existing) {
            existing.total_base_qty = roundQty(existing.total_base_qty + baseQty);
            existing.total_planned_qty = roundQty(existing.total_planned_qty + plannedQty);
            existing.total_cost = roundCurrency(existing.total_cost + plannedCost);
            existing.unit_price =
              existing.total_planned_qty > 0
                ? roundCurrency(existing.total_cost / existing.total_planned_qty)
                : up;
            if (!existing.used_in_items.includes(item.item_name)) {
              existing.used_in_items.push(item.item_name);
            }
            existing.breakdowns.push(breakdown);
          } else {
            materialMap.set(key, {
              name: cleanName,
              unit: cleanUnit,
              total_base_qty: baseQty,
              waste_percent: safeWastePercent,
              total_planned_qty: plannedQty,
              unit_price: up,
              total_cost: plannedCost,
              used_in_items: [item.item_name],
              breakdowns: [breakdown],
            });
          }
        } else if (compType === "LABOR") {
          totalLaborBudget += plannedCost;
          const existing = laborMap.get(key);
          if (existing) {
            existing.total_volume = roundQty(existing.total_volume + plannedQty);
            existing.total_cost = roundCurrency(existing.total_cost + plannedCost);
            existing.unit_rate =
              existing.total_volume > 0
                ? roundCurrency(existing.total_cost / existing.total_volume)
                : up;
            if (!existing.used_in_items.includes(item.item_name)) {
              existing.used_in_items.push(item.item_name);
            }
          } else {
            laborMap.set(key, {
              name: cleanName,
              unit: cleanUnit,
              total_volume: plannedQty,
              unit_rate: up,
              total_cost: plannedCost,
              used_in_items: [item.item_name],
            });
          }
        }

        return {
          id: c.id,
          component_type: compType,
          name: c.name,
          coefficient: coeff,
          unit: c.unit,
          unit_price: up,
          subtotal: sub,
          base_quantity: baseQty,
          waste_percent: wastePct,
          planned_quantity: plannedQty,
          planned_total_cost: plannedCost,
        };
      });

      return {
        ...item,
        volume: vol,
        target_material_cost: Number(item.target_material_cost),
        target_labor_cost: Number(item.target_labor_cost),
        target_equipment_cost: Number(item.target_equipment_cost),
        target_unit_price: Number(item.target_unit_price),
        total_budget: Number(item.total_budget),
        components: itemComponents,
      };
    });

  const materialTakeoff = Array.from(materialMap.values()).sort(
    (a, b) => b.total_cost - a.total_cost || a.name.localeCompare(b.name, "id"),
  );
  const laborTakeoff = Array.from(laborMap.values()).sort(
    (a, b) => b.total_cost - a.total_cost || a.name.localeCompare(b.name, "id"),
  );

  return {
    items: formattedItems,
    materialTakeoff,
    laborTakeoff,
    totalMaterialBudget: roundCurrency(totalMaterialBudget),
    totalLaborBudget: roundCurrency(totalLaborBudget),
  };
}
