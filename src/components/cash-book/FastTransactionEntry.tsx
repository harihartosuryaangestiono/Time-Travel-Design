"use client";

import { useState, useEffect, useRef } from "react";
import {
  Plus,
  Send,
  Sparkles,
  Clipboard,
  Calendar,
  Layers,
  Building2,
  DollarSign,
  Loader2,
  Check,
  AlertCircle,
} from "lucide-react";
import { createFastTransaction } from "@/app/actions/cashBookActions";
import { createCashTransfer } from "@/app/actions/transferActions";
import type { SubcontractorContractSummary } from "@/app/actions/subcontractorActions";
import type { SalesPersonProjectOption } from "@/app/actions/salesActions";
import {
  getExpenseBookCategories,
  isSalesMarketingCategory,
  type ExpenseBook,
} from "@/lib/accounting/expenseCategories";
import { parseAmountInput } from "@/lib/parseAmount";

interface FastTransactionEntryProps {
  onSuccess: (cashAccountId?: string, refreshSubcontractorContracts?: boolean) => void;
  recentDescriptions?: string[];
  projects?: Array<{ id: string; name: string; status: string }>;
  accounts: Array<{ id: string; name: string; opening_balance: number }>;
  defaultCashAccountId?: string;
  subcontractorContracts?: SubcontractorContractSummary[];
  salesAssignments?: SalesPersonProjectOption[];
  defaultProjectId?: string;
  defaultTransactionYear?: number;
  allowProjectSelection?: boolean;
}

// Heuristik Saran Kategori Otomatis berdasarkan kata kunci
function guessCategory(desc: string, book: ExpenseBook): string | null {
  const lower = desc.toLowerCase();
  if (lower.includes("sales person") || lower.includes("komisi") || lower.includes("ads") || lower.includes("iklan") || lower.includes("instagram") || lower.includes("flyer") || lower.includes("marketing") || lower.includes("brosur")) {
    return "Marketing & Sales";
  }
  if (book === "PROJECT") {
    if (lower.includes("print") || lower.includes("cetak")) return "Document Printing";
    if (lower.includes("gaji") || lower.includes("gajian") || lower.includes("thr") || lower.includes("upah")) return "Worker Salary";
    if (lower.includes("kaca") || lower.includes("glass") || lower.includes("aluminium") || lower.includes("aluminum")) return "Subcontractor - Glass & Aluminium";
    if (lower.includes("baja") || lower.includes("besi") || lower.includes("steel")) return "Subcontractor - Iron & Steel";
    if (lower.includes("marmer") || lower.includes("marble")) return "Subcontractor - Marmer";
    if (lower.includes("sofa")) return "Subcontractor - Sofa";
    if (lower.includes("gorden") || lower.includes("curtain")) return "Subcontractor - Gorden";
    if (lower.includes("rolling door") || lower.includes("rollingdoor")) return "Subcontractor - Rolling Door";
    if (lower.includes("rayap") || lower.includes("termite")) return "Subcontractor - Rayap";
    if (lower.includes("bore pile") || lower.includes("borepile") || lower.includes("bore-pile") || lower.includes("strauss pile")) return "Subcontractor - Bore Pile";
    if (lower.includes("demobilisasi") || lower.includes("mobilisasi") || lower.includes("mob-demob") || lower.includes("mobdemob") || lower.includes("demob")) return "Subcontractor - Demobilisasi";
    if (lower.includes("pintu") || lower.includes("jendela") || lower.includes("door") || lower.includes("window")) return "Subcontractor - Wood Door & Window";
    if (lower.includes("mep") || lower.includes("listrik") || lower.includes("plumbing")) return "Subcontractor - MEP";
    if (lower.includes("interior") || lower.includes("furniture")) return "Subcontractor - Interior";
    if (lower.includes("sampah") || lower.includes("waste") || lower.includes("puing")) return "Construction Waste";
    if (lower.includes("grab") || lower.includes("gojek") || lower.includes("bensin") || lower.includes("tol") || lower.includes("parkir") || lower.includes("transport")) return "Project Transportation";
    if (lower.includes("sewa") || lower.includes("utilitas") || lower.includes("listrik proyek")) return "Rent & Utilities";
    if (lower.includes("semen") || lower.includes("pasir") || lower.includes("bata") || lower.includes("material") || lower.includes("procurement")) return "Project Material Procurement";
    return null;
  }
  if (lower.includes("gaji") || lower.includes("gajian") || lower.includes("thr")) return "Staff Salary";
  if (lower.includes("grab") || lower.includes("gojek") || lower.includes("bensin") || lower.includes("tol") || lower.includes("parkir") || lower.includes("transport")) return "Operational Transportation";
  if (lower.includes("makan") || lower.includes("kopi") || lower.includes("snack") || lower.includes("konsumsi") || lower.includes("refreshment")) return "Office Consumption & Refreshment";
  if (lower.includes("jamuan") || lower.includes("klien") || lower.includes("entertain") || lower.includes("meeting")) return "Hospitality & Representation";
  if (lower.includes("ads") || lower.includes("iklan") || lower.includes("instagram") || lower.includes("flyer") || lower.includes("marketing") || lower.includes("brosur")) return "Marketing & Sales";
  if (lower.includes("admin") || lower.includes("pajak bca") || lower.includes("biaya bca") || lower.includes("bank")) return "Bank Administration Fee";
  if (lower.includes("renovasi") || lower.includes("cat kantor") || lower.includes("partisi")) return "Office Renovation";
  if (lower.includes("legal") || lower.includes("notaris") || lower.includes("materai")) return "Company Legal";
  if (lower.includes("meja") || lower.includes("kursi") || lower.includes("lemari") || lower.includes("inventaris") || lower.includes("laptop") || lower.includes("hp") || lower.includes("ipad")) return "Inventory";
  if (lower.includes("sewa") || lower.includes("utilitas") || lower.includes("listrik kantor")) return "Office Rent & Utilities";
  return null;
}

