import { describe, expect, it } from "vitest";
import { fetchAllRows } from "./fetchAll";

describe("fetchAllRows pagination helper", () => {
  it("fetches across multiple pages when total rows exceed pageSize", async () => {
    const dataset = Array.from({ length: 2350 }, (_, idx) => ({ id: idx + 1 }));
    const calls: Array<{ from: number; to: number }> = [];

    const result = await fetchAllRows(
      async (from, to) => {
        calls.push({ from, to });
        return {
          data: dataset.slice(from, to + 1),
          error: null,
        };
      },
      "uji pagination",
      1000,
    );

    expect(result).toHaveLength(2350);
    expect(result[0]?.id).toBe(1);
    expect(result[2349]?.id).toBe(2350);
    expect(calls).toEqual([
      { from: 0, to: 999 },
      { from: 1000, to: 1999 },
      { from: 2000, to: 2999 },
    ]);
  });

  it("handles exact pageSize multiples without losing or duplicating rows", async () => {
    const dataset = Array.from({ length: 2000 }, (_, idx) => ({ id: idx + 1 }));
    const result = await fetchAllRows(
      async (from, to) => ({ data: dataset.slice(from, to + 1), error: null }),
      "uji kelipatan",
      1000,
    );
    expect(result).toHaveLength(2000);
  });

  it("throws a descriptive error when Supabase returns an error", async () => {
    await expect(
      fetchAllRows(
        async () => ({ data: null, error: { message: "permission denied" } }),
        "pengeluaran",
      ),
    ).rejects.toThrow("Gagal memuat pengeluaran: permission denied");
  });
});
