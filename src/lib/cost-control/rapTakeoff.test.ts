import { describe, expect, it } from "vitest";
import {
  buildRapTakeoff,
  formatRapQuantity,
  normalizeAhspMatchText,
  normalizeAhspUnit,
} from "./rapTakeoff";

describe("RAP AHSP material takeoff calculation", () => {
  it("multiplies AHSP coefficients by RAB volume and aggregates shared materials across items", () => {
    const result = buildRapTakeoff({
      wastePercent: 0,
      items: [
        {
          id: "rap-item-1",
          rap_id: "rap-1",
          rab_item_id: "rab-item-1",
          division: "III. PEKERJAAN ARSITEKTUR",
          item_name: "Dinding Bata Ringan (Hebel) Tebal 10 cm",
          unit: "m2",
          volume: 10,
          target_material_cost: 675_000,
          target_labor_cost: 550_000,
          target_equipment_cost: 0,
          target_unit_price: 122_500,
          total_budget: 1_225_000,
          sort_order: 1,
        },
        {
          id: "rap-item-2",
          rap_id: "rap-1",
          rab_item_id: "rab-item-2",
          division: "III. PEKERJAAN ARSITEKTUR",
          item_name: "Ceiling Gypsum 9mm Inc. Rangka Hollow Galvalum",
          unit: "m2",
          volume: 15,
          target_material_cost: 775_000,
          target_labor_cost: 1_125_000,
          target_equipment_cost: 0,
          target_unit_price: 190_000,
          total_budget: 2_850_000,
          sort_order: 2,
        },
        {
          id: "rap-item-3",
          rap_id: "rap-1",
          rab_item_id: "rab-item-3",
          division: "III. PEKERJAAN ARSITEKTUR",
          item_name: "Dinding Sekat Gypsum 9mm Rangka CNP 75 (2 sisi)",
          unit: "m2",
          volume: 5,
          target_material_cost: 160_000,
          target_labor_cost: 120_000,
          target_equipment_cost: 0,
          target_unit_price: 280_000,
          total_budget: 1_400_000,
          sort_order: 3,
        },
      ],
      componentsByRabItemId: {
        "rab-item-1": [
          {
            id: "c1",
            component_type: "LABOR",
            name: "Upah Tukang Pasang Bata Ringan",
            coefficient: 1,
            unit: "m2",
            unit_price: 55_000,
          },
          {
            id: "c2",
            component_type: "MATERIAL",
            name: "Dinding Bata Ringan 10 cm",
            coefficient: 0.1,
            unit: "m3",
            unit_price: 600_000,
          },
          {
            id: "c3",
            component_type: "MATERIAL",
            name: "Mortar Perekat Bata Ringan",
            coefficient: 0.1,
            unit: "sak",
            unit_price: 75_000,
          },
        ],
        "rab-item-2": [
          {
            id: "c4",
            component_type: "MATERIAL",
            name: "Gypsum Yoshino / Jayaboard 9mm",
            coefficient: 0.5,
            unit: "lbr",
            unit_price: 70_000,
          },
          {
            id: "c5",
            component_type: "MATERIAL",
            name: "Kompon Gypsum",
            coefficient: 0.1,
            unit: "sak",
            unit_price: 75_000,
          },
        ],
        "rab-item-3": [
          {
            id: "c6",
            component_type: "MATERIAL",
            name: "Kompon Gypsum",
            coefficient: 0.2,
            unit: "sak",
            unit_price: 75_000,
          },
        ],
      },
    });

    const hebel = result.materialTakeoff.find((m) => m.name === "Dinding Bata Ringan 10 cm");
    const mortar = result.materialTakeoff.find((m) => m.name === "Mortar Perekat Bata Ringan");
    const gypsum = result.materialTakeoff.find((m) => m.name === "Gypsum Yoshino / Jayaboard 9mm");
    const kompon = result.materialTakeoff.find((m) => m.name === "Kompon Gypsum");

    expect(hebel?.total_base_qty).toBe(1);
    expect(hebel?.total_planned_qty).toBe(1);
    expect(hebel?.total_cost).toBe(600_000);

    expect(mortar?.total_base_qty).toBe(1);
    expect(mortar?.total_planned_qty).toBe(1);
    expect(mortar?.total_cost).toBe(75_000);

    expect(gypsum?.total_base_qty).toBe(7.5);
    expect(gypsum?.total_planned_qty).toBe(7.5);

    // 15 * 0.1 + 5 * 0.2 = 1.5 + 1.0 = 2.5 sak
    expect(kompon?.total_base_qty).toBe(2.5);
    expect(kompon?.used_in_items).toHaveLength(2);
    expect(kompon?.breakdowns).toHaveLength(2);
  });

  it("applies optional waste percentage cleanly without floating-point noise", () => {
    const result = buildRapTakeoff({
      wastePercent: 5,
      items: [
        {
          id: "rap-item-1",
          rap_id: "rap-1",
          rab_item_id: "rab-item-1",
          division: "III",
          item_name: "Dinding Bata Ringan",
          unit: "m2",
          volume: 10,
          target_material_cost: 0,
          target_labor_cost: 0,
          target_equipment_cost: 0,
          target_unit_price: 0,
          total_budget: 0,
          sort_order: 1,
        },
      ],
      componentsByRabItemId: {
        "rab-item-1": [
          {
            id: "c1",
            component_type: "MATERIAL",
            name: "Mortar Perekat Bata Ringan",
            coefficient: 0.1,
            unit: "sak",
            unit_price: 75_000,
          },
        ],
      },
    });

    expect(result.materialTakeoff[0]?.total_base_qty).toBe(1);
    expect(result.materialTakeoff[0]?.total_planned_qty).toBe(1.05);
    expect(result.materialTakeoff[0]?.total_cost).toBe(78_750);
    expect(formatRapQuantity(1.05)).toBe("1,05");
    expect(formatRapQuantity(1)).toBe("1");
  });

  it("resolves components by rap_item.id even when rab_item_id is null after RAB deletion", () => {
    const result = buildRapTakeoff({
      wastePercent: 0,
      items: [
        {
          id: "rap-item-orphan",
          rap_id: "rap-1",
          rab_item_id: null,
          division: "III. PEKERJAAN ARSITEKTUR",
          item_name: "Keramik 40x40 cm Grade A",
          unit: "m²",
          volume: 12,
          target_material_cost: 1_500_000,
          target_labor_cost: 660_000,
          target_equipment_cost: 0,
          target_unit_price: 180_000,
          total_budget: 2_160_000,
          sort_order: 1,
        },
      ],
      componentsByRapItemId: {
        "rap-item-orphan": [
          {
            id: "c1",
            component_type: "MATERIAL",
            name: "Keramik Ex. Roman 40x40",
            coefficient: 1,
            unit: "dus",
            unit_price: 125_000,
          },
          {
            id: "c2",
            component_type: "MATERIAL",
            name: "Semen Portland",
            coefficient: 0.2,
            unit: "sak",
            unit_price: 70_000,
          },
        ],
      },
    });

    expect(result.materialTakeoff).toHaveLength(2);
    expect(result.materialTakeoff.find((m) => m.unit === "dus")?.total_planned_qty).toBe(12);
    expect(result.materialTakeoff.find((m) => m.unit === "sak")?.total_planned_qty).toBe(2.4);
  });

  it("normalizes AHSP item names and unit aliases cleanly", () => {
    expect(normalizeAhspMatchText("  Dinding   Bata  Ringan ")).toBe("dinding bata ringan");
    expect(normalizeAhspUnit("m²")).toBe("m2");
    expect(normalizeAhspUnit("btg")).toBe("batang");
    expect(normalizeAhspUnit("lbr")).toBe("lembar");
  });
});
