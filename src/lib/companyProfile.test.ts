import { describe, expect, it } from "vitest";
import {
  COMPANY_DEFAULT_ADDRESS,
  COMPANY_DEFAULT_EMAIL,
  normalizeOrganizationContact,
} from "./companyProfile";

describe("Company contact normalization", () => {
  it("replaces legacy seeded placeholder values with the official studio contact", () => {
    const normalized = normalizeOrganizationContact({
      name: "TimeTravelDesign",
      address: "Jl. Arsitektur No. 123, Jakarta Selatan",
      phone: "021-12345678",
      email: "info@timetraveldesign.com",
    });

    expect(normalized.address).toBe(COMPANY_DEFAULT_ADDRESS);
    expect(normalized.phone).toBeNull();
    expect(normalized.email).toBe(COMPANY_DEFAULT_EMAIL);
  });

  it("preserves custom non-placeholder contact details when configured", () => {
    const normalized = normalizeOrganizationContact({
      name: "Custom Studio",
      address: "Jl. Kemang Raya No. 10",
      phone: "0811111111",
      email: "custom@studio.id",
    });

    expect(normalized.address).toBe("Jl. Kemang Raya No. 10");
    expect(normalized.phone).toBe("0811111111");
    expect(normalized.email).toBe("custom@studio.id");
  });
});