export function FastTransactionEntry({
  onSuccess,
  recentDescriptions = [],
  projects = [],
  accounts,
  defaultCashAccountId,
  subcontractorContracts = [],
  salesAssignments = [],
  defaultProjectId,
  defaultTransactionYear = new Date().getFullYear(),
  allowProjectSelection = true,
}: FastTransactionEntryProps) {
  const [date, setDate] = useState(() =>
    defaultTransactionYear === new Date().getFullYear()
      ? new Date().toISOString().split("T")[0]
      : `${defaultTransactionYear}-01-01`
  );
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState<"INCOME" | "EXPENSE" | "TRANSFER">("EXPENSE");
  const [expenseBook, setExpenseBook] = useState<ExpenseBook>(defaultProjectId ? "PROJECT" : "GENERAL");
  const [cashAccountId, setCashAccountId] = useState(defaultCashAccountId || "");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [projectId, setProjectId] = useState(defaultProjectId || "");
  const [subcontractorContractId, setSubcontractorContractId] = useState("");
  const [salesAssignmentKey, setSalesAssignmentKey] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [smartSuggestion, setSmartSuggestion] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");

  const descInputRef = useRef<HTMLInputElement>(null);
  const selectedSalesAssignment = salesAssignments.find(
    (assignment) => `${assignment.salesPersonId}:${assignment.projectId}` === salesAssignmentKey
  );
  const projectSubcontractorContracts = subcontractorContracts.filter(
    (contract) => contract.projectId === projectId
  );
  const projectOptions =
    type === "EXPENSE" && expenseBook === "PROJECT"
      ? projects.filter((project) => project.status === "ACTIVE")
      : projects;
  const isProjectEntry = Boolean(defaultProjectId);

  useEffect(() => {
    setCashAccountId((currentAccountId) => {
      const preferredAccount = accounts.find((account) => account.id === defaultCashAccountId);
      if (preferredAccount) return preferredAccount.id;
      if (!accounts.some((account) => account.id === currentAccountId)) {
        return accounts[0]?.id || "";
      }
      return currentAccountId;
    });
  }, [accounts, defaultCashAccountId]);

  useEffect(() => {
    if (
      !accounts.some((account) => account.id === destinationAccountId) ||
      destinationAccountId === cashAccountId
    ) {
      setDestinationAccountId(
        accounts.find((account) => account.id !== cashAccountId)?.id || ""
      );
    }
  }, [accounts, cashAccountId, destinationAccountId]);

  const handleCategoryChange = (value: string) => {
    setCategory(value);
    if (type === "EXPENSE" && isSalesMarketingCategory(value)) {
      setExpenseBook("GENERAL");
      if (!defaultProjectId) setProjectId("");
      setSubcontractorContractId("");
      return;
    }

    setSalesAssignmentKey("");
    if (type === "EXPENSE" && defaultProjectId) {
      setExpenseBook("PROJECT");
      setProjectId(defaultProjectId);
    }
  };

  const handleDescChange = (val: string, book = expenseBook) => {
    setDescription(val);
    const suggested = type === "EXPENSE" ? guessCategory(val, book) : null;
    if (suggested) {
      setSmartSuggestion(suggested);
      if (!category) {
        handleCategoryChange(suggested);
      }
    } else {
      setSmartSuggestion(null);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    if (!description.trim()) {
      setErrorMsg("Keterangan transaksi wajib diisi.");
      return;
    }
    if (type !== "TRANSFER" && !category) {
      setErrorMsg("Kategori transaksi wajib dipilih.");
      return;
    }
    if (!cashAccountId) {
      setErrorMsg("Pilih rekening atau kas yang menerima atau membayar transaksi.");
      return;
    }
    if (type === "TRANSFER" && !destinationAccountId) {
      setErrorMsg("Pilih rekening tujuan yang berbeda dari rekening sumber.");
      return;
    }
    const parsedAmount = parseAmountInput(amount);
    if (parsedAmount === null || parsedAmount <= 0) {
      setErrorMsg("Nominal pengeluaran harus lebih besar dari 0.");
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMsg(null);

      if (type === "TRANSFER") {
        await createCashTransfer({
          from_account_id: cashAccountId,
          to_account_id: destinationAccountId,
          amount: parsedAmount,
          date,
          notes: description.trim(),
        });
      } else {
        const result = await createFastTransaction({
          date,
          description: description.trim(),
          category,
          amount: parsedAmount,
          type,
          project_id:
            type === "INCOME"
              ? projectId || null
              : category === "Marketing & Sales"
              ? selectedSalesAssignment?.projectId || defaultProjectId || null
              : expenseBook === "PROJECT"
                ? projectId || null
                : null,
          sales_person_id:
            type === "EXPENSE" && category === "Marketing & Sales"
              ? selectedSalesAssignment?.salesPersonId || null
              : null,
          subcontractor_contract_id:
            type === "EXPENSE" && expenseBook === "PROJECT" ? subcontractorContractId || null : null,
          cash_account_id: cashAccountId,
        });
        if (!result.success) throw new Error(result.error);
      }

      // Reset form dan fokus kembali ke input keterangan agar siap input baris berikutnya
      setDescription("");
      setAmount("");
      setCategory("");
      setSalesAssignmentKey("");
      setSubcontractorContractId("");
      setSmartSuggestion(null);
      if (descInputRef.current) {
        descInputRef.current.focus();
      }

      onSuccess(
        type === "TRANSFER" ? cashAccountId : undefined,
        Boolean(subcontractorContractId)
      );
    } catch (err: any) {
      console.error("Gagal simpan transaksi cepat:", err);
      setErrorMsg(err?.message || "Gagal menyimpan transaksi.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Paste multiple rows dari Excel (Tab-delimited: Tanggal \t Keterangan \t Kategori \t Nominal)
  const handleBatchPasteSubmit = async () => {
    if (isSubmitting || !pasteText.trim()) return;
    const lines = pasteText.trim().split("\n");
    setIsSubmitting(true);
    setErrorMsg(null);

    let successCount = 0;
    try {
      for (const line of lines) {
        const cols = line.split("\t");
        if (cols.length >= 2) {
          const rowDate = cols[0]?.trim() || new Date().toISOString().split("T")[0];
          const rowDesc = cols[1]?.trim() || "";
          const rowCat = cols[2]?.trim() || guessCategory(rowDesc, expenseBook) || "";
          const rowAmt = parseAmountInput(cols[3] || "") || 0;

          if (rowDesc && rowAmt > 0) {
            const result = await createFastTransaction({
              date: rowDate.includes("-") ? rowDate : new Date().toISOString().split("T")[0],
              description: rowDesc,
              category: rowCat,
              amount: rowAmt,
              type: "EXPENSE",
              project_id: expenseBook === "PROJECT" ? projectId || null : null,
              cash_account_id: cashAccountId,
            });
            if (!result.success) throw new Error(result.error);
            successCount++;
          }
        }
      }

      setPasteModalOpen(false);
      setPasteText("");
      onSuccess();
    } catch (err: any) {
      setErrorMsg(`Gagal memproses paste Excel: ${err?.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-3 border-b border-zinc-100 gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-950 text-white">
            <Plus className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-zinc-950">Input Cepat Ala Excel</h4>
            <p className="text-[11px] text-zinc-500">
              Tekan Enter untuk simpan dan langsung lanjut ke baris berikutnya
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPasteModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors self-start sm:self-auto"
        >
          <Clipboard className="h-3.5 w-3.5 text-zinc-500" />
          <span>Paste Banyak Baris Excel</span>
        </button>
      </div>

      {errorMsg && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {smartSuggestion && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-[11px] text-blue-800 animate-in fade-in">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-blue-600" />
            <span>Saran Kategori Otomatis: <strong>{smartSuggestion}</strong></span>
          </div>
          <button
            type="button"
            onClick={() => handleCategoryChange(smartSuggestion)}
            className="font-bold underline hover:text-blue-950"
          >
            Terapkan
          </button>
        </div>
      )}

      {/* Baris Input Inline Ala Excel */}
      <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div>
          <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Jenis transaksi
          </label>
          <select
            value={type}
            onChange={(e) => {
                const nextType = e.target.value as "INCOME" | "EXPENSE" | "TRANSFER";
                setType(nextType);
                setCategory("");
                setSmartSuggestion(null);
                setSubcontractorContractId("");
                setSalesAssignmentKey("");
                if (nextType === "TRANSFER") setProjectId("");
                if (nextType === "EXPENSE" && defaultProjectId) {
                  setExpenseBook("PROJECT");
                  setProjectId(defaultProjectId);
                }
              }}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
          >
            <option value="EXPENSE">Uang keluar</option>
            <option value="INCOME">Uang masuk</option>
            <option value="TRANSFER">Pemindahan Dana</option>
          </select>
        </div>
        <div>
          <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {type === "TRANSFER" ? "Rekening sumber *" : "Rekening / kas *"}
          </label>
          <select
            required
            value={cashAccountId}
            onChange={(e) => setCashAccountId(e.target.value)}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
          >
            <option value="">Pilih rekening / kas</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
        </div>
        {type === "TRANSFER" && (
          <div>
            <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Rekening tujuan *
            </label>
            <select
              required
              value={destinationAccountId}
              onChange={(e) => setDestinationAccountId(e.target.value)}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
            >
              <option value="">Pilih rekening tujuan</option>
              {accounts
                .filter((account) => account.id !== cashAccountId)
                .map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
            </select>
          </div>
        )}
        {type === "EXPENSE" && allowProjectSelection && (
          <div>
            <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Buku pengeluaran
            </label>
            <select
              value={expenseBook}
              onChange={(e) => {
                const nextBook = e.target.value as ExpenseBook;
                setExpenseBook(nextBook);
                setProjectId("");
                setSubcontractorContractId("");
                setSalesAssignmentKey("");
                setCategory("");
                setSmartSuggestion(null);
              }}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
            >
              <option value="PROJECT">Buku Kecil — Proyek</option>
              <option value="GENERAL">Buku Besar — Umum</option>
            </select>
          </div>
        )}
        {allowProjectSelection &&
          (type === "INCOME" || (type === "EXPENSE" && expenseBook === "PROJECT")) && (
          <div>
            <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Proyek {type === "EXPENSE" ? "*" : "(opsional)"}
            </label>
            <select
              required={type === "EXPENSE"}
              value={projectId}
              disabled={Boolean(subcontractorContractId)}
              onChange={(e) => {
                setProjectId(e.target.value);
                setSubcontractorContractId("");
                if (type === "EXPENSE" && e.target.value) setExpenseBook("PROJECT");
              }}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
            >
              <option value="">{type === "EXPENSE" ? "Pilih proyek" : "Tidak terkait proyek"}</option>
              {projectOptions.map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </select>
          </div>
        )}
        {type === "EXPENSE" && expenseBook === "PROJECT" && allowProjectSelection && (
          <div className="sm:col-span-3">
            <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Borongan subkontraktor (opsional)
            </label>
            <select
              value={subcontractorContractId}
              onChange={(e) => {
                const selected = subcontractorContracts.find((contract) => contract.id === e.target.value);
                setSubcontractorContractId(e.target.value);
                if (selected) {
                  setExpenseBook("PROJECT");
                  setProjectId(selected.projectId);
                  setSalesAssignmentKey("");
                  setDescription(`Pembayaran borongan ${selected.subcontractorName}`);
                  setCategory("");
                  setSmartSuggestion(null);
                }
              }}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
            >
              <option value="">
                {projectId ? "Tidak terkait borongan" : "Pilih proyek terlebih dahulu"}
              </option>
              {projectSubcontractorContracts.map((contract) => (
                <option key={contract.id} value={contract.id} disabled={contract.remainingAmount <= 0}>
                  {contract.subcontractorName}: sisa {new Intl.NumberFormat("id-ID").format(contract.remainingAmount)}
                </option>
              ))}
            </select>
            {subcontractorContractId && (
              <p className="mt-1 text-[10px] text-emerald-700">
                Proyek akan mengikuti borongan yang dipilih. Pembayaran tidak boleh melebihi sisa borongan.
              </p>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-center">
        {/* Tanggal */}
        <div className="sm:col-span-2">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-0.5">
            Tanggal
          </label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-900 focus:border-zinc-950 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Keterangan dengan Datalist Autocomplete */}
        <div className="sm:col-span-4">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-0.5">
            Keterangan Transaksi *
          </label>
          <input
            ref={descInputRef}
            type="text"
            required
            list="recent-descriptions"
            placeholder={
              type === "TRANSFER"
                ? "Misal: Pemindahan dana ke rekening PT"
                : type === "INCOME"
                  ? "Misal: Pembayaran termin proyek..."
                  : expenseBook === "PROJECT"
                    ? "Misal: Pengadaan material proyek..."
                    : "Misal: Biaya website perusahaan..."
            }
            value={description}
            onChange={(e) => handleDescChange(e.target.value)}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-900 focus:border-zinc-950 focus:bg-white focus:outline-none"
          />
          <datalist id="recent-descriptions">
            {recentDescriptions.map((desc, i) => (
              <option key={i} value={desc} />
            ))}
          </datalist>
        </div>

        {/* Kategori (Wajib) */}
        {type !== "TRANSFER" && (
          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-0.5">
              Kategori (Wajib) *
            </label>
            <select
              required
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className={`h-9 w-full rounded-xl border px-2.5 text-xs font-semibold focus:border-zinc-950 focus:bg-white focus:outline-none ${
                category ? "border-zinc-200 bg-zinc-50 text-zinc-900" : "border-amber-300 bg-amber-50/50 text-amber-800"
              }`}
            >
              <option value="">-- Pilih Kategori --</option>
              {type === "INCOME" ? (
                <optgroup label="Kategori pemasukan">
                  <option value="Pendapatan Proyek">Pendapatan Proyek</option>
                  <option value="Setoran Modal">Setoran Modal</option>
                  <option value="Bunga Bank">Bunga Bank</option>
                  <option value="Pemasukan Lainnya">Pemasukan Lainnya</option>
                </optgroup>
              ) : isProjectEntry ? (
                <>
                  <optgroup label="Buku Kecil — Pengeluaran Proyek">
                    {getExpenseBookCategories("PROJECT").map((expenseCategory) => (
                      <option key={expenseCategory} value={expenseCategory}>{expenseCategory}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Buku Besar">
                    <option value="Marketing & Sales">Marketing &amp; Sales</option>
                  </optgroup>
                </>
              ) : (
                <optgroup label={expenseBook === "PROJECT" ? "Buku Kecil — Pengeluaran Proyek" : "Buku Besar — Pengeluaran Umum"}>
                  {getExpenseBookCategories(expenseBook).map((expenseCategory) => (
                    <option key={expenseCategory} value={expenseCategory}>{expenseCategory}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        )}

        {type === "EXPENSE" && category === "Marketing & Sales" && (
          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-0.5">
              Sales Person &amp; Proyek (opsional)
            </label>
            <select
              value={salesAssignmentKey}
              onChange={(event) => {
                const assignment = salesAssignments.find(
                  (option) => `${option.salesPersonId}:${option.projectId}` === event.target.value
                );
                setSalesAssignmentKey(event.target.value);
                if (assignment) {
                  setProjectId(assignment.projectId);
                  setDescription(`Komisi ${assignment.salesPersonName} — ${assignment.projectName}`);
                }
              }}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-semibold text-zinc-900"
            >
              <option value="">Pengeluaran marketing umum (tanpa komisi sales)</option>
              {salesAssignments.map((assignment) => (
                <option
                  key={`${assignment.salesPersonId}:${assignment.projectId}`}
                  value={`${assignment.salesPersonId}:${assignment.projectId}`}
                >
                  {assignment.salesPersonName} — {assignment.projectCode} {assignment.projectName} (
                  {assignment.commissionRate}% = {new Intl.NumberFormat("id-ID").format(assignment.commissionAmount)})
                </option>
              ))}
            </select>
            {salesAssignments.length === 0 && (
              <p className="mt-1 text-[10px] text-amber-700">
                Belum ada sales yang ditugaskan ke proyek. Atur penugasan di halaman Sales Person.
              </p>
            )}
          </div>
        )}

        {/* Nominal (Rp) */}
        <div className="sm:col-span-2">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-0.5">
            Nominal (Rp) *
          </label>
          <input
            type="text"
            inputMode="decimal"
            required
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 font-mono text-xs font-bold text-zinc-900 focus:border-zinc-950 focus:bg-white focus:outline-none text-right"
          />
        </div>

        {/* Tombol Simpan (Enter to Submit) */}
        <div className="sm:col-span-1 pt-4">
          <button
            type="submit"
            disabled={isSubmitting}
            title={isSubmitting ? "Menyimpan transaksi..." : "Simpan (Enter)"}
            className="h-9 w-full rounded-xl bg-zinc-950 flex items-center justify-center gap-1.5 text-white hover:bg-black active:scale-95 transition-all disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-[10px] font-semibold">Menyimpan...</span>
              </>
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>

      {/* Modal Paste Banyak Baris Excel */}
      {pasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setPasteModalOpen(false)} />
          <div className="relative w-full max-w-lg rounded-3xl border border-zinc-200 bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-zinc-950 mb-1">
              Paste Baris Transaksi dari Excel
            </h3>
            <p className="text-xs text-zinc-500 mb-4">
              Salin baris pengeluaran dari Excel (Format kolom: <code>Tanggal [Tab] Keterangan [Tab] Kategori [Tab] Nominal</code>) lalu tempel di kotak berikut.
            </p>

            <textarea
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="2026-06-12	Pengadaan material	Project Material Procurement	140000&#10;2026-06-15	Gaji karyawan	Staff Salary	45000"
              className="w-full rounded-2xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-900 focus:border-zinc-950 focus:bg-white focus:outline-none"
            />

            <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setPasteModalOpen(false)}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleBatchPasteSubmit}
                disabled={isSubmitting || !pasteText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Impor Baris Ini</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
