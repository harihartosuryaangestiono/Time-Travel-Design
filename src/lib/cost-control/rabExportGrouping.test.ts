import { describe, expect, it } from "vitest";
import {
  extractDivisionOrder,
  extractDivisionRoman,
  fromRomanNumeral,
  groupAndSortRabDivisions,
  groupDivisionItemsBySubDivision,
  sortDivisionGroups,
  toRomanNumeral,
} from "./rabExportGrouping";

describe("RAB export sub-division grouping", () => {
  it("extracts leading Roman numerals from division titles or falls back by index", () => {
    expect(extractDivisionRoman("I. PEKERJAAN PERSIAPAN DAN BONGKARAN", 0)).toBe("I");
    expect(extractDivisionRoman("II. Pekerjaan Struktur", 1)).toBe("II");
    expect(extractDivisionRoman("III. PEKERJAAN ARSITEKTUR", 0)).toBe("III");
    expect(extractDivisionRoman("Pekerjaan Persiapan", 1)).toBe("II");
  });

  it("formats Roman numerals cleanly", () => {
    expect(toRomanNumeral(1)).toBe("I");
    expect(toRomanNumeral(2)).toBe("II");
    expect(toRomanNumeral(4)).toBe("IV");
    expect(toRomanNumeral(9)).toBe("IX");
  });

  it("groups items by sub_division in first-seen order with Roman sub-headings", () => {
    const subGroups = groupDivisionItemsBySubDivision("I. PEKERJAAN PERSIAPAN DAN BONGKARAN", 0, [
      { id: "1", sub_division: "Lantai 1" },
      { id: "2", sub_division: "Lantai 2" },
      { id: "3", sub_division: " Lantai 1 " },
    ]);

    expect(subGroups).toHaveLength(2);
    expect(subGroups[0].heading).toBe("I.I Lantai 1");
    expect(subGroups[0].items.map((item) => item.id)).toEqual(["1", "3"]);
    expect(subGroups[1].heading).toBe("I.II Lantai 2");
    expect(subGroups[1].items.map((item) => item.id)).toEqual(["2"]);
  });

  it("omits sub-heading when items have no sub_division", () => {
    const subGroups = groupDivisionItemsBySubDivision("II. Pekerjaan Struktur", 1, [
      { id: "1", sub_division: null },
      { id: "2", sub_division: "   " },
    ]);

    expect(subGroups).toHaveLength(1);
    expect(subGroups[0].heading).toBeNull();
    expect(subGroups[0].items).toHaveLength(2);
  });

  it("sorts Roman-numbered divisions in ascending order (I, II, III, IV...) regardless of insertion order", () => {
    expect(fromRomanNumeral("IV")).toBe(4);
    expect(extractDivisionOrder("II. PEKERJAAN LANTAI 1")).toBe(2);
    expect(extractDivisionOrder("I. PEKERJAAN PERSIAPAN DAN BONGKARAN")).toBe(1);
    expect(extractDivisionOrder("III. PEKERJAAN LANTAI 2")).toBe(3);

    const sorted = groupAndSortRabDivisions([
      { division: "III. PEKERJAAN LANTAI 2", total_hpp: 300, total_price: 360 },
      { division: "II. PEKERJAAN LANTAI 1", total_hpp: 200, total_price: 240 },
      { division: "Pekerjaan Tambahan", total_hpp: 50, total_price: 60 },
      { division: "I. PEKERJAAN PERSIAPAN DAN BONGKARAN", total_hpp: 100, total_price: 120 },
    ]);

    expect(sorted.map((g) => g.division)).toEqual([
      "I. PEKERJAAN PERSIAPAN DAN BONGKARAN",
      "II. PEKERJAAN LANTAI 1",
      "III. PEKERJAAN LANTAI 2",
      "Pekerjaan Tambahan",
    ]);

    expect(
      sortDivisionGroups([
        { division: "IV. ATAP" },
        { division: "II. LANTAI 1" },
        { division: "I. PERSIAPAN" },
      ]).map((g) => g.division),
    ).toEqual(["I. PERSIAPAN", "II. LANTAI 1", "IV. ATAP"]);
  });
});
