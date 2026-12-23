"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  BookOpen,
  Calendar,
  Filter,
  Download,
  AlertCircle,
  RefreshCw,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  FolderKanban,
  CheckCircle2,
  Pencil,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { StatCard } from "@/components/ui/StatCard";
import { Badge } from "@/components/ui/Badge";
import { FastTransactionEntry } from "@/components/cash-book/FastTransactionEntry";
import { DraftExpenseCleanup } from "@/components/cash-book/DraftExpenseCleanup";
import { CashBookEntryEditor } from "@/components/cash-book/CashBookEntryEditor";
import { CashTransferEditor } from "@/components/cash-book/CashTransferEditor";
import { getCashAccountsWithBalances } from "@/app/actions/cashAccountActions";
import { getProjects } from "@/app/actions/projectActions";
import {
  getCashBookTransactions,
  getRecentDescriptions,
} from "@/app/actions/cashBookActions";
import { getSubcontractorPaymentOptions } from "@/app/actions/subcontractorActions";
import type { SubcontractorContractSummary } from "@/app/actions/subcontractorActions";
import { getSalesPersonProjectOptions } from "@/app/actions/salesActions";
import type { SalesPersonProjectOption } from "@/app/actions/salesActions";
import type { CashBookEntry } from "@/lib/validation/cashBook";
import {
  GENERAL_EXPENSE_CATEGORIES,
  PROJECT_EXPENSE_CATEGORIES,
} from "@/lib/accounting/expenseCategories";

