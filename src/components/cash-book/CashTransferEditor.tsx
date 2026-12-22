"use client";

import { useState } from "react";
import { Loader2, Pencil, Trash2, X } from "lucide-react";
import { deleteCashTransfer, updateCashTransfer } from "@/app/actions/transferActions";
import { DeleteConfirmDialog } from "@/components/modals/DeleteConfirmDialog";
import type { CashBookEntry } from "@/lib/validation/cashBook";
import { parseAmountInput } from "@/lib/parseAmount";

const EXTERNAL_ACCOUNT = "EXTERNAL";

interface CashTransferEditorProps {
  entry: CashBookEntry;
  accounts: Array<{ id: string; name: string; is_active?: boolean }>;
  startWithDelete?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
}

export function CashTransferEditor({
  entry,
  accounts,
  startWithDelete = false,
  onClose,
  onSaved,
  onDeleted,
}: CashTransferEditorProps) {
  const [fromAccountId, setFromAccountId] = useState(entry.from_account_id || EXTERNAL_ACCOUNT);
  const [fromAccountName, setFromAccountName] = useState(entry.from_account_name || "");
  const [toAccountId, setToAccountId] = useState(entry.to_account_id || "");
  const [date, setDate] = useState(entry.date);
  const [amount, setAmount] = useState(String(entry.debit || entry.kredit));
  const [reference, setReference] = useState(entry.number || "");
  const [notes, setNotes] = useState(entry.transfer_notes || "");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(startWithDelete);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      const parsedAmount = parseAmountInput(amount);
      if (parsedAmount === null || parsedAmount <= 0) {
        throw new Error("Nominal transfer harus lebih besar dari 0.");
      }
      if (!entry.transfer_id) throw new Error("ID pemindahan dana tidak ditemukan.");

      await updateCashTransfer(entry.transfer_id, {
        from_account_id: fromAccountId === EXTERNAL_ACCOUNT ? null : fromAccountId,
        from_account_name: fromAccountId === EXTERNAL_ACCOUNT ? fromAccountName : undefined,
        to_account_id: toAccountId,
        amount: parsedAmount,
        date,
        reference,
        notes,
      });
      await onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Gagal mengubah pemindahan dana.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleteConfirmOpen(false);
    setIsDeleting(true);
    setError(null);
    try {
      if (!entry.transfer_id) throw new Error("ID pemindahan dana tidak ditemukan.");
      await deleteCashTransfer(entry.transfer_id);
      await onDeleted();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Gagal menghapus pemindahan dana.");
    } finally {
      setIsDeleting(false);
    }
  };

  const selectableAccounts = accounts.filter(
    (account) => account.is_active !== false
      || account.id === entry.from_account_id
      || account.id === entry.to_account_id
  );
  const availableDestinations = selectableAccounts.filter(
    (account) => fromAccountId === EXTERNAL_ACCOUNT || account.id !== fromAccountId
  );

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
        <form
          onSubmit={handleSave}
          className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl sm:p-6"
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving || isDeleting}
            aria-label="Tutup form edit pemindahan dana"
            className="absolute right-4 top-4 rounded-lg p-2 text-zinc-500 hover:bg-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="mb-5 pr-10">
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Pencil className="h-4 w-4" />
            </div>
            <h2 className="text-lg font-bold text-zinc-950">Edit Pemindahan Dana</h2>
            <p className="mt-1 text-xs text-zinc-500">{entry.description}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs font-semibold text-zinc-700">
              Sumber Dana
              <select
                value={fromAccountId}
                onChange={(event) => {
                  const sourceId = event.target.value;
                  setFromAccountId(sourceId);
                  if (sourceId !== EXTERNAL_ACCOUNT && sourceId === toAccountId) {
                    setToAccountId(selectableAccounts.find((account) => account.id !== sourceId)?.id || "");
                  }
                }}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              >
                <option value={EXTERNAL_ACCOUNT}>Rekening pribadi / luar perusahaan</option>
                {selectableAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}{account.is_active === false ? " (Nonaktif)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {fromAccountId === EXTERNAL_ACCOUNT && (
              <label className="space-y-1.5 text-xs font-semibold text-zinc-700">
                Nama Rekening Pribadi / Sumber Luar
                <input
                  required
                  value={fromAccountName}
                  onChange={(event) => setFromAccountName(event.target.value)}
                  maxLength={150}
                  className="h-10 w-full rounded-lg border border-zinc-200 px-3 text-sm"
                />
              </label>
            )}
            <label className="space-y-1.5 text-xs font-semibold text-zinc-700">
              Rekening Tujuan
              <select
                required
                value={toAccountId}
                onChange={(event) => setToAccountId(event.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              >
                <option value="">Pilih rekening tujuan</option>
                {availableDestinations.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}{account.is_active === false ? " (Nonaktif)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-zinc-700">
              Tanggal Transfer
              <input
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-zinc-700">
              Nominal (Rp)
              <input
                required
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-zinc-700">
              Nomor Referensi
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={100}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              />
            </label>
            <label className="space-y-1.5 text-xs font-semibold text-zinc-700 sm:col-span-2">
              Catatan
              <input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
              />
            </label>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => setIsDeleteConfirmOpen(true)}
              disabled={isSaving || isDeleting}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus pemindahan dana
            </button>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving || isDeleting}
                className="h-10 rounded-lg border border-zinc-200 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || isDeleting}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isSaving ? "Menyimpan..." : "Simpan perubahan"}
              </button>
            </div>
          </div>
        </form>
      </div>

      <DeleteConfirmDialog
        isOpen={isDeleteConfirmOpen}
        onClose={() => setIsDeleteConfirmOpen(false)}
        onConfirm={handleDelete}
        title="Hapus pemindahan dana?"
        description="Transfer akan dihapus dari Buku Kas dan saldo rekening sumber serta tujuan akan diperbarui."
        itemName={entry.description}
        isDeleting={isDeleting}
        confirmLabel="Ya, hapus transfer"
        deletingLabel="Menghapus..."
        cancelLabel="Batal"
      />
    </>
  );
}
