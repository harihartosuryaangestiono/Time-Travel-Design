export function toRomanNumeral(value: number): string {
  if (!Number.isInteger(value) || value < 1) return String(value);
  const numerals: Array<[number, string]> = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let remaining = value;
  let result = "";
  for (const [arabic, roman] of numerals) {
    while (remaining >= arabic) {
      result += roman;
      remaining -= arabic;
    }
  }
  return result;
}

export function fromRomanNumeral(roman: string): number | null {
  const normalized = roman.trim().toUpperCase();
  if (!normalized || !/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(normalized)) {
    return null;
  }
  const values: Record<string, number> = {
    I: 1,
    V: 5,
    X: 10,
    L: 50,
    C: 100,
    D: 500,
    M: 1000,
  };
  let total = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const current = values[normalized[i]];
    const next = i + 1 < normalized.length ? values[normalized[i + 1]] : 0;
    if (current < next) {
      total -= current;
    } else {
      total += current;
    }
  }
  return total > 0 ? total : null;
}

export function extractDivisionOrder(division: string): number | null {
  const trimmed = division.trim();
  const romanMatch = trimmed.match(/^([IVXLCDM]+)\s*[.)]\s+/i);
  if (romanMatch) {
    const parsed = fromRomanNumeral(romanMatch[1]);
    if (parsed !== null) return parsed;
  }
  const arabicMatch = trimmed.match(/^(\d+)\s*[.)]\s+/);
  if (arabicMatch) {
    const parsed = Number(arabicMatch[1]);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export function sortDivisionGroups<TGroup extends { division: string }>(groups: TGroup[]): TGroup[] {
  return groups
    .map((group, index) => ({
      group,
      index,
      order: extractDivisionOrder(group.division),
    }))
    .sort((a, b) => {
      if (a.order !== null && b.order !== null && a.order !== b.order) {
        return a.order - b.order;
      }
      if (a.order !== null && b.order === null) return -1;
      if (a.order === null && b.order !== null) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.group);
}

export function groupAndSortRabDivisions<
  TItem extends { division: string; total_hpp: number; total_price: number },
>(items: TItem[]) {
  const map = new Map<string, TItem[]>();
  items.forEach((item) => {
    const key = item.division.trim() || item.division;
    const list = map.get(key) || [];
    list.push(item);
    map.set(key, list);
  });

  const groups = Array.from(map.entries()).map(([division, divisionItems]) => {
    const subtotalHpp = divisionItems.reduce((sum, it) => sum + it.total_hpp, 0);
    const subtotalSelling = divisionItems.reduce((sum, it) => sum + it.total_price, 0);
    return { division, items: divisionItems, subtotalHpp, subtotalSelling };
  });

  return sortDivisionGroups(groups);
}

export function extractDivisionRoman(division: string, groupIndex: number): string {
  const match = division.trim().match(/^([IVXLCDM]+)\s*[.)]\s+/i);
  if (match && fromRomanNumeral(match[1]) !== null) {
    return match[1].toUpperCase();
  }
  return toRomanNumeral(groupIndex + 1);
}

export interface RabSubDivisionGroup<TItem> {
  subDivision: string | null;
  heading: string | null;
  items: TItem[];
}

export function groupDivisionItemsBySubDivision<TItem extends { sub_division?: string | null }>(
  division: string,
  groupIndex: number,
  items: TItem[],
): Array<RabSubDivisionGroup<TItem>> {
  const divisionRoman = extractDivisionRoman(division, groupIndex);
  const grouped = new Map<string, TItem[]>();

  items.forEach((item) => {
    const key = (item.sub_division ?? "").trim();
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  });

  let subIndex = 1;
  return Array.from(grouped.entries()).map(([subDivision, groupItems]) => {
    if (!subDivision) {
      return {
        subDivision: null,
        heading: null,
        items: groupItems,
      };
    }

    const hasExplicitPrefix = /^(?:[IVXLCDM]+\.[IVXLCDM]+|\d+\.\d+)\b/i.test(subDivision);
    const heading = hasExplicitPrefix
      ? subDivision
      : `${divisionRoman}.${toRomanNumeral(subIndex)} ${subDivision}`;
    subIndex += 1;

    return {
      subDivision,
      heading,
      items: groupItems,
    };
  });
}