function formatCurrency(amount: number) {
  const safe = isNaN(amount) ? 0 : amount;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

const MONTH_NAMES = [
  "Semua Bulan",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export default function CashBookPage() {
  const [entries, setEntries] = useState<CashBookEntry[]>([]);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; opening_balance: number }>>([]);
  const [bookAccounts, setBookAccounts] = useState<Array<{
    id: string;
    name: string;
    opening_balance: number;
    is_active?: boolean;
  }>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string; code: string; status: string }>>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [currentBalance, setCurrentBalance] = useState<number>(0);
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [selectedMonth, setSelectedMonth] = useState<number>(0); // 0 = Semua
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedBook, setSelectedBook] = useState<"ALL" | "GENERAL" | "PROJECT">("ALL");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [recentDescriptions, setRecentDescriptions] = useState<string[]>([]);
  const [subcontractorContracts, setSubcontractorContracts] = useState<SubcontractorContractSummary[]>([]);
  const [salesAssignments, setSalesAssignments] = useState<SalesPersonProjectOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<CashBookEntry | null>(null);
  const [editingTransfer, setEditingTransfer] = useState<CashBookEntry | null>(null);
  const [startWithDelete, setStartWithDelete] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchBookData = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [res, recent] = await Promise.all([
        getCashBookTransactions({
          month: selectedMonth > 0 ? selectedMonth : undefined,
          category: selectedCategory,
          book: selectedBook,
          cashAccountId: selectedAccountId,
          projectId: selectedProjectId || undefined,
        }),
        getRecentDescriptions(),
      ]);
      setBookAccounts(res.accounts);
      setEntries(res.entries);
      setCurrentBalance(res.currentBalance);
      setOpeningBalance(res.openingBalance);
      setRecentDescriptions(recent);
    } catch (err: any) {
      console.error("Gagal memuat buku kas:", err);
      setError(err?.message || "Gagal memuat mutasi buku kas perusahaan.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      getCashAccountsWithBalances(),
      getProjects(),
      getSubcontractorPaymentOptions(),
      getSalesPersonProjectOptions(),
    ])
      .then(([cashAccounts, projectRows, contracts, salesOptions]) => {
        setAccounts(cashAccounts);
        setBookAccounts(cashAccounts);
        setSelectedAccountId((current) => current || cashAccounts[0]?.id || "");
        setProjects(projectRows.map((project) => ({
          id: project.id,
          name: project.name,
          code: project.code,
          status: project.status,
        })));
        setSubcontractorContracts(contracts);
        setSalesAssignments(salesOptions);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error("Gagal memuat pilihan rekening/proyek:", err);
        setError(err instanceof Error ? err.message : "Gagal memuat pilihan transaksi.");
        setIsLoading(false);
      });
  }, []);

  const handleTransactionSaved = async (
    cashAccountId?: string,
    refreshSubcontractorContracts = false
  ) => {
    const refreshContracts = refreshSubcontractorContracts
      ? getSubcontractorPaymentOptions().then(setSubcontractorContracts)
      : Promise.resolve();
    if (cashAccountId && cashAccountId !== selectedAccountId) {
      setSelectedAccountId(cashAccountId);
      await refreshContracts;
    } else {
      await Promise.all([fetchBookData(), refreshContracts]);
    }
  };

  const handleEntryMutationComplete = async (message: string) => {
    setEditingEntry(null);
    setEditingTransfer(null);
    setStartWithDelete(false);
    await handleTransactionSaved(undefined, true);
    setSuccessMessage(message);
  };

  useEffect(() => {
    if (selectedAccountId) void fetchBookData();
  }, [selectedMonth, selectedCategory, selectedBook, selectedAccountId, selectedProjectId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedMonth, selectedCategory, selectedBook, selectedAccountId, selectedProjectId]);

  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const pageStart = entries.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const pageEnd = Math.min(currentPage * pageSize, entries.length);
  const visibleEntries = entries.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageButtons: Array<number | "left-ellipsis" | "right-ellipsis"> = [];
  if (totalPages <= 5) {
    for (let page = 1; page <= totalPages; page++) pageButtons.push(page);
  } else {
    pageButtons.push(1);
    if (currentPage > 3) pageButtons.push("left-ellipsis");
    const windowStart = Math.max(2, currentPage - 1);
    const windowEnd = Math.min(totalPages - 1, currentPage + 1);
    for (let page = windowStart; page <= windowEnd; page++) pageButtons.push(page);
    if (currentPage < totalPages - 2) pageButtons.push("right-ellipsis");
    pageButtons.push(totalPages);
  }

  const projectNames = new Map(projects.map((project) => [project.id, `${project.code} — ${project.name}`]));

  const handleExportCSV = () => {
    const headers = ["Tanggal", "Nomor Ref", "Keterangan", "Proyek", "Kategori", "Debit", "Kredit", "Saldo Berjalan"];
    const rows = entries.map((e) => [
      e.date,
      `"${e.number || "-"}"`,
      `"${e.description.replace(/"/g, '""')}"`,
      `"${(e.project_id && projectNames.get(e.project_id)) || "-"}"`,
      `"${e.category}"`,
      e.debit,
      e.kredit,
      e.balance,
    ]);

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Buku_Kas_Perusahaan_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const totalIn = entries.reduce((sum, e) => sum + e.debit, 0);
  const totalOut = entries.reduce((sum, e) => sum + e.kredit, 0);

  return (
    <div className="space-y-6 pb-16 animate-in fade-in duration-300">
      {/* ── Page Header ── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              RUMA DESAIN INOVASI
            </span>
            <span className="text-zinc-300">•</span>
            <span className="text-[10px] font-semibold text-zinc-600">Time Travel Design</span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl mt-0.5 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-zinc-950" />
            Buku Kas Perusahaan (Lapkeu Perusahaan)
          </h2>
          <p className="text-xs text-zinc-500">
            Catat mutasi rekening. Pemindahan dana tercatat di Buku Kas, tetapi tidak dihitung sebagai pendapatan atau biaya pada laporan laba-rugi.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors shadow-sm self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5 text-zinc-600" />
          <span>Export Excel / CSV</span>
        </button>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Saldo Akhir Kas"
          value={isLoading ? "..." : formatCurrency(currentBalance)}
          subtitle="Saldo berjalan riil saat ini"
          icon={Wallet}
          iconBgColor="bg-emerald-500/10"
          iconColor="text-emerald-700"
          gradient
        />
        <StatCard
          title="Saldo Awal Rekening"
          value={isLoading ? "..." : formatCurrency(openingBalance)}
          subtitle="Saldo pada tanggal mulai pencatatan"
          icon={Calendar}
          iconBgColor="bg-zinc-100"
          iconColor="text-zinc-950"
        />
        <StatCard
          title="Total Uang Masuk"
          value={isLoading ? "..." : formatCurrency(totalIn)}
          subtitle={`${entries.filter((e) => e.debit > 0).length} transaksi masuk`}
          icon={ArrowDownLeft}
          iconBgColor="bg-blue-500/10"
          iconColor="text-blue-700"
        />
        <StatCard
          title="Total Uang Keluar"
          value={isLoading ? "..." : formatCurrency(totalOut)}
          subtitle={`${entries.filter((e) => e.kredit > 0).length} pengeluaran kantor`}
          icon={ArrowUpRight}
          iconBgColor="bg-rose-500/10"
          iconColor="text-rose-700"
        />
      </div>

      <DraftExpenseCleanup />

      {/* ── Input Cepat Ala Excel ── */}
      {accounts.length > 0 ? (
        <div className="space-y-2">
          <p className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
            Pengeluaran dicatat di sini setelah uang benar-benar keluar. Tidak perlu input ulang di menu lain.
          </p>
          <FastTransactionEntry
            onSuccess={handleTransactionSaved}
            recentDescriptions={recentDescriptions}
            accounts={accounts}
            defaultCashAccountId={selectedAccountId}
            subcontractorContracts={subcontractorContracts}
            salesAssignments={salesAssignments}
            projects={projects}
            defaultProjectId={undefined}
            allowProjectSelection
          />
        </div>
      ) : !isLoading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          Buat rekening atau akun kas terlebih dahulu di Treasury &amp; Bank Accounts sebelum mencatat mutasi.
        </div>
      )}

      {/* ── Filter Controls ── */}
      <div className="flex flex-col sm:flex-row items-center justify-between rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-sm gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold">
            <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
            <select
              aria-label="Filter buku pengeluaran"
              value={selectedBook}
              onChange={(event) =>
                setSelectedBook(event.target.value as "ALL" | "GENERAL" | "PROJECT")
              }
              className="bg-transparent font-medium text-zinc-900 focus:outline-none"
            >
              <option value="ALL">Semua buku</option>
              <option value="GENERAL">Buku Besar — Umum</option>
              <option value="PROJECT">Buku Kecil — Proyek</option>
            </select>
          </div>

          {/* Filter Bulan */}
          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold">
            <Calendar className="h-3.5 w-3.5 text-zinc-400" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
              className="bg-transparent font-medium text-zinc-900 focus:outline-none"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={idx} value={idx}>{m}</option>
              ))}
            </select>
          </div>

          {/* Filter Kategori */}
          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold">
            <Filter className="h-3.5 w-3.5 text-zinc-400" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent font-medium text-zinc-900 focus:outline-none max-w-xs truncate"
            >
              <option value="ALL">Semua kategori transaksi</option>
              <option value="Pendapatan Proyek">Pendapatan Proyek</option>
              <option value="Setoran Modal">Setoran Modal</option>
              <option value="Bunga Bank">Bunga Bank</option>
              <option value="Pemasukan Lainnya">Pemasukan Lainnya</option>
              <option value="Pembayaran Invoice">Pembayaran Invoice</option>
              <option value="Pemindahan Dana">Pemindahan Dana</option>
              <option value="Pencairan Dividen">Pencairan Dividen</option>
              <option value="Pencairan Kasbon">Pencairan Kasbon</option>
              <option value="Pengembalian Kasbon">Pengembalian Kasbon</option>
              <option value="Reimbursement">Reimbursement</option>
              <optgroup label="Buku Kecil — Pengeluaran Proyek">
                {PROJECT_EXPENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </optgroup>
              <optgroup label="Buku Besar — Pengeluaran Umum">
                {GENERAL_EXPENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Filter Proyek */}
          <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold">
            <FolderKanban className="h-3.5 w-3.5 text-zinc-400" />
            <select
              aria-label="Filter proyek"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="max-w-[220px] bg-transparent font-medium text-zinc-900 focus:outline-none"
            >
              <option value="">Semua proyek</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </select>
          </div>

          {bookAccounts.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold">
              <Wallet className="h-3.5 w-3.5 text-zinc-400" />
              <select
                aria-label="Filter akun"
                value={selectedAccountId}
                onChange={(event) => setSelectedAccountId(event.target.value)}
                className="max-w-[200px] bg-transparent font-medium text-zinc-900 focus:outline-none"
              >
                {bookAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}{account.is_active === false ? " (Nonaktif — riwayat saja)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <span className="text-xs text-zinc-400 font-medium self-end sm:self-auto">
          {entries.length} baris mutasi
        </span>
      </div>

      {/* ── Error Banner ── */}
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={fetchBookData}
            disabled={isLoading}
            className="inline-flex items-center gap-1 font-semibold text-red-800 hover:underline disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
            {isLoading ? "Memuat..." : "Coba lagi"}
          </button>
        </div>
      )}

      {successMessage && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {successMessage}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Tutup notifikasi"
            className="rounded-md p-1 hover:bg-emerald-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ── Tabel Mutasi Buku Kas Ala Excel ── */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto p-6 pb-0">
        <table className="w-full min-w-[1050px] text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-100 text-zinc-400 font-bold uppercase tracking-wider text-[10px]">
              <th className="pb-3 pl-2">Tanggal</th>
              <th className="pb-3">Keterangan Transaksi</th>
              <th className="pb-3">Proyek</th>
              <th className="pb-3">Kategori</th>
              <th className="pb-3 text-right">Debit (Masuk)</th>
              <th className="pb-3 text-right">Kredit (Keluar)</th>
              <th className="pb-3 pr-2 text-right">Saldo Akhir</th>
              <th className="pb-3 pr-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-zinc-400 animate-pulse">
                  Memuat data transaksi buku kas...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-zinc-400">
                  Tidak ada transaksi buku kas pada filter yang dipilih.
                </td>
              </tr>
            ) : (
              visibleEntries.map((ent) => (
                <tr key={ent.id} className="hover:bg-zinc-50/70 transition-colors">
                  <td className="py-3 pl-2 font-mono text-zinc-500 whitespace-nowrap">
                    {ent.date}
                  </td>
                  <td className="py-3 pr-2">
                    <p className="font-semibold text-zinc-900">
                      {ent.description}
                      {ent.type === "INCOME" && (
                        <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700">Masuk</span>
                      )}
                      {ent.type === "EXPENSE" && (
                        <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700">Keluar</span>
                      )}
                      {ent.type === "TRANSFER" && (
                        <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-indigo-700">Transfer</span>
                      )}
                      {ent.type === "DIVIDEND" && (
                        <span className="ml-2 rounded bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-700">Dividen</span>
                      )}
                      {ent.type === "ADVANCE" && (
                        <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700">Kasbon</span>
                      )}
                      {ent.type === "REIMBURSEMENT" && (
                        <span className="ml-2 rounded bg-orange-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-orange-700">Reimburse</span>
                      )}
                    </p>
                    {ent.number && (
                      <p className="font-mono text-[10px] text-zinc-400">{ent.number}</p>
                    )}
                  </td>
                  <td className="py-3 pr-2 text-zinc-600">
                    {ent.project_id ? (
                      <div>
                        <span className="inline-block max-w-[180px] truncate rounded bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                          {projectNames.get(ent.project_id) || "Proyek"}
                        </span>
                        {ent.sales_person_name && (
                          <Link
                            href={`/sales-persons#${ent.sales_person_id}`}
                            className="mt-1 block text-[10px] text-violet-700 hover:underline"
                          >
                            Sales: {ent.sales_person_name}
                          </Link>
                        )}
                      </div>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                  <td className="py-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                        ent.needs_category
                          ? "bg-amber-100 text-amber-800 border border-amber-300"
                          : "bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      {ent.category}
                    </span>
                  </td>
                  <td className="py-3 pl-4 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                    {ent.debit > 0 ? formatCurrency(ent.debit) : "-"}
                  </td>
                  <td className="py-3 pl-4 text-right font-mono tabular-nums text-rose-700 font-semibold whitespace-nowrap">
                    {ent.kredit > 0 ? formatCurrency(ent.kredit) : "-"}
                  </td>
                  <td className="py-3 pl-4 pr-2 text-right font-mono tabular-nums font-bold text-zinc-950 whitespace-nowrap">
                    {formatCurrency(ent.balance)}
                  </td>
                  <td className="py-3 pr-2 text-right">
                    {ent.can_edit ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSuccessMessage(null);
                            setStartWithDelete(false);
                            if (ent.type === "TRANSFER") {
                              setEditingTransfer(ent);
                            } else {
                              setEditingEntry(ent);
                            }
                          }}
                          aria-label={`Edit transaksi ${ent.description}`}
                          title="Edit transaksi"
                          className="rounded-lg border border-zinc-200 p-2 text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-950"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSuccessMessage(null);
                            if (ent.type === "TRANSFER") {
                              setStartWithDelete(true);
                              setEditingTransfer(ent);
                            } else {
                              setStartWithDelete(true);
                              setEditingEntry(ent);
                            }
                          }}
                          aria-label={`Hapus transaksi ${ent.description}`}
                          title="Hapus transaksi"
                          className="rounded-lg border border-rose-100 p-2 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] text-zinc-300">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
        {!isLoading && entries.length > 0 && (
          <div className="flex flex-col gap-4 border-t border-zinc-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-col gap-1 text-xs text-zinc-500 sm:flex-row sm:items-center sm:gap-3">
              <span>
                Menampilkan <strong className="font-semibold text-zinc-900">{pageStart}–{pageEnd}</strong> dari{" "}
                <strong className="font-semibold text-zinc-900">{entries.length}</strong> mutasi
              </span>
              <label className="flex items-center gap-2">
                Baris per halaman
                <select
                  aria-label="Jumlah baris per halaman"
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setCurrentPage(1);
                  }}
                  className="h-8 rounded-lg border border-zinc-200 bg-white px-2 font-semibold text-zinc-700 outline-none transition focus:border-zinc-400"
                >
                  {[10, 25, 50, 100].map((size) => (
                    <option key={size} value={size}>{size}</option>
                  ))}
                </select>
              </label>
            </div>
            <nav aria-label="Navigasi halaman mutasi" className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={currentPage === 1}
                aria-label="Halaman pertama"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={currentPage === 1}
                aria-label="Halaman sebelumnya"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-1 px-1">
                {pageButtons.map((page) => typeof page === "number" ? (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    aria-label={`Halaman ${page}`}
                    aria-current={currentPage === page ? "page" : undefined}
                    className={`h-9 min-w-9 rounded-lg px-2.5 text-xs font-semibold transition ${
                      currentPage === page
                        ? "bg-zinc-950 text-white shadow-sm"
                        : "text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    {page}
                  </button>
                ) : (
                  <span key={page} aria-hidden="true" className="px-1 text-zinc-400">…</span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={currentPage === totalPages}
                aria-label="Halaman berikutnya"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPage === totalPages}
                aria-label="Halaman terakhir"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>
            </nav>
          </div>
        )}
      </div>
      {editingEntry && (
        <CashBookEntryEditor
          entry={editingEntry}
          projects={projects}
          startWithDelete={startWithDelete}
          onClose={() => setEditingEntry(null)}
          onSaved={() => handleEntryMutationComplete("Transaksi berhasil diperbarui.")}
          onDeleted={() => handleEntryMutationComplete("Transaksi berhasil dihapus.")}
        />
      )}
      {editingTransfer && (
        <CashTransferEditor
          entry={editingTransfer}
          accounts={bookAccounts}
          startWithDelete={startWithDelete}
          onClose={() => {
            setEditingTransfer(null);
            setStartWithDelete(false);
          }}
          onSaved={() => handleEntryMutationComplete("Pemindahan dana berhasil diperbarui.")}
          onDeleted={() => handleEntryMutationComplete("Pemindahan dana berhasil dihapus.")}
        />
      )}
    </div>
  );
}
