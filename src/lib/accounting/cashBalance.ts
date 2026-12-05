import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetchAll";
import {
  calculateAccountBalancesFromMutations,
  type CalculatedAccountBalance,
  type CashAdvanceMutationRow,
  type CashReceiptMutationRow,
  type CashTransferMutationRow,
  type DividendMutationRow,
  type ExpenseMutationRow,
  type InvoicePaymentMutationRow,
  type ProjectRevenueMutationRow,
  type ReimbursementMutationRow,
} from "@/lib/accounting/cashLedgerMapping";

export type AccountBalanceResult = CalculatedAccountBalance;

/**
 * Menghitung saldo kas riil berdasarkan:
 * Saldo = opening_balance + seluruh pemasukan (termin proyek, transfer masuk, pelunasan kasbon tunai, dll.)
 *         - seluruh pengeluaran (biaya operasional, pengeluaran proyek, kasbon keluar, transfer keluar, dividen, reimbursement).
 * Tidak pernah menimpa opening_balance.
 */
export async function getAccountsWithCalculatedBalance(
  organizationId: string,
): Promise<AccountBalanceResult[]> {
  const supabase = await createClient();

  // 1. Ambil akun kas aktif
  const { data: accounts, error } = await supabase
    .from("cash_accounts")
    .select("id, name, opening_balance, account_number, type")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("name");

  if (error) {
    throw new Error(`Gagal memuat rekening kas: ${error.message}`);
  }
  if (!accounts || accounts.length === 0) return [];

  const accountIds = accounts.map((acc) => acc.id);

  // 2-8. Ambil seluruh mutasi kas dengan pagination agar tidak terpotong batas 1.000 baris PostgREST
  const [
    projectRevenues,
    invoicePayments,
    cashReceipts,
    transfers,
    dividendDisbursements,
    expenses,
    cashAdvances,
    reimbursements,
  ] = await Promise.all([
    fetchAllRows<ProjectRevenueMutationRow>(
      (from, to) =>
        supabase
          .from("project_revenues")
          .select("id, cash_account_id, amount")
          .eq("organization_id", organizationId)
          .order("id", { ascending: true })
          .range(from, to),
      "pendapatan proyek untuk saldo rekening",
    ),
    fetchAllRows<InvoicePaymentMutationRow>(
      (from, to) =>
        supabase
          .from("invoice_payments")
          .select("id, cash_account_id, amount")
          .in("cash_account_id", accountIds)
          .order("id", { ascending: true })
          .range(from, to),
      "pembayaran invoice untuk saldo rekening",
    ),
    fetchAllRows<CashReceiptMutationRow>(
      (from, to) =>
        supabase
          .from("cash_receipts")
          .select("id, cash_account_id, amount")
          .eq("organization_id", organizationId)
          .order("id", { ascending: true })
          .range(from, to),
      "penerimaan kas untuk saldo rekening",
    ),
    fetchAllRows<CashTransferMutationRow>(
      (from, to) =>
        supabase
          .from("cash_transfers")
          .select("id, from_account_id, to_account_id, amount")
          .eq("organization_id", organizationId)
          .order("id", { ascending: true })
          .range(from, to),
      "pemindahan dana untuk saldo rekening",
    ),
    fetchAllRows<DividendMutationRow>(
      (from, to) =>
        supabase
          .from("dividend_disbursements")
          .select("id, cash_account_id, amount")
          .eq("organization_id", organizationId)
          .order("id", { ascending: true })
          .range(from, to),
      "pencairan dividen untuk saldo rekening",
    ),
    fetchAllRows<ExpenseMutationRow>(
      (from, to) =>
        supabase
          .from("expenses")
          .select("id, cash_account_id, total_amount, status")
          .eq("organization_id", organizationId)
          .in("status", ["APPROVED", "POSTED"])
          .order("id", { ascending: true })
          .range(from, to),
      "pengeluaran untuk saldo rekening",
    ),
    fetchAllRows<CashAdvanceMutationRow>(
      (from, to) =>
        supabase
          .from("cash_advances")
          .select("id, cash_account_id, amount, disbursed_amount, returned_amount, status, is_opening_balance")
          .eq("organization_id", organizationId)
          .in("status", ["DISBURSED", "PARTIALLY_SETTLED", "SETTLED"])
          .order("id", { ascending: true })
          .range(from, to),
      "kasbon untuk saldo rekening",
    ),
    fetchAllRows<ReimbursementMutationRow>(
      (from, to) =>
        supabase
          .from("reimbursements")
          .select("id, cash_account_id, paid_amount, status")
          .eq("organization_id", organizationId)
          .eq("status", "PAID")
          .order("id", { ascending: true })
          .range(from, to),
      "reimbursement untuk saldo rekening",
    ),
  ]);

  return calculateAccountBalancesFromMutations(accounts, {
    projectRevenues,
    invoicePayments,
    cashReceipts,
    transfers,
    dividendDisbursements,
    expenses,
    cashAdvances,
    reimbursements,
  });
}
