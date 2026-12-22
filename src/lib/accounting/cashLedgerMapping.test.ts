import { describe, expect, it } from "vitest";
import {
  buildCashBookEntriesForAccount,
  calculateAccountBalancesFromMutations,
} from "./cashLedgerMapping";

describe("cash ledger and account balance consistency", () => {
  it("exposes source transfer details for cash book editing", () => {
    const account = { id: "acc-pt", name: "Rekening PT", opening_balance: 0 };
    const book = buildCashBookEntriesForAccount(account, {
      accountNames: new Map([["acc-pt", "Rekening PT"], ["acc-owner", "Rekening Owner"]]),
      transfers: [{
        id: "trf-1",
        from_account_id: "acc-owner",
        from_account_name: null,
        to_account_id: "acc-pt",
        date: "2026-05-01",
        amount: 10_000_000,
        reference: "TRF-1",
        notes: "Setoran modal",
      }],
    });

    const transfer = book.entries.find((entry) => entry.source_type === "CASH_TRANSFER");
    expect(transfer).toMatchObject({
      transfer_id: "trf-1",
      from_account_id: "acc-owner",
      to_account_id: "acc-pt",
      transfer_notes: "Setoran modal",
      can_edit: true,
    });
  });

  it("produces identical ending balance between Buku Kas and Rekening across all mutation sources", () => {
    const accounts = [
      { id: "acc-pt", name: "PT RUMA DESAIN INOVASI", opening_balance: 0 },
      { id: "acc-dustin", name: "Dustin Darmadi", opening_balance: 12_500_179.89 },
    ];
    const accountNames = new Map(accounts.map((a) => [a.id, a.name]));

    const mutations = {
      accountNames,
      openingDate: "2026-01-01",
      projectRevenues: [
        {
          id: "rev-1",
          cash_account_id: "acc-pt",
          date: "2026-03-10",
          amount: 50_000_000,
          description: "Termin 1",
          project_id: "prj-1",
          source: "MANUAL",
        },
      ],
      invoicePayments: [
        {
          id: "invp-1",
          cash_account_id: "acc-pt",
          payment_date: "2026-04-01",
          amount: 5_000_000,
          invoice_id: "inv-1",
          reference: "INV-01",
        },
      ],
      cashReceipts: [
        {
          id: "rcp-1",
          cash_account_id: "acc-pt",
          date: "2026-04-05",
          amount: 1_250_000.94,
          description: "Bunga Bank",
          category: "Bunga Bank",
        },
      ],
      transfers: [
        {
          id: "trf-1",
          from_account_id: "acc-dustin",
          to_account_id: "acc-pt",
          date: "2026-05-01",
          amount: 10_000_000,
          reference: "TRF-1",
        },
        {
          id: "trf-2",
          from_account_id: "acc-pt",
          to_account_id: "acc-dustin",
          date: "2026-05-02",
          amount: 2_000_000,
          reference: "TRF-2",
        },
      ],
      dividendDisbursements: [
        {
          id: "div-1",
          cash_account_id: "acc-pt",
          recipient_name: "Owner",
          date: "2026-06-01",
          amount: 3_000_000,
          reference: "DIV-1",
        },
      ],
      expenses: [
        {
          id: "exp-1",
          cash_account_id: "acc-pt",
          date: "2026-12-04",
          number: "EXP-1",
          description: "Material - Listrik",
          total_amount: 18_631_299,
          category: "Project Material Procurement",
          project_id: "prj-1",
          source: "MANUAL",
        },
        {
          id: "exp-2",
          cash_account_id: "acc-dustin",
          date: "2026-12-04",
          number: "EXP-2",
          description: "Operasional",
          total_amount: 17_637_472.93,
          category: "Office Supplies",
          source: "MANUAL",
        },
      ],
      cashAdvances: [
        {
          id: "ca-open",
          cash_account_id: "acc-pt",
          number: "CA-INIT-OWNER",
          date: "2026-01-01",
          purpose: "Saldo Awal Kasbon Owner",
          amount: 20_000_000,
          disbursed_amount: 20_000_000,
          returned_amount: 7_636_900,
          is_opening_balance: true,
        },
        {
          id: "ca-normal",
          cash_account_id: "acc-pt",
          number: "CA-2026-0001",
          date: "2026-07-01",
          purpose: "Kasbon Lapangan",
          amount: 5_000_000,
          disbursed_amount: 5_000_000,
          returned_amount: 1_000_000,
          is_opening_balance: false,
        },
      ],
      advanceCashReturns: [
        {
          id: "setl-1",
          cash_advance_id: "ca-open",
          date: "2026-08-15",
          description: "Pengembalian tunai saldo awal",
          amount: 7_636_900,
        },
        {
          id: "setl-2",
          cash_advance_id: "ca-normal",
          date: "2026-07-10",
          description: "Sisa kasbon lapangan",
          amount: 1_000_000,
        },
      ],
      reimbursements: [
        {
          id: "rmb-1",
          cash_account_id: "acc-pt",
          number: "RMB-2026-0001",
          date: "2026-09-01",
          paid_date: "2026-09-05",
          description: "Klaim bensin survey",
          paid_amount: 450_000,
        },
      ],
    };

    const balances = calculateAccountBalancesFromMutations(accounts, mutations);
    const ptBook = buildCashBookEntriesForAccount(accounts[0], mutations);
    const dustinBook = buildCashBookEntriesForAccount(accounts[1], mutations);

    const ptBalance = balances.find((b) => b.accountId === "acc-pt")!;
    const dustinBalance = balances.find((b) => b.accountId === "acc-dustin")!;

    expect(ptBalance.currentBalance).toBeCloseTo(ptBook.currentBalance, 2);
    expect(dustinBalance.currentBalance).toBeCloseTo(dustinBook.currentBalance, 2);

    // Verify exact arithmetic for PT account:
    // +50,000,000 + 5,000,000 + 1,250,000.94 + 10,000,000 - 2,000,000 - 3,000,000 - 18,631,299
    // + 7,636,900 (opening advance return) - 5,000,000 (normal advance) + 1,000,000 (normal return) - 450,000 (reimb)
    expect(ptBook.currentBalance).toBeCloseTo(45_805_601.94, 2);
    expect(ptBook.entries[0]?.type).toBe("OPENING");
    expect(ptBook.entries.some((e) => e.source_type === "CASH_ADVANCE_DISBURSEMENT")).toBe(true);
    expect(ptBook.entries.some((e) => e.source_type === "CASH_ADVANCE_RETURN")).toBe(true);
    expect(ptBook.entries.some((e) => e.source_type === "REIMBURSEMENT_PAYMENT")).toBe(true);
  });

  it("keeps OPENING_BALANCE first even when transactions exist before openingDate and reconciles unmatched returned_amount", () => {
    const account = { id: "acc-1", name: "BCA", opening_balance: 1_000_000 };
    const book = buildCashBookEntriesForAccount(account, {
      openingDate: "2026-01-01",
      expenses: [
        {
          id: "exp-old",
          cash_account_id: "acc-1",
          date: "2025-12-20",
          description: "Biaya Desember",
          total_amount: 250_000,
        },
      ],
      cashAdvances: [
        {
          id: "ca-1",
          cash_account_id: "acc-1",
          number: "CA-1",
          date: "2026-02-01",
          purpose: "Kasbon tanpa row settlement",
          amount: 500_000,
          disbursed_amount: 500_000,
          returned_amount: 200_000,
          is_opening_balance: false,
        },
      ],
    });

    expect(book.entries[0]?.id).toBe("OPENING_BALANCE");
    expect(book.entries[0]?.balance).toBe(1_000_000);
    expect(book.currentBalance).toBe(450_000);

    const [bal] = calculateAccountBalancesFromMutations([account], {
      openingDate: "2026-01-01",
      expenses: [
        {
          id: "exp-old",
          cash_account_id: "acc-1",
          date: "2025-12-20",
          description: "Biaya Desember",
          total_amount: 250_000,
        },
      ],
      cashAdvances: [
        {
          id: "ca-1",
          cash_account_id: "acc-1",
          number: "CA-1",
          date: "2026-02-01",
          purpose: "Kasbon tanpa row settlement",
          amount: 500_000,
          disbursed_amount: 500_000,
          returned_amount: 200_000,
          is_opening_balance: false,
        },
      ],
    });
    expect(bal.currentBalance).toBe(book.currentBalance);
  });
});
