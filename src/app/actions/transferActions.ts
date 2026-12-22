"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAuthUser } from "@/lib/auth/auth";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit/auditLogger";

export interface CreateTransferInput {
  from_account_id?: string | null;
  from_account_name?: string;
  to_account_id: string;
  amount: number;
  date?: string;
  reference?: string;
  notes?: string;
}

export async function getCashTransfers() {
  const user = await requireAuthUser();
  const supabase = await createClient();

  const { data: transfers, error } = await supabase
    .from("cash_transfers")
    .select("*")
    .eq("organization_id", user.organizationId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  const accountIds = Array.from(
    new Set(
      (transfers || []).flatMap((transfer) => [
        transfer.from_account_id,
        transfer.to_account_id,
      ].filter((id): id is string => Boolean(id)))
    )
  );
  const creatorIds = Array.from(
    new Set((transfers || []).map((transfer) => transfer.created_by).filter(Boolean))
  ) as string[];

  const [{ data: accounts, error: accountsError }, { data: creators, error: creatorsError }] =
    await Promise.all([
      accountIds.length
        ? supabase
            .from("cash_accounts")
            .select("id, name, account_number")
            .eq("organization_id", user.organizationId)
            .in("id", accountIds)
        : Promise.resolve({ data: [], error: null }),
      creatorIds.length
        ? supabase.from("profiles").select("id, full_name, email").in("id", creatorIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (accountsError) {
    throw new Error(`Gagal memuat rekening transfer: ${accountsError.message}`);
  }
  if (creatorsError) {
    throw new Error(`Gagal memuat pembuat transfer: ${creatorsError.message}`);
  }

  const accountsById = new Map((accounts || []).map((account) => [account.id, account]));
  const creatorsById = new Map((creators || []).map((creator) => [creator.id, creator]));

  return (transfers || []).map((transfer) => ({
    ...transfer,
    from_account: transfer.from_account_id
      ? accountsById.get(transfer.from_account_id) || null
      : transfer.from_account_name
        ? { id: "", name: transfer.from_account_name, account_number: null }
        : null,
    to_account: accountsById.get(transfer.to_account_id) || null,
    creator: transfer.created_by ? creatorsById.get(transfer.created_by) || null : null,
  }));
}

export async function createCashTransfer(input: CreateTransferInput) {
  const user = await requireAuthUser();
  const supabase = await createClient();

  const fromAccountId = input.from_account_id?.trim() || null;
  const fromAccountName = input.from_account_name?.trim() || null;
  const toAccountId = input.to_account_id?.trim();

  if (!toAccountId) {
    throw new Error("Akun tujuan wajib dipilih.");
  }

  if (!fromAccountId && !fromAccountName) {
    throw new Error("Pilih rekening sumber atau isi nama rekening luar perusahaan.");
  }

  if (fromAccountId && fromAccountId === toAccountId) {
    throw new Error("Akun sumber dan akun tujuan tidak boleh sama.");
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("Nominal transfer harus lebih besar dari 0.");
  }

  const transferDateValue = input.date ? new Date(input.date) : new Date();
  if (!Number.isFinite(transferDateValue.getTime())) {
    throw new Error("Tanggal transfer tidak valid.");
  }
  const transferDate = transferDateValue.toISOString();

  const accountIdsToValidate = [fromAccountId, toAccountId].filter((id): id is string => Boolean(id));
  const { data: validAccounts, error: accountError } = await supabase
    .from("cash_accounts")
    .select("id")
    .eq("organization_id", user.organizationId)
    .eq("is_active", true)
    .in("id", accountIdsToValidate);
  if (accountError) throw new Error(`Gagal memvalidasi rekening transfer: ${accountError.message}`);
  if (new Set((validAccounts || []).map((account) => account.id)).size !== accountIdsToValidate.length) {
    throw new Error("Rekening sumber atau tujuan tidak aktif atau bukan milik organisasi ini.");
  }

  let refCode = input.reference?.trim();
  if (!refCode) {
    const year = new Date().getFullYear();
    const rand = Math.floor(1000 + Math.random() * 9000);
    refCode = `TRF-${year}-${rand}`;
  }

  // 1. Simpan transfer record (mutasi tercatat di tabel cash_transfers)
  // Aturan: Saldo kas dihitung dari opening_balance + mutasi, jangan menimpa opening_balance.
  const { data: transferRecord, error: transferError } = await supabase
    .from("cash_transfers")
    .insert({
      organization_id: user.organizationId,
      from_account_id: fromAccountId,
      from_account_name: fromAccountId ? null : fromAccountName,
      to_account_id: toAccountId,
      amount: input.amount,
      date: transferDate,
      reference: refCode,
      notes: input.notes?.trim() || null,
      created_by: user.id,
    })
    .select()
    .single();

  if (transferError) {
    throw new Error(transferError.message);
  }

  // 2. Tulis audit logs
  await logAudit(user, {
    action: "CREATE_TRANSFER",
    entityType: "CASH_TRANSFER",
    entityId: transferRecord.id,
    metadata: {
      reference: refCode,
      amount: input.amount,
      from_account_id: fromAccountId,
      from_account_name: fromAccountId ? null : fromAccountName,
      to_account_id: toAccountId,
    },
  });

  revalidatePath("/transfers");
  revalidatePath("/cash-accounts");
  revalidatePath("/cash-book");
  revalidatePath("/dashboard");
  return transferRecord;
}

export async function updateCashTransfer(id: string, input: CreateTransferInput) {
  const user = await requireAuthUser();
  if (!["OWNER", "FINANCE"].includes(user.role)) {
    throw new Error("Hanya Owner atau Finance yang dapat mengubah pemindahan dana.");
  }

  const supabase = await createClient();
  const { data: original, error: originalError } = await supabase
    .from("cash_transfers")
    .select("*")
    .eq("id", id)
    .eq("organization_id", user.organizationId)
    .maybeSingle();

  if (originalError) throw new Error(`Gagal memuat pemindahan dana: ${originalError.message}`);
  if (!original) throw new Error("Pemindahan dana tidak ditemukan atau bukan milik organisasi ini.");

  const fromAccountId = input.from_account_id?.trim() || null;
  const fromAccountName = input.from_account_name?.trim() || null;
  const toAccountId = input.to_account_id?.trim();

  if (!toAccountId) throw new Error("Akun tujuan wajib dipilih.");
  if (!fromAccountId && !fromAccountName) {
    throw new Error("Pilih rekening sumber atau isi nama rekening luar perusahaan.");
  }
  if (fromAccountId && fromAccountId === toAccountId) {
    throw new Error("Akun sumber dan akun tujuan tidak boleh sama.");
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("Nominal transfer harus lebih besar dari 0.");
  }

  const transferDateValue = input.date ? new Date(input.date) : null;
  if (!transferDateValue || !Number.isFinite(transferDateValue.getTime())) {
    throw new Error("Tanggal transfer tidak valid.");
  }

  const accountIdsToValidate = [fromAccountId, toAccountId].filter((accountId): accountId is string => Boolean(accountId));
  const { data: validAccounts, error: accountError } = await supabase
    .from("cash_accounts")
    .select("id, is_active")
    .eq("organization_id", user.organizationId)
    .in("id", accountIdsToValidate);
  if (accountError) throw new Error(`Gagal memvalidasi rekening transfer: ${accountError.message}`);

  const validAccountsById = new Map((validAccounts || []).map((account) => [account.id, account]));
  for (const accountId of accountIdsToValidate) {
    const account = validAccountsById.get(accountId);
    if (!account) throw new Error("Rekening sumber atau tujuan bukan milik organisasi ini.");
    const isExistingAccount = accountId === original.from_account_id || accountId === original.to_account_id;
    if (!account.is_active && !isExistingAccount) {
      throw new Error("Rekening sumber atau tujuan tidak aktif.");
    }
  }

  const updates = {
    from_account_id: fromAccountId,
    from_account_name: fromAccountId ? null : fromAccountName,
    to_account_id: toAccountId,
    amount: input.amount,
    date: transferDateValue.toISOString(),
    reference: input.reference?.trim() || null,
    notes: input.notes?.trim() || null,
  };
  const { data: updatedTransfer, error: updateError } = await supabase
    .from("cash_transfers")
    .update(updates)
    .eq("id", id)
    .eq("organization_id", user.organizationId)
    .select()
    .maybeSingle();

  if (updateError) throw new Error(`Gagal mengubah pemindahan dana: ${updateError.message}`);
  if (!updatedTransfer) throw new Error("Pemindahan dana tidak terubah. Periksa hak akses Anda.");

  await logAudit(user, {
    action: "UPDATE_TRANSFER",
    entityType: "CASH_TRANSFER",
    entityId: id,
    metadata: { before: original, after: updates },
  });

  revalidatePath("/transfers");
  revalidatePath("/cash-accounts");
  revalidatePath("/cash-book");
  revalidatePath("/dashboard");
  return updatedTransfer;
}

export async function deleteCashTransfer(id: string) {
  const user = await requireAuthUser();
  if (!["OWNER", "FINANCE"].includes(user.role)) {
    throw new Error("Hanya Owner atau Finance yang dapat menghapus pemindahan dana.");
  }

  const supabase = await createClient();

  const { data: deletedTransfer, error } = await supabase
    .from("cash_transfers")
    .delete()
    .eq("id", id)
    .eq("organization_id", user.organizationId)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!deletedTransfer) {
    throw new Error("Pemindahan dana tidak ditemukan atau Anda tidak memiliki akses untuk menghapusnya.");
  }

  await logAudit(user, {
    action: "DELETE_TRANSFER",
    entityType: "CASH_TRANSFER",
    entityId: id,
  });

  revalidatePath("/transfers");
  revalidatePath("/cash-accounts");
  revalidatePath("/cash-book");
  revalidatePath("/dashboard");
  return { success: true };
}
