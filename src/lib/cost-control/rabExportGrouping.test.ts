import { describe, expect, it } from "vitest";
import {
  extractDivisionRoman,
  groupDivisionItemsBySubDivision,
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
});
