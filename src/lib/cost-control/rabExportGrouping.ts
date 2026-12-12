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

export function extractDivisionRoman(division: string, groupIndex: number): string {
  const match = division.trim().match(/^([IVXLCDM]+)\s*[.)]\s+/i);
  if (match) {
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
