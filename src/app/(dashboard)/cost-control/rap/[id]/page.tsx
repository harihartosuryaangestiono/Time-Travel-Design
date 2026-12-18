"use client";

import { Fragment, useEffect, useState, useCallback, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ClipboardCheck,
  ArrowLeft,
  RefreshCw,
  Edit2,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  User,
  DollarSign,
  TrendingDown,
  X,
  Loader2,
  FileSpreadsheet,
  FileText,
  Boxes,
  HardHat,
  ChevronDown,
  ChevronRight,
  Layers,
  Download,
  Search,
  Send,
} from "lucide-react";
import {
  getRapProjectDetail,
  updateRapItem,
  getBudgetVsActualComparison,
  syncRapMaterialsToProjectPlan,
  RapProjectItem,
  RapWorkItem,
  BudgetVsActualComparison,
} from "@/app/actions/cost-control/rapActions";
import { formatRapQuantity } from "@/lib/cost-control/rapTakeoff";
import { StatCard } from "@/components/ui/StatCard";
import { Badge } from "@/components/ui/Badge";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatDocumentDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export default function RapDetailWorksheetPage() {
  const params = useParams();
  const rapId = params.id as string;

  const [rap, setRap] = useState<RapProjectItem | null>(null);
  const [comparison, setComparison] = useState<BudgetVsActualComparison | null>(null);
  const [activeTab, setActiveTab] = useState<"ITEMS" | "MATERIAL_TAKEOFF" | "LABOR_TAKEOFF" | "COMPARISON">("MATERIAL_TAKEOFF");
  const [wastePercent, setWastePercent] = useState<number>(0);
  const [materialSearch, setMaterialSearch] = useState("");
  const [isSyncingMaterials, setIsSyncingMaterials] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Expanded items in WBS table
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  // Edit item modal
  const [showEditItemModal, setShowEditItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<RapWorkItem | null>(null);
  const [editForm, setEditForm] = useState({
    target_material_cost: 0,
    target_labor_cost: 0,
    target_equipment_cost: 0,
    procurement_schedule: "",
    execution_schedule: "",
    pic_name: "",
  });

  const fetchData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const detail = await getRapProjectDetail(rapId, { wastePercent });
      setRap(detail);

      if (detail.project_id) {
        const comp = await getBudgetVsActualComparison(detail.project_id);
        setComparison(comp);
      }
    } catch (err: any) {
      console.error("Gagal memuat detail RAP:", err);
      setError(err?.message || "Gagal memuat worksheet RAP.");
    } finally {
      setIsLoading(false);
    }
  }, [rapId, wastePercent]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const toggleExpand = (id: string) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenEdit = (item: RapWorkItem) => {
    setEditingItem(item);
    setEditForm({
      target_material_cost: item.target_material_cost,
      target_labor_cost: item.target_labor_cost,
      target_equipment_cost: item.target_equipment_cost,
      procurement_schedule: item.procurement_schedule || "",
      execution_schedule: item.execution_schedule || "",
      pic_name: item.pic_name || "",
    });
    setShowEditItemModal(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || isSavingItem) return;
    try {
      setIsSavingItem(true);
      await updateRapItem(editingItem.id, rapId, {
        target_material_cost: Number(editForm.target_material_cost),
        target_labor_cost: Number(editForm.target_labor_cost),
        target_equipment_cost: Number(editForm.target_equipment_cost),
        procurement_schedule: editForm.procurement_schedule,
        execution_schedule: editForm.execution_schedule,
        pic_name: editForm.pic_name,
      });

      setSuccessMsg("Target biaya item RAP berhasil diperbarui.");
      setShowEditItemModal(false);
      fetchData();
    } catch (err: any) {
      setError(err?.message || "Gagal memperbarui item RAP.");
    } finally {
      setIsSavingItem(false);
    }
  };

  const totalCalculatedMaterials = useMemo(() => {
    return (rap?.material_takeoff || []).reduce((sum, m) => sum + m.total_cost, 0);
  }, [rap?.material_takeoff]);

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return (rap?.material_takeoff || []).filter((m) =>
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.unit.toLowerCase().includes(q) ||
      m.used_in_items.some((it) => it.toLowerCase().includes(q)),
    );
  }, [rap?.material_takeoff, materialSearch]);

  const totalCalculatedLabor = useMemo(() => {
    return (rap?.labor_takeoff || []).reduce((sum, l) => sum + l.total_cost, 0);
  }, [rap?.labor_takeoff]);

  const handleExportMaterialTakeoffCsv = () => {
    if (!rap?.material_takeoff?.length) return;
    const headers = [
      "No",
      "Nama Material",
      "Satuan",
      "Kebutuhan Murni AHSP",
      `Waste (${wastePercent}%)`,
      "Total Harus Dibeli",
      "Harga Satuan",
      "Total Anggaran",
      "Rincian Pekerjaan (Vol x Koef)",
    ];
    const rows = rap.material_takeoff.map((mat, idx) => {
      const wasteQty = mat.total_planned_qty - mat.total_base_qty;
      const formulaText = (mat.breakdowns || [])
        .map(
          (b) =>
            `${b.item_name} (${formatRapQuantity(b.work_volume)} ${b.work_unit} x ${formatRapQuantity(b.coefficient)} = ${formatRapQuantity(b.base_quantity)} ${mat.unit})`,
        )
        .join("; ");
      return [
        idx + 1,
        `"${mat.name.replace(/"/g, '""')}"`,
        `"${mat.unit.replace(/"/g, '""')}"`,
        mat.total_base_qty,
        wasteQty,
        mat.total_planned_qty,
        mat.unit_price,
        mat.total_cost,
        `"${formulaText.replace(/"/g, '""')}"`,
      ];
    });
    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const link = document.createElement("a");
    link.setAttribute("href", encodeURI(csvContent));
    link.setAttribute("download", `Daftar_Belanja_Material_${rap.rap_number}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSyncMaterialsToProject = async () => {
    if (isSyncingMaterials) return;
    try {
      setIsSyncingMaterials(true);
      setError(null);
      const res = await syncRapMaterialsToProjectPlan(rapId, wastePercent);
      const unmatchedNote =
        res.unmatchedNames.length > 0
          ? ` (${res.unmatchedNames.length} material belum terdaftar di Master Material: ${res.unmatchedNames.slice(0, 3).join(", ")}${res.unmatchedNames.length > 3 ? ", ..." : ""})`
          : "";
      setSuccessMsg(
        `${res.syncedCount} material berhasil dikirim ke Rekapitulasi Material Proyek${unmatchedNote}.`,
      );
    } catch (err: any) {
      setError(err?.message || "Gagal menyinkronkan kebutuhan material ke proyek.");
    } finally {
      setIsSyncingMaterials(false);
    }
  };

  const expandAllItems = () => {
    const next: Record<string, boolean> = {};
    (rap?.items || []).forEach((item) => {
      if ((item.components || []).length > 0) next[item.id] = true;
    });
    setExpandedItems(next);
  };

  const collapseAllItems = () => {
    setExpandedItems({});
  };

  const handleExportPdf = () => {
    if (!rap || isExportingPdf) return;
    const previousTitle = document.title;
    document.title = `${rap.rap_number}_V${rap.version}`;
    window.addEventListener(
      "afterprint",
      () => {
        document.title = previousTitle;
        setIsExportingPdf(false);
      },
      { once: true },
    );
    setIsExportingPdf(true);
    window.print();
  };

  const printableMetadata = [
    { label: "Nomor RAP", value: rap?.rap_number || "" },
    { label: "Versi", value: rap ? String(rap.version) : "" },
    { label: "Tanggal dibuat", value: rap ? formatDocumentDate(rap.created_at) : "" },
    { label: "Nama Proyek", value: rap?.project?.name || "" },
    { label: "Kode Proyek", value: rap?.project?.code || "" },
    { label: "RAB Rujukan", value: rap?.rab?.rab_number || "-" },
    { label: "Status", value: rap?.status || "DRAFT" },
  ].filter((item) => item.value.length > 0);

  return (
    <div className="space-y-6 pb-20">
      <style jsx global>{`
        @page {
          size: A4 landscape;
          margin: 12mm 12mm 18mm;

          @bottom-center {
            content: "Halaman " counter(page) " dari " counter(pages);
            color: #666666;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 8pt;
          }
        }

        @media print {
          body * {
            visibility: hidden !important;
          }

          #rap-print-document,
          #rap-print-document * {
            visibility: visible !important;
          }

          #rap-print-document {
            display: block !important;
            position: absolute;
            inset: 0;
            width: 100%;
            color: #000000;
            background: #FFFFFF;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 8pt;
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }

          #rap-print-document .rap-print-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
            border-bottom: 1px solid #000000;
            padding: 2px 6px 10px;
          }

          #rap-print-document .rap-print-logo {
            display: block;
            width: 150px;
            height: auto;
            max-height: 76px;
            object-fit: contain;
            object-position: left center;
          }

          #rap-print-document .rap-print-company {
            color: #666666;
            font-size: 9pt;
            font-weight: 700;
            text-align: right;
          }

          #rap-print-document .rap-print-title {
            margin: 18px 0 4px;
            text-align: center;
            font-size: 15pt;
            font-weight: 700;
          }

          #rap-print-document .rap-print-subtitle {
            margin: 0 0 12px;
            text-align: center;
            font-size: 13pt;
            font-weight: 700;
          }

          #rap-print-document .rap-print-meta {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            column-gap: 24px;
            margin: 0 0 14px;
            border-top: 1px solid #D9D9D9;
          }

          #rap-print-document .rap-print-meta-item {
            display: grid;
            grid-template-columns: 115px minmax(0, 1fr);
            gap: 8px;
            padding: 6px 4px;
            border-bottom: 1px solid #D9D9D9;
          }

          #rap-print-document .rap-print-meta-label {
            color: #666666;
            font-weight: 700;
          }

          #rap-print-document .rap-print-section {
            margin-top: 16px;
            break-inside: auto;
            page-break-inside: auto;
          }

          #rap-print-document h2 {
            margin: 0 0 7px;
            padding: 6px 8px;
            background: #F2F2F2;
            font-size: 10pt;
            font-weight: 700;
            break-after: avoid;
            page-break-after: avoid;
          }

          #rap-print-document table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
          }

          #rap-print-document th,
          #rap-print-document td {
            border: 1px solid #D9D9D9;
            padding: 5px 6px;
            vertical-align: top;
          }

          #rap-print-document th {
            background: #000000;
            color: #FFFFFF;
            font-weight: 700;
            text-align: center;
            vertical-align: middle;
          }

          #rap-print-document thead {
            display: table-header-group;
          }

          #rap-print-document tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }

          #rap-print-document .rap-print-number {
            text-align: right;
            white-space: nowrap;
          }

          #rap-print-document .rap-print-center {
            text-align: center;
          }

          #rap-print-document .rap-print-muted {
            color: #666666;
          }

          #rap-print-document .rap-print-total td {
            background: #F2F2F2;
            font-weight: 700;
          }

          #rap-print-document .rap-print-grand-total td {
            border-top: 2px solid #000000;
            background: #000000;
            color: #FFFFFF;
            font-size: 10pt;
            font-weight: 700;
          }

          #rap-print-document .rap-print-signature {
            display: flex;
            justify-content: flex-end;
            margin-top: 26px;
            break-inside: avoid;
            page-break-inside: avoid;
          }

          #rap-print-document .rap-print-signature-box {
            width: 220px;
            text-align: center;
          }

          #rap-print-document .rap-print-signature-space {
            height: 55px;
          }

          #rap-print-document .rap-print-signature-name {
            border-top: 1px solid #000000;
            padding-top: 6px;
            font-weight: 700;
          }
        }
      `}</style>

      <div id="rap-print-document" className="hidden">
        {rap && (
          <>
            <header className="rap-print-header">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/logo-full-transparent.png"
                alt="Logo Time Travel Design"
                loading="eager"
                decoding="sync"
                className="rap-print-logo"
              />
              <div className="rap-print-company">TIME TRAVEL DESIGN</div>
            </header>

            <div className="rap-print-title">RENCANA ANGGARAN PELAKSANAAN (RAP)</div>
            <div className="rap-print-subtitle">{rap.project?.name?.toUpperCase() || rap.title.toUpperCase()}</div>
            <div className="rap-print-meta">
              {printableMetadata.map((item) => (
                <div className="rap-print-meta-item" key={item.label}>
                  <span className="rap-print-meta-label">{item.label}</span>
                  <span>{item.value}</span>
                </div>
              ))}
            </div>

            <table>
              <tbody>
                <tr>
                  <td>Total Anggaran RAP</td>
                  <td className="rap-print-number">{formatCurrency(rap.total_planned_budget)}</td>
                  <td>Estimasi Belanja Material</td>
                  <td className="rap-print-number">{formatCurrency(totalCalculatedMaterials)}</td>
                </tr>
                <tr>
                  <td>Estimasi Anggaran Upah</td>
                  <td className="rap-print-number">{formatCurrency(totalCalculatedLabor)}</td>
                  <td>Target Penghematan</td>
                  <td className="rap-print-number">{formatCurrency(rap.target_savings)}</td>
                </tr>
              </tbody>
            </table>

            <section className="rap-print-section">
              <h2>Rincian Pekerjaan dan Biaya</h2>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: "4%" }}>No</th>
                    <th style={{ width: "25%" }}>Divisi / Uraian Pekerjaan</th>
                    <th style={{ width: "8%" }}>Volume</th>
                    <th style={{ width: "10%" }}>Material / Unit</th>
                    <th style={{ width: "9%" }}>Upah / Unit</th>
                    <th style={{ width: "9%" }}>Alat / Unit</th>
                    <th style={{ width: "11%" }}>Target Satuan</th>
                    <th style={{ width: "12%" }}>Total Budget</th>
                    <th style={{ width: "12%" }}>Jadwal / PIC</th>
                  </tr>
                </thead>
                <tbody>
                  {(rap.items || []).length === 0 ? (
                    <tr><td colSpan={9}>Worksheet RAP belum memiliki item pekerjaan.</td></tr>
                  ) : (
                    (rap.items || []).map((item, index) => (
                      <tr key={item.id}>
                        <td className="rap-print-center">{index + 1}</td>
                        <td>{item.division}{item.sub_division ? ` / ${item.sub_division}` : ""}<br />{item.item_name}</td>
                        <td className="rap-print-number">{formatRapQuantity(item.volume)} {item.unit}</td>
                        <td className="rap-print-number">{formatCurrency(item.target_material_cost)}</td>
                        <td className="rap-print-number">{formatCurrency(item.target_labor_cost)}</td>
                        <td className="rap-print-number">{formatCurrency(item.target_equipment_cost)}</td>
                        <td className="rap-print-number">{formatCurrency(item.target_unit_price)}</td>
                        <td className="rap-print-number">{formatCurrency(item.total_budget)}</td>
                        <td>{item.procurement_schedule || "-"}<br /><span className="rap-print-muted">{item.pic_name || "-"}</span></td>
                      </tr>
                    ))
                  )}
                  <tr className="rap-print-grand-total">
                    <td colSpan={7}>TOTAL ANGGARAN RAP</td>
                    <td className="rap-print-number">{formatCurrency(rap.total_planned_budget)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </section>

            <section className="rap-print-section">
              <h2>Rekap Kebutuhan Belanja Material ({wastePercent}% waste)</h2>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: "5%" }}>No</th>
                    <th style={{ width: "25%" }}>Nama Material</th>
                    <th style={{ width: "9%" }}>Satuan</th>
                    <th style={{ width: "13%" }}>Kebutuhan AHSP</th>
                    <th style={{ width: "12%" }}>Waste</th>
                    <th style={{ width: "13%" }}>Total Dibeli</th>
                    <th style={{ width: "12%" }}>Harga Satuan</th>
                    <th style={{ width: "14%" }}>Total Anggaran</th>
                  </tr>
                </thead>
                <tbody>
                  {(rap.material_takeoff || []).length === 0 ? (
                    <tr><td colSpan={8}>Belum ada rincian material terhubung.</td></tr>
                  ) : (
                    (rap.material_takeoff || []).map((material, index) => (
                      <tr key={`${material.name}-${material.unit}`}>
                        <td className="rap-print-center">{index + 1}</td>
                        <td>{material.name}<br /><span className="rap-print-muted">{material.used_in_items.join(", ")}</span></td>
                        <td className="rap-print-center">{material.unit}</td>
                        <td className="rap-print-number">{formatRapQuantity(material.total_base_qty)} {material.unit}</td>
                        <td className="rap-print-number">{formatRapQuantity(material.total_planned_qty - material.total_base_qty)} {material.unit}</td>
                        <td className="rap-print-number">{formatRapQuantity(material.total_planned_qty)} {material.unit}</td>
                        <td className="rap-print-number">{formatCurrency(material.unit_price)}</td>
                        <td className="rap-print-number">{formatCurrency(material.total_cost)}</td>
                      </tr>
                    ))
                  )}
                  <tr className="rap-print-total">
                    <td colSpan={7}>TOTAL ANGGARAN BELANJA MATERIAL</td>
                    <td className="rap-print-number">{formatCurrency(totalCalculatedMaterials)}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section className="rap-print-section">
              <h2>Rekapitulasi Anggaran Upah Tukang</h2>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: "5%" }}>No</th>
                    <th style={{ width: "27%" }}>Jenis Pekerjaan Upah</th>
                    <th style={{ width: "10%" }}>Satuan</th>
                    <th style={{ width: "16%" }}>Total Volume</th>
                    <th style={{ width: "18%" }}>Tarif Satuan</th>
                    <th style={{ width: "24%" }}>Total Anggaran</th>
                  </tr>
                </thead>
                <tbody>
                  {(rap.labor_takeoff || []).length === 0 ? (
                    <tr><td colSpan={6}>Belum ada rincian upah terhubung.</td></tr>
                  ) : (
                    (rap.labor_takeoff || []).map((labor, index) => (
                      <tr key={`${labor.name}-${labor.unit}`}>
                        <td className="rap-print-center">{index + 1}</td>
                        <td>{labor.name}<br /><span className="rap-print-muted">{labor.used_in_items.join(", ")}</span></td>
                        <td className="rap-print-center">{labor.unit}</td>
                        <td className="rap-print-number">{formatRapQuantity(labor.total_volume)} {labor.unit}</td>
                        <td className="rap-print-number">{formatCurrency(labor.unit_rate)}</td>
                        <td className="rap-print-number">{formatCurrency(labor.total_cost)}</td>
                      </tr>
                    ))
                  )}
                  <tr className="rap-print-total">
                    <td colSpan={5}>TOTAL ANGGARAN UPAH TUKANG</td>
                    <td className="rap-print-number">{formatCurrency(totalCalculatedLabor)}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            {rap.notes && <p><strong>Catatan:</strong> {rap.notes}</p>}

            <div className="rap-print-signature">
              <div className="rap-print-signature-box">
                <div>Disusun oleh,</div>
                <div className="rap-print-signature-space" />
                <div className="rap-print-signature-name">Time Travel Design</div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Header & Breadcrumb */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Link href="/cost-control/rap" className="hover:text-zinc-900 transition flex items-center gap-1">
              <ArrowLeft className="h-3 w-3" />
              Daftar RAP
            </Link>
            <span>/</span>
            <span className="font-mono text-zinc-900 font-semibold">{rap?.rap_number || "..."}</span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl">
              {rap?.title || "Worksheet RAP Proyek"}
            </h1>
            <Badge
              variant={
                rap?.status === "APPROVED"
                  ? "emerald"
                  : rap?.status === "ACTIVE"
                  ? "info"
                  : "zinc"
              }
            >
              {rap?.status || "DRAFT"}
            </Badge>
          </div>

          <p className="mt-1 text-xs text-zinc-500">
            Proyek: <span className="font-semibold text-zinc-800">{rap?.project?.name}</span> ({rap?.project?.code})
            {rap?.rab && (
              <>
                {" "}• Diterbitkan dari RAB:{" "}
                <span className="font-semibold text-zinc-800">{rap.rab.rab_number}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!rap || isLoading || isExportingPdf}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 shadow-sm hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5 text-zinc-500" />
            {isExportingPdf ? "Menyiapkan PDF..." : "Export PDF"}
          </button>
          <button
            onClick={fetchData}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 shadow-sm hover:bg-zinc-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-zinc-500 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-800 shadow-sm">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-rose-500 hover:text-rose-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800 shadow-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className="ml-auto text-emerald-500 hover:text-emerald-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dustin Concept Highlight Banner */}
      <div className="rounded-2xl border border-emerald-100 bg-gradient-to-r from-emerald-50/70 via-white to-teal-50/60 p-4 shadow-sm text-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-emerald-700 p-2 text-white shadow">
              <ClipboardCheck className="h-4 w-4" />
            </div>
            <div>
              <span className="font-bold text-zinc-900">RAP Proyek (Rencana Anggaran Pelaksanaan)</span>
              <p className="mt-0.5 text-zinc-600">
                Seluruh material dari komponen <b>AHSP × Volume RAB</b> ditarik otomatis ke tab <b>Kebutuhan Belanja Material</b>.
                Contoh: 10 m² dinding bata ringan × koefisien 0,1 m³/m² = <b>1 m³ hebel</b> dan 10 × 0,1 sak/m² = <b>1 sak mortar</b> (opsional tambah cadangan waste).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/cost-control/ahsp"
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              <Layers className="h-3 w-3 text-blue-600" />
              Lihat Master AHSP
            </Link>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <StatCard
          title="Total Anggaran RAP"
          value={formatCurrency(rap?.total_planned_budget || 0)}
          subtitle="Plafon maksimal belanja proyek"
          icon={DollarSign}
        />
        <StatCard
          title={`Estimasi Belanja Material${wastePercent > 0 ? ` (+${wastePercent}% Waste)` : " (Murni AHSP)"}`}
          value={formatCurrency(totalCalculatedMaterials || rap?.total_material_budget || 0)}
          subtitle={`${rap?.material_takeoff?.length || 0} jenis material toko`}
          icon={Boxes}
        />
        <StatCard
          title="Estimasi Upah Tukang"
          value={formatCurrency(totalCalculatedLabor || rap?.total_labor_budget || 0)}
          subtitle={`${rap?.labor_takeoff?.length || 0} keahlian mandor/tukang`}
          icon={HardHat}
        />
        <StatCard
          title="Target Efisiensi Budget"
          value={formatCurrency(rap?.target_savings || 0)}
          subtitle="Potensi margin penghematan internal"
          icon={TrendingDown}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 pb-3">
        <button
          onClick={() => setActiveTab("MATERIAL_TAKEOFF")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
            activeTab === "MATERIAL_TAKEOFF"
              ? "bg-zinc-950 text-white shadow-sm"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          <Boxes className="h-3.5 w-3.5" />
          Kebutuhan Belanja Material (AHSP) ({rap?.material_takeoff?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab("ITEMS")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
            activeTab === "ITEMS"
              ? "bg-zinc-950 text-white shadow-sm"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          Rincian Pekerjaan & Biaya ({rap?.items?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab("LABOR_TAKEOFF")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
            activeTab === "LABOR_TAKEOFF"
              ? "bg-zinc-950 text-white shadow-sm"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          <HardHat className="h-3.5 w-3.5" />
          Rekapitulasi Upah Tukang ({rap?.labor_takeoff?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab("COMPARISON")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition flex items-center gap-1.5 ${
            activeTab === "COMPARISON"
              ? "bg-zinc-950 text-white shadow-sm"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Budget vs Realisasi Lapangan
        </button>
      </div>

      {/* TAB 1: RAP WORKSHEET ITEMS TABLE (With expandable components) */}
      {activeTab === "ITEMS" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200/80 bg-white px-4 py-3 shadow-sm">
            <p className="text-xs text-zinc-600">
              Setiap item pekerjaan menarik rincian komponen material dan upah dari AHSP dikalikan volume RAB.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={expandAllItems}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Buka Semua Rincian AHSP
              </button>
              <button
                type="button"
                onClick={collapseAllItems}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Tutup Semua
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-600">
                <thead className="border-b border-zinc-200 bg-zinc-50/75 text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3.5">Divisi & Uraian Pekerjaan</th>
                    <th className="px-4 py-3.5 text-right">Volume Proyek</th>
                    <th className="px-4 py-3.5 text-right">Target Material</th>
                    <th className="px-4 py-3.5 text-right">Target Upah</th>
                    <th className="px-4 py-3.5 text-right font-bold text-zinc-950">Target Satuan</th>
                    <th className="px-4 py-3.5 text-right font-bold text-zinc-950">Total Budget</th>
                    <th className="px-4 py-3.5">Jadwal Pengadaan</th>
                    <th className="px-4 py-3.5">PIC</th>
                    <th className="px-4 py-3.5 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {(rap?.items || []).length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-zinc-400">
                        Worksheet RAP belum memiliki item pekerjaan.
                      </td>
                    </tr>
                  ) : (
                    (rap?.items || []).map((item) => {
                      const isExpanded = !!expandedItems[item.id];
                      const comps = item.components || [];
                      const materialComps = comps.filter((c) => c.component_type === "MATERIAL");

                      return (
                        <Fragment key={item.id}>
                          <tr className="hover:bg-zinc-50/60 transition">
                            <td className="px-4 py-3 font-semibold text-zinc-950">
                              <div className="flex items-start gap-2">
                                {comps.length > 0 && (
                                  <button
                                    onClick={() => toggleExpand(item.id)}
                                    className="mt-0.5 text-zinc-400 hover:text-zinc-700"
                                    aria-label={`Tampilkan rincian AHSP ${item.item_name}`}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                                <div>
                                  <div>{item.item_name}</div>
                                  <div className="text-[10px] text-zinc-400 font-normal">
                                    {item.division} {item.sub_division ? `• ${item.sub_division}` : ""}
                                    {comps.length > 0 && ` (${comps.length} komponen)`}
                                  </div>
                                  {materialComps.length > 0 && (
                                    <div className="mt-1.5 flex flex-wrap gap-1">
                                      {materialComps.map((mc) => (
                                        <span
                                          key={mc.id}
                                          className="inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 border border-emerald-200/70"
                                        >
                                          {mc.name}: {formatRapQuantity(mc.planned_quantity)} {mc.unit}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-zinc-900">
                              {formatRapQuantity(item.volume)} {item.unit}
                            </td>
                            <td className="px-4 py-3 text-right text-zinc-700">
                              {formatCurrency(item.target_material_cost)}
                            </td>
                            <td className="px-4 py-3 text-right text-zinc-700">
                              {formatCurrency(item.target_labor_cost)}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-zinc-950">
                              {formatCurrency(item.target_unit_price)}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-emerald-800">
                              {formatCurrency(item.total_budget)}
                            </td>
                            <td className="px-4 py-3 text-zinc-600">
                              <div className="flex items-center gap-1 text-[11px]">
                                <Calendar className="h-3 w-3 text-zinc-400" />
                                <span>{item.procurement_schedule || "Minggu 1-2"}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-zinc-800 font-medium">
                              <div className="flex items-center gap-1 text-[11px]">
                                <User className="h-3 w-3 text-zinc-400" />
                                <span>{item.pic_name || "Site Staff"}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                onClick={() => handleOpenEdit(item)}
                                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition"
                                title="Ubah Target & Jadwal"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>

                          {/* Expandable row showing material & labor breakdowns with waste */}
                          {isExpanded && comps.length > 0 && (
                            <tr key={`${item.id}-comps`} className="bg-zinc-50/70">
                              <td colSpan={9} className="px-8 py-3">
                                <div className="rounded-xl border border-zinc-200 bg-white p-3 space-y-2">
                                  <div className="text-[11px] font-bold text-zinc-800">
                                    Rincian Kebutuhan Lapangan untuk {formatRapQuantity(item.volume)} {item.unit} {item.item_name}:
                                  </div>
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-zinc-50 text-[10px] font-semibold text-zinc-500 uppercase border-b border-zinc-100">
                                      <tr>
                                        <th className="py-1.5 px-2">Kebutuhan Bahan / Upah</th>
                                        <th className="py-1.5 px-2">Tipe</th>
                                        <th className="py-1.5 px-2 text-right">Koefisien AHSP</th>
                                        <th className="py-1.5 px-2 text-right">Kebutuhan AHSP (Vol × Koef)</th>
                                        <th className="py-1.5 px-2 text-right">Waste ({wastePercent}%)</th>
                                        <th className="py-1.5 px-2 text-right font-bold text-zinc-900">Total Kebutuhan</th>
                                        <th className="py-1.5 px-2 text-right">Harga Toko / Satuan</th>
                                        <th className="py-1.5 px-2 text-right font-bold">Total Biaya</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-100">
                                      {comps.map((c, ci) => {
                                        const wasteQty = c.planned_quantity - c.base_quantity;
                                        return (
                                          <tr key={ci} className="hover:bg-zinc-50">
                                            <td className="py-1.5 px-2 font-medium text-zinc-900">{c.name}</td>
                                            <td className="py-1.5 px-2">
                                              <span
                                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                                  c.component_type === "MATERIAL"
                                                    ? "bg-blue-50 text-blue-800"
                                                    : "bg-amber-50 text-amber-800"
                                                }`}
                                              >
                                                {c.component_type}
                                              </span>
                                            </td>
                                            <td className="py-1.5 px-2 text-right font-mono">{formatRapQuantity(c.coefficient)}</td>
                                            <td className="py-1.5 px-2 text-right font-mono">
                                              {formatRapQuantity(c.base_quantity)} {c.unit}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-amber-700 font-mono">
                                              {c.waste_percent > 0 ? `+${formatRapQuantity(wasteQty)} ${c.unit}` : "-"}
                                            </td>
                                            <td className="py-1.5 px-2 text-right font-bold text-zinc-950 font-mono">
                                              {formatRapQuantity(c.planned_quantity)} {c.unit}
                                            </td>
                                            <td className="py-1.5 px-2 text-right text-zinc-600">
                                              {formatCurrency(c.unit_price)}
                                            </td>
                                            <td className="py-1.5 px-2 text-right font-bold text-emerald-800">
                                              {formatCurrency(c.planned_total_cost)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: REKAP KEBUTUHAN MATERIAL PROYEK (DARI AHSP x VOLUME RAB) */}
      {activeTab === "MATERIAL_TAKEOFF" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-950">
                  Daftar Kebutuhan Belanja Material Proyek (Ditarik dari AHSP × Volume RAB)
                </h3>
                <p className="text-xs text-zinc-500">
                  Agregasi seluruh material toko dari semua item pekerjaan pada RAP ini. Setiap item dihitung langsung dari Volume RAB × Koefisien AHSP.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportMaterialTakeoffCsv}
                  disabled={!rap?.material_takeoff?.length}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Daftar Belanja (CSV)
                </button>
                <button
                  type="button"
                  onClick={handleSyncMaterialsToProject}
                  disabled={!rap?.material_takeoff?.length || isSyncingMaterials}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
                >
                  {isSyncingMaterials ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Kirim ke Rekap Material Proyek
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={materialSearch}
                  onChange={(e) => setMaterialSearch(e.target.value)}
                  placeholder="Cari material (misal: bata ringan, mortar, gypsum)..."
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white pl-8 pr-3 text-xs text-zinc-900 outline-none focus:border-zinc-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-zinc-700">Cadangan Waste:</span>
                {[0, 5, 10].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setWastePercent(pct)}
                    className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                      wastePercent === pct
                        ? "bg-zinc-950 text-white"
                        : "border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    {pct === 0 ? "0% (Murni AHSP)" : `+${pct}%`}
                  </button>
                ))}
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    aria-label="Persentase cadangan waste"
                    value={wastePercent}
                    onChange={(e) => setWastePercent(Math.max(0, Number(e.target.value) || 0))}
                    className="h-8 w-16 rounded-lg border border-zinc-200 bg-white px-2 text-right font-mono text-xs text-zinc-900 outline-none focus:border-zinc-400"
                  />
                  <span className="text-zinc-500">%</span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 text-[11px] font-bold text-zinc-600 uppercase border-b border-zinc-200">
                  <tr>
                    <th className="py-3 px-3">No</th>
                    <th className="py-3 px-3">Nama Material Bangunan</th>
                    <th className="py-3 px-3">Satuan Beli</th>
                    <th className="py-3 px-3 text-right">Kebutuhan Murni AHSP</th>
                    {wastePercent > 0 && (
                      <th className="py-3 px-3 text-right text-amber-700">Waste (+{wastePercent}%)</th>
                    )}
                    <th className="py-3 px-3 text-right font-bold text-zinc-950 bg-emerald-50/50">
                      Total Harus Dibeli
                    </th>
                    <th className="py-3 px-3 text-right">Harga Toko / Satuan</th>
                    <th className="py-3 px-3 text-right font-bold text-zinc-900">Total Anggaran</th>
                    <th className="py-3 px-3">Rincian Perhitungan (Vol RAB × Koef AHSP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={wastePercent > 0 ? 9 : 8} className="py-10 text-center text-zinc-400">
                        {(rap?.material_takeoff || []).length === 0
                          ? "Belum ada rincian material terhubung. Pastikan item pekerjaan di RAB diambil dari Master AHSP."
                          : "Tidak ada material yang cocok dengan kata kunci pencarian."}
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map((mat, idx) => {
                      const wasteQty = mat.total_planned_qty - mat.total_base_qty;
                      const isFractional = Math.abs(mat.total_planned_qty - Math.round(mat.total_planned_qty)) > 0.0001;
                      return (
                        <tr key={`${mat.name}-${mat.unit}`} className="hover:bg-zinc-50/60 align-top">
                          <td className="py-2.5 px-3 text-zinc-400 font-mono">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-semibold text-zinc-950">{mat.name}</td>
                          <td className="py-2.5 px-3 text-zinc-600">{mat.unit}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-zinc-700">
                            {formatRapQuantity(mat.total_base_qty)} {mat.unit}
                          </td>
                          {wastePercent > 0 && (
                            <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                              +{formatRapQuantity(wasteQty)} {mat.unit}
                            </td>
                          )}
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-900 bg-emerald-50/50 font-mono">
                            <span>{formatRapQuantity(mat.total_planned_qty)} {mat.unit}</span>
                            {isFractional && (
                              <span className="text-[10px] text-zinc-500 font-normal block">
                                (bulat atas: {Math.ceil(mat.total_planned_qty)} {mat.unit})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-zinc-600 font-mono">
                            {formatCurrency(mat.unit_price)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-zinc-950 font-mono">
                            {formatCurrency(mat.total_cost)}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-zinc-600 space-y-1">
                            {(mat.breakdowns || []).length > 0 ? (
                              mat.breakdowns.map((b, bIdx) => (
                                <div key={bIdx} className="leading-snug">
                                  <span className="font-medium text-zinc-800">{b.item_name}</span>:{" "}
                                  <span className="font-mono text-zinc-600">
                                    {formatRapQuantity(b.work_volume)} {b.work_unit} × {formatRapQuantity(b.coefficient)} ={" "}
                                    <strong>{formatRapQuantity(b.base_quantity)} {mat.unit}</strong>
                                  </span>
                                </div>
                              ))
                            ) : (
                              <span>{mat.used_in_items.join(", ")}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-zinc-50 border-t border-zinc-200 font-bold text-zinc-900">
                  <tr>
                    <td colSpan={wastePercent > 0 ? 7 : 6} className="py-3 px-3 text-right">
                      TOTAL ANGGARAN BELANJA MATERIAL PROYEK
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-800">
                      {formatCurrency(totalCalculatedMaterials)}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REKAPITULASI UPAH TUKANG PROYEK */}
      {activeTab === "LABOR_TAKEOFF" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-950">
                  Rekapitulasi Kebutuhan Upah Tukang & Mandor Proyek
                </h3>
                <p className="text-xs text-zinc-500">
                  Total anggaran upah borongan dan keteng untuk seluruh item pekerjaan di proyek ini.
                </p>
              </div>

              <div className="text-right">
                <span className="text-[11px] text-zinc-400">Total Anggaran Upah:</span>
                <div className="text-base font-bold text-amber-700">
                  {formatCurrency(totalCalculatedLabor)}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 text-[11px] font-bold text-zinc-600 uppercase border-b border-zinc-200">
                  <tr>
                    <th className="py-3 px-3">No</th>
                    <th className="py-3 px-3">Jenis Pekerjaan Upah Tukang</th>
                    <th className="py-3 px-3">Satuan</th>
                    <th className="py-3 px-3 text-right font-bold text-zinc-950">Total Volume Proyek</th>
                    <th className="py-3 px-3 text-right">Tarif Satuan Upah</th>
                    <th className="py-3 px-3 text-right font-bold text-zinc-900">Total Anggaran Upah</th>
                    <th className="py-3 px-3">Item Pekerjaan Terkait</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {(rap?.labor_takeoff || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-zinc-400">
                        Belum ada rincian upah terhubung.
                      </td>
                    </tr>
                  ) : (
                    rap!.labor_takeoff!.map((lab, idx) => (
                      <tr key={idx} className="hover:bg-zinc-50/60">
                        <td className="py-2.5 px-3 text-zinc-400 font-mono">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-semibold text-zinc-950">{lab.name}</td>
                        <td className="py-2.5 px-3 text-zinc-600">{lab.unit}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-zinc-950 font-mono">
                          {lab.total_volume.toFixed(2)} {lab.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right text-zinc-600 font-mono">
                          {formatCurrency(lab.unit_rate)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-800 font-mono">
                          {formatCurrency(lab.total_cost)}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-zinc-500 max-w-xs truncate" title={lab.used_in_items.join(", ")}>
                          {lab.used_in_items.join(", ")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-zinc-50 border-t border-zinc-200 font-bold text-zinc-900">
                  <tr>
                    <td colSpan={5} className="py-3 px-3 text-right">
                      TOTAL ANGGARAN UPAH TUKANG PROYEK
                    </td>
                    <td className="py-3 px-3 text-right text-amber-800">
                      {formatCurrency(totalCalculatedLabor)}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BUDGET VS ACTUAL COMPARISON ENGINE */}
      {activeTab === "COMPARISON" && comparison && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-zinc-950">Rekapitulasi Budget vs Realisasi Transaksi Nyata</h2>
            <p className="text-xs text-zinc-500">
              Analisis terpadu antara nilai kontrak klien, target RAP, dan realisasi biaya pengeluaran kas
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-zinc-100 text-xs">
              <div className="rounded-xl bg-zinc-50 p-4">
                <span className="text-zinc-500">Target RAP Internal:</span>
                <div className="mt-1 text-lg font-bold text-zinc-950">
                  {comparison.rapTotal === null ? "Belum tersedia" : formatCurrency(comparison.rapTotal)}
                </div>
                <span className="text-[11px] text-zinc-400">RAP disetujui / aktif</span>
              </div>
              <div className="rounded-xl bg-zinc-50 p-4">
                <span className="text-zinc-500">Total Biaya Aktual Riil:</span>
                <div className="mt-1 text-lg font-bold text-blue-900">{formatCurrency(comparison.totalActualCost)}</div>
                <span className="text-[11px] text-zinc-400">Material + Upah + Lapangan</span>
              </div>
              <div className="rounded-xl bg-zinc-50 p-4">
                <span className="text-zinc-500">Sisa Cadangan Anggaran:</span>
                <div
                  className={`mt-1 text-lg font-bold ${
                    comparison.costVarianceVsRap === null
                      ? "text-zinc-500"
                      : comparison.costVarianceVsRap >= 0
                      ? "text-emerald-700"
                      : "text-red-700"
                  }`}
                >
                  {comparison.costVarianceVsRap === null
                    ? "Belum tersedia"
                    : formatCurrency(comparison.costVarianceVsRap)}
                </div>
                <span className="text-[11px] text-zinc-400">
                  {comparison.costVarianceVsRap === null
                    ? "Belum ada RAP disetujui / aktif"
                    : comparison.costVarianceVsRap >= 0
                    ? "Surplus (Di bawah budget)"
                    : "Over budget"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Item Modal */}
      {showEditItemModal && editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4">
              <div>
                <h3 className="text-sm font-bold text-zinc-950">Ubah Target Biaya & Eksekusi</h3>
                <p className="text-xs text-zinc-500">{editingItem.item_name}</p>
              </div>
              <button
                onClick={() => setShowEditItemModal(false)}
                disabled={isSavingItem}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-zinc-700">Target Material (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.target_material_cost}
                    onChange={(e) => setEditForm({ ...editForm, target_material_cost: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 outline-none focus:border-zinc-400 font-mono text-right"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700">Target Upah (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.target_labor_cost}
                    onChange={(e) => setEditForm({ ...editForm, target_labor_cost: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 outline-none focus:border-zinc-400 font-mono text-right"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-zinc-700">Jadwal Pengadaan</label>
                  <input
                    type="text"
                    value={editForm.procurement_schedule}
                    onChange={(e) => setEditForm({ ...editForm, procurement_schedule: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 outline-none focus:border-zinc-400"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zinc-700">Penanggung Jawab (PIC)</label>
                  <input
                    type="text"
                    value={editForm.pic_name}
                    onChange={(e) => setEditForm({ ...editForm, pic_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 outline-none focus:border-zinc-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setShowEditItemModal(false)}
                  disabled={isSavingItem}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingItem}
                  aria-busy={isSavingItem}
                  className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSavingItem && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isSavingItem ? "Menyimpan Perubahan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
