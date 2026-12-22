import { getCashAdvanceDisbursedAmount } from "@/lib/accounting/cashAdvanceAmount";
import type { CashBookEntry } from "@/lib/validation/cashBook";

export interface CashAccountLedgerMeta {
  id: string;
  name: string;
  opening_balance?: number | string | null;
}

export interface ExpenseMutationRow {
  id: string;
  cash_account_id?: string | null;
  date?: string | null;
  number?: string | null;
  description?: string | null;
  total_amount?: number | string | null;
  category?: string | null;
  needs_category?: boolean | null;
  project_id?: string | null;
  sales_person_id?: string | null;
  source?: string | null;
}

export interface CashReceiptMutationRow {
  id: string;
  cash_account_id?: string | null;
  date?: string | null;
  amount?: number | string | null;
  description?: string | null;
  category?: string | null;
}

export interface ProjectRevenueMutationRow {
  id: string;
  cash_account_id?: string | null;
  date?: string | null;
  amount?: number | string | null;
  description?: string | null;
  project_id?: string | null;
  source?: string | null;
}

export interface InvoicePaymentMutationRow {
  id: string;
  cash_account_id?: string | null;
  payment_date?: string | null;
  amount?: number | string | null;
  invoice_id?: string | null;
  reference?: string | null;
}

export interface CashTransferMutationRow {
  id: string;
  from_account_id?: string | null;
  from_account_name?: string | null;
  to_account_id?: string | null;
  date?: string | null;
  amount?: number | string | null;
  reference?: string | null;
  notes?: string | null;
}

export interface DividendMutationRow {
  id: string;
  cash_account_id?: string | null;
  recipient_name?: string | null;
  date?: string | null;
  amount?: number | string | null;
  reference?: string | null;
  notes?: string | null;
}

export interface CashAdvanceMutationRow {
  id: string;
  cash_account_id?: string | null;
  number?: string | null;
  date?: string | null;
  purpose?: string | null;
  amount?: number | string | null;
  disbursed_amount?: number | string | null;
  returned_amount?: number | string | null;
  is_opening_balance?: boolean | null;
  project_id?: string | null;
}

export interface AdvanceReturnSettlementRow {
  id: string;
  cash_advance_id: string;
  date?: string | null;
  description?: string | null;
  amount?: number | string | null;
}

export interface ReimbursementMutationRow {
  id: string;
  cash_account_id?: string | null;
  number?: string | null;
  date?: string | null;
  paid_date?: string | null;
  description?: string | null;
  paid_amount?: number | string | null;
}

export interface AccountCashMutationsInput {
  expenses?: ExpenseMutationRow[];
  cashReceipts?: CashReceiptMutationRow[];
  projectRevenues?: ProjectRevenueMutationRow[];
  invoicePayments?: InvoicePaymentMutationRow[];
  transfers?: CashTransferMutationRow[];
  dividendDisbursements?: DividendMutationRow[];
  cashAdvances?: CashAdvanceMutationRow[];
  advanceCashReturns?: AdvanceReturnSettlementRow[];
  reimbursements?: ReimbursementMutationRow[];
  accountNames?: Map<string, string>;
  salesPersonNameById?: Map<string, string>;
  projectByInvoiceId?: Map<string, string | null>;
  openingDate?: string;
}

export interface CalculatedAccountBalance {
  accountId: string;
  name: string;
  openingBalance: number;
  totalIn: number;
  totalOut: number;
  currentBalance: number;
}

export function parseCashAmount(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toIsoDateString(value: string | Date | null | undefined): string {
  if (!value) return "";
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime())) return "";
  return parsed.toISOString().split("T")[0];
}

export function buildCashBookEntriesForAccount(
  account: CashAccountLedgerMeta,
  input: AccountCashMutationsInput,
): { entries: CashBookEntry[]; currentBalance: number; openingBalance: number } {
  const openingBalance = parseCashAmount(account.opening_balance);
  const openingDate = input.openingDate || `${new Date().getFullYear()}-01-01`;
  const accountNames = input.accountNames || new Map<string, string>();
  const salesPersonNameById = input.salesPersonNameById || new Map<string, string>();
  const projectByInvoiceId = input.projectByInvoiceId || new Map<string, string | null>();

  const entries: CashBookEntry[] = [
    {
      id: "OPENING_BALANCE",
      date: openingDate,
      description: "Saldo awal rekening",
      debit: openingBalance,
      kredit: 0,
      balance: openingBalance,
      category: "Saldo Awal",
      needs_category: false,
      type: "OPENING",
      source_type: "CASH_OPENING_BALANCE",
      can_edit: false,
    },
  ];

  for (const e of input.expenses || []) {
    if (e.cash_account_id !== account.id) continue;
    const amt = parseCashAmount(e.total_amount);
    entries.push({
      id: e.id,
      date: toIsoDateString(e.date),
      number: e.number || undefined,
      description: e.description || "Pengeluaran",
      debit: 0,
      kredit: amt,
      balance: 0,
      category: e.category || "Perlu dikategorikan",
      needs_category: Boolean(e.needs_category || !e.category),
      project_id: e.project_id,
      sales_person_id: e.sales_person_id,
      sales_person_name: e.sales_person_id
        ? salesPersonNameById.get(e.sales_person_id) || null
        : null,
      type: "EXPENSE",
      source_type: "CASH_BOOK_EXPENSE",
      can_edit: e.source === "MANUAL",
    });
  }

  for (const receipt of input.cashReceipts || []) {
    if (receipt.cash_account_id !== account.id) continue;
    entries.push({
      id: receipt.id,
      date: toIsoDateString(receipt.date),
      description: receipt.description || "Pemasukan kas",
      debit: parseCashAmount(receipt.amount),
      kredit: 0,
      balance: 0,
      category: receipt.category || "Pemasukan Lainnya",
      needs_category: false,
      type: "INCOME",
      source_type: "CASH_RECEIPT",
      can_edit: true,
    });
  }

  for (const revenue of input.projectRevenues || []) {
    if (revenue.cash_account_id !== account.id) continue;
    entries.push({
      id: revenue.id,
      date: toIsoDateString(revenue.date),
      description: revenue.description || "Pendapatan proyek",
      debit: parseCashAmount(revenue.amount),
      kredit: 0,
      balance: 0,
      category: "Pendapatan Proyek",
      needs_category: false,
      project_id: revenue.project_id,
      type: "INCOME",
      source_type: "PROJECT_REVENUE",
      can_edit: revenue.source === "MANUAL",
    });
  }

  for (const payment of input.invoicePayments || []) {
    if (payment.cash_account_id !== account.id) continue;
    entries.push({
      id: payment.id,
      date: toIsoDateString(payment.payment_date),
      description: `Pembayaran invoice${payment.reference ? ` • ${payment.reference}` : ""}`,
      debit: parseCashAmount(payment.amount),
      kredit: 0,
      balance: 0,
      category: "Pembayaran Invoice",
      needs_category: false,
      project_id: payment.invoice_id
        ? projectByInvoiceId.get(payment.invoice_id) || null
        : null,
      type: "INCOME",
      source_type: "INVOICE_PAYMENT",
      can_edit: false,
    });
  }

  for (const transfer of input.transfers || []) {
    const amount = parseCashAmount(transfer.amount);
    const matchesIn = transfer.to_account_id === account.id;
    const matchesOut = transfer.from_account_id === account.id;
    if (!matchesIn && !matchesOut) continue;

    const pushTransfer = (isIncoming: boolean, suffix: string) => {
      const otherAccountName = isIncoming
        ? transfer.from_account_id
          ? accountNames.get(transfer.from_account_id) || "Rekening perusahaan"
          : transfer.from_account_name || "Sumber luar perusahaan"
        : transfer.to_account_id
          ? accountNames.get(transfer.to_account_id) || "Rekening perusahaan"
          : "Rekening perusahaan";
      const transferDescription = isIncoming
        ? `Pemindahan Dana dari ${otherAccountName}`
        : `Pemindahan Dana ke ${otherAccountName}`;

      entries.push({
        id: `CASH_TRANSFER_${suffix}${transfer.id}`,
        date: toIsoDateString(transfer.date),
        number: transfer.reference || undefined,
        description: transfer.notes?.trim()
          ? `${transferDescription} — ${transfer.notes.trim()}`
          : transferDescription,
        debit: isIncoming ? amount : 0,
        kredit: isIncoming ? 0 : amount,
        balance: 0,
        category: "Pemindahan Dana",
        needs_category: false,
        transfer_id: transfer.id,
        from_account_id: transfer.from_account_id || null,
        from_account_name: transfer.from_account_name || null,
        to_account_id: transfer.to_account_id || null,
        transfer_notes: transfer.notes || null,
        type: "TRANSFER",
        source_type: "CASH_TRANSFER",
        can_edit: true,
      });
    };

    if (matchesIn) pushTransfer(true, matchesOut ? "IN_" : "");
    if (matchesOut) pushTransfer(false, matchesIn ? "OUT_" : "");
  }

  for (const disbursement of input.dividendDisbursements || []) {
    if (disbursement.cash_account_id !== account.id) continue;
    const amount = parseCashAmount(disbursement.amount);
    const description = `Pencairan dividen kepada ${disbursement.recipient_name || "Pemegang saham"}`;
    entries.push({
      id: `DIVIDEND_DISBURSEMENT_${disbursement.id}`,
      date: toIsoDateString(disbursement.date),
      number: disbursement.reference || undefined,
      description: disbursement.notes?.trim()
        ? `${description} — ${disbursement.notes.trim()}`
        : description,
      debit: 0,
      kredit: amount,
      balance: 0,
      category: "Pencairan Dividen",
      needs_category: false,
      type: "DIVIDEND",
      source_type: "DIVIDEND_DISBURSEMENT",
      can_edit: false,
    });
  }

  const returnsByAdvanceId = new Map<string, AdvanceReturnSettlementRow[]>();
  for (const settlement of input.advanceCashReturns || []) {
    const list = returnsByAdvanceId.get(settlement.cash_advance_id) || [];
    list.push(settlement);
    returnsByAdvanceId.set(settlement.cash_advance_id, list);
  }

  for (const advance of input.cashAdvances || []) {
    if (advance.cash_account_id !== account.id) continue;

    if (!advance.is_opening_balance) {
      const disbursed = getCashAdvanceDisbursedAmount(advance.disbursed_amount, advance.amount);
      if (disbursed > 0) {
        entries.push({
          id: `CASH_ADVANCE_OUT_${advance.id}`,
          date: toIsoDateString(advance.date),
          number: advance.number || undefined,
          description: advance.purpose?.trim()
            ? `Pencairan kasbon: ${advance.purpose.trim()}`
            : `Pencairan kasbon ${advance.number || ""}`.trim(),
          debit: 0,
          kredit: disbursed,
          balance: 0,
          category: "Pencairan Kasbon",
          needs_category: false,
          project_id: advance.project_id,
          type: "ADVANCE",
          source_type: "CASH_ADVANCE_DISBURSEMENT",
          can_edit: false,
        });
      }
    }

    const totalReturned = parseCashAmount(advance.returned_amount);
    if (totalReturned > 0) {
      let remaining = totalReturned;
      const settlementRows = returnsByAdvanceId.get(advance.id) || [];
      for (const settlement of settlementRows) {
        if (remaining <= 0) break;
        const rawAmt = parseCashAmount(settlement.amount);
        if (rawAmt <= 0) continue;
        const applied = Math.min(remaining, rawAmt);
        remaining -= applied;

        entries.push({
          id: `CASH_ADVANCE_RETURN_${settlement.id}`,
          date: toIsoDateString(settlement.date || advance.date),
          number: advance.number || undefined,
          description: settlement.description?.trim()
            ? settlement.description.trim()
            : `Pengembalian kasbon ${advance.number || ""}`.trim(),
          debit: applied,
          kredit: 0,
          balance: 0,
          category: "Pengembalian Kasbon",
          needs_category: false,
          project_id: advance.project_id,
          type: "ADVANCE",
          source_type: "CASH_ADVANCE_RETURN",
          can_edit: false,
        });
      }

      if (remaining > 0.0001) {
        entries.push({
          id: `CASH_ADVANCE_RETURN_BALANCE_${advance.id}`,
          date: toIsoDateString(advance.date),
          number: advance.number || undefined,
          description: `Pengembalian kasbon ${advance.number || advance.purpose || ""}`.trim(),
          debit: remaining,
          kredit: 0,
          balance: 0,
          category: "Pengembalian Kasbon",
          needs_category: false,
          project_id: advance.project_id,
          type: "ADVANCE",
          source_type: "CASH_ADVANCE_RETURN",
          can_edit: false,
        });
      }
    }
  }

  for (const reimbursement of input.reimbursements || []) {
    if (reimbursement.cash_account_id !== account.id) continue;
    const paid = parseCashAmount(reimbursement.paid_amount);
    if (paid <= 0) continue;
    entries.push({
      id: `REIMBURSEMENT_${reimbursement.id}`,
      date: toIsoDateString(reimbursement.paid_date || reimbursement.date),
      number: reimbursement.number || undefined,
      description: reimbursement.description?.trim()
        ? `Reimbursement: ${reimbursement.description.trim()}`
        : `Reimbursement ${reimbursement.number || ""}`.trim(),
      debit: 0,
      kredit: paid,
      balance: 0,
      category: "Reimbursement",
      needs_category: false,
      type: "REIMBURSEMENT",
      source_type: "REIMBURSEMENT_PAYMENT",
      can_edit: false,
    });
  }

  entries.sort((a, b) => {
    if (a.type === "OPENING" && b.type !== "OPENING") return -1;
    if (a.type !== "OPENING" && b.type === "OPENING") return 1;
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.id.localeCompare(b.id);
  });

  let runningBalance = 0;
  for (const entry of entries) {
    runningBalance += entry.debit - entry.kredit;
    entry.balance = runningBalance;
  }

  return {
    entries,
    currentBalance: runningBalance,
    openingBalance,
  };
}

export function calculateAccountBalancesFromMutations(
  accounts: CashAccountLedgerMeta[],
  mutations: AccountCashMutationsInput,
): CalculatedAccountBalance[] {
  return accounts.map((acc) => {
    const { entries, openingBalance, currentBalance } = buildCashBookEntriesForAccount(
      acc,
      mutations,
    );

    let totalIn = 0;
    let totalOut = 0;
    for (const entry of entries) {
      if (entry.type === "OPENING") continue;
      totalIn += entry.debit;
      totalOut += entry.kredit;
    }

    return {
      accountId: acc.id,
      name: acc.name,
      openingBalance,
      totalIn,
      totalOut,
      currentBalance,
    };
  });
}
