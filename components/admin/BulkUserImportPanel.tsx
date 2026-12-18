"use client";

import {
  useState,
  useRef,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Trash2,
  Eye,
  EyeOff,
  Building2,
} from "lucide-react";
import {
  MAX_BULK_IMPORT_ROWS,
  MIN_IMPORT_PASSWORD_LENGTH,
  normalizeSpreadsheetRow,
  validateBulkImportRows,
  type BulkImportPreviewRow,
  type BulkImportResponse,
} from "../../lib/bulk-user-import";
import { getRoleLabel } from "../../lib/types";

interface BulkUserImportPanelProps {
  activeCompany: string;
  companyLabel: string;
  fetchApi: (path: string, method?: string, body?: unknown) => Promise<any>;
  onImported: () => Promise<void> | void;
  onClose?: () => void;
}

const ACCEPTED_EXTENSIONS = [".xlsx", ".xls", ".csv"];

export default function BulkUserImportPanel({
  activeCompany,
  companyLabel,
  fetchApi,
  onImported,
  onClose,
}: BulkUserImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState("");
  const [previewRows, setPreviewRows] = useState<BulkImportPreviewRow[]>([]);
  const [showPasswords, setShowPasswords] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [result, setResult] = useState<BulkImportResponse | null>(null);

  const validRows = previewRows.filter((r) => r.isValid);
  const invalidRows = previewRows.filter((r) => !r.isValid);

  async function handleDownloadTemplate() {
    try {
      const XLSX = await import("xlsx");
      const sampleData = [
        {
          userId: "emp001",
          password: "Password@1234",
          name: "สมชาย ใจดี",
          email: "",
          role: "EMPLOYEE",
        },
        {
          userId: "somying.k",
          password: "Password@5678",
          name: "สมหญิง รักเรียน",
          email: "somying@age.co.th",
          role: "MANAGER",
        },
      ];
      const worksheet = XLSX.utils.json_to_sheet(sampleData, {
        header: ["userId", "password", "name", "email", "role"],
      });
      worksheet["!cols"] = [
        { wch: 18 },
        { wch: 18 },
        { wch: 24 },
        { wch: 26 },
        { wch: 14 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Users");
      XLSX.writeFile(workbook, "template-import-users.xlsx");
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `ไม่สามารถสร้างไฟล์ตัวอย่างได้: ${err.message}`
          : "ไม่สามารถสร้างไฟล์ตัวอย่างได้",
      );
    }
  }

  async function processFile(file: File) {
    setParseError("");
    setImportError("");
    setResult(null);

    const lowerName = file.name.toLowerCase();
    const isValidExt = ACCEPTED_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext),
    );
    if (!isValidExt) {
      setParseError("รองรับเฉพาะไฟล์นามสกุล .xlsx, .xls หรือ .csv เท่านั้น");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setParseError("ขนาดไฟล์ต้องไม่เกิน 10 MB");
      return;
    }

    setParsing(true);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setParseError("ไม่พบชีตข้อมูลในไฟล์ที่อัปโหลด");
        setPreviewRows([]);
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        sheet,
        { defval: "", raw: false },
      );

      // กรองแถวว่างล้วนๆ ออก แต่คงหมายเลขแถว Excel จริงไว้
      const nonEmptyRows = rawObjects
        .map((obj, idx) => ({ obj, rowNumber: idx + 2 }))
        .filter(({ obj }) =>
          Object.values(obj).some((val) => String(val ?? "").trim() !== ""),
        );

      if (nonEmptyRows.length === 0) {
        setParseError(
          "ไม่พบข้อมูลผู้ใช้งานในไฟล์ กรุณาตรวจสอบหัวคอลัมน์ (userId, password, name, email, role)",
        );
        setPreviewRows([]);
        return;
      }

      if (nonEmptyRows.length > MAX_BULK_IMPORT_ROWS) {
        setParseError(
          `ไฟล์มี ${nonEmptyRows.length} แถว เกินขีดจำกัดสูงสุด ${MAX_BULK_IMPORT_ROWS} รายการต่อครั้ง กรุณาแบ่งไฟล์ก่อนนำเข้า`,
        );
        setPreviewRows([]);
        return;
      }

      const normalized = nonEmptyRows.map(({ obj, rowNumber }) =>
        normalizeSpreadsheetRow(obj, rowNumber),
      );
      const validated = validateBulkImportRows(normalized);

      setFileName(file.name);
      setPreviewRows(validated);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `อ่านไฟล์ไม่สำเร็จ: ${err.message}`
          : "ไม่สามารถอ่านไฟล์ Excel/CSV ได้ กรุณาตรวจสอบรูปแบบไฟล์",
      );
      setPreviewRows([]);
    } finally {
      setParsing(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = "";
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleClearFile() {
    setFileName("");
    setPreviewRows([]);
    setParseError("");
    setImportError("");
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleConfirmImport() {
    if (importing || validRows.length === 0) return;
    setImporting(true);
    setImportError("");
    setResult(null);

    try {
      const payloadUsers = previewRows.map((row) => ({
        rowNumber: row.rowNumber,
        userId: row.rawUserId,
        password: row.password,
        name: row.name,
        email: row.email,
        role: row.rawRole,
      }));

      const data = (await fetchApi("admin/users/import", "POST", {
        users: payloadUsers,
        company: activeCompany,
        companyIds: activeCompany ? [activeCompany] : [],
      })) as BulkImportResponse;

      setResult(data);
      if (data.successCount > 0) {
        await onImported();
      }
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการนำเข้าผู้ใช้งาน",
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* แถบคำแนะนำ + ปุ่มดาวน์โหลดเทมเพลต */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-emerald-200/80 rounded-xl p-3.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-800">
              นำเข้าบัญชีผู้ใช้งานจากไฟล์ Excel / CSV
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
              <Building2 size={11} />
              สังกัดบริษัท: {companyLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            คอลัมน์บังคับ: <code className="font-semibold text-slate-700">userId</code> (ห้ามเว้นวรรค),{" "}
            <code className="font-semibold text-slate-700">password</code> (อย่างน้อย {MIN_IMPORT_PASSWORD_LENGTH} ตัวอักษร) ·
            คอลัมน์ไม่บังคับ: <code className="text-slate-700">name</code>,{" "}
            <code className="text-slate-700">email</code>,{" "}
            <code className="text-slate-700">role</code> (EMPLOYEE / MANAGER / ADMIN)
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors cursor-pointer shrink-0"
        >
          <Download size={14} />
          <span>ดาวน์โหลดไฟล์ตัวอย่าง (.xlsx)</span>
        </button>
      </div>

      {/* กล่อง Drag & Drop อัปโหลดไฟล์ */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !importing && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !importing) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`rounded-xl border-2 border-dashed p-5 text-center transition-all cursor-pointer ${
          isDragging
            ? "border-emerald-500 bg-emerald-50/80"
            : "border-slate-300 bg-white hover:border-emerald-400 hover:bg-emerald-50/30"
        } ${importing ? "opacity-60 pointer-events-none" : ""}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200/80">
            {parsing ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <Upload size={20} />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800">
              {fileName
                ? `ไฟล์ที่เลือก: ${fileName}`
                : "ลากไฟล์มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์"}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              รองรับไฟล์ .xlsx, .xls, .csv (สูงสุด {MAX_BULK_IMPORT_ROWS} รายการต่อครั้ง)
            </p>
          </div>
        </div>
      </div>

      {/* ข้อความแจ้งเตือนข้อผิดพลาดการอ่านไฟล์ / API */}
      {(parseError || importError) && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm flex items-start gap-2"
        >
          <XCircle size={16} className="shrink-0 mt-0.5" />
          <span>{parseError || importError}</span>
        </div>
      )}

      {/* ตารางพรีวิวข้อมูลก่อนกดสร้างจริง */}
      {previewRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                <FileSpreadsheet size={14} className="text-emerald-700" />
                พรีวิวข้อมูล ({previewRows.length} แถว)
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 size={12} />
                พร้อมนำเข้า {validRows.length} คน
              </span>
              {invalidRows.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-rose-50 text-rose-700 ring-1 ring-rose-200">
                  <AlertTriangle size={12} />
                  พบปัญหา {invalidRows.length} แถว (จะถูกข้าม)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-medium cursor-pointer"
              >
                {showPasswords ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showPasswords ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}</span>
              </button>
              <button
                type="button"
                onClick={handleClearFile}
                disabled={importing}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={13} />
                <span>ล้างไฟล์</span>
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50/90 sticky top-0 z-10 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 font-semibold w-14">แถว</th>
                  <th className="py-2 px-3 font-semibold">User ID</th>
                  <th className="py-2 px-3 font-semibold">รหัสผ่าน</th>
                  <th className="py-2 px-3 font-semibold">ชื่อ-นามสกุล</th>
                  <th className="py-2 px-3 font-semibold">อีเมล</th>
                  <th className="py-2 px-3 font-semibold">สิทธิ์</th>
                  <th className="py-2 px-3 font-semibold">สถานะตรวจสอบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.map((row) => (
                  <tr
                    key={`${row.rowNumber}-${row.rawUserId}`}
                    className={
                      row.isValid
                        ? "bg-white hover:bg-slate-50/60"
                        : "bg-rose-50/70"
                    }
                  >
                    <td className="py-2 px-3 text-slate-500 font-mono">
                      #{row.rowNumber}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900">
                      {row.rawUserId || (
                        <span className="text-rose-600 italic">(ว่าง)</span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">
                      {row.password ? (
                        showPasswords ? (
                          row.password
                        ) : (
                          <span>
                            {"•".repeat(Math.min(row.password.length, 10))}
                            <span className="text-slate-400 ml-1">
                              ({row.password.length})
                            </span>
                          </span>
                        )
                      ) : (
                        <span className="text-rose-600 italic font-sans">
                          (ว่าง)
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-800">
                      {row.name || "-"}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      {row.email || (
                        <span className="text-slate-400">- (ไม่ระบุ)</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-700">
                      {getRoleLabel(row.role)}
                    </td>
                    <td className="py-2 px-3">
                      {row.isValid ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                          <CheckCircle2 size={11} />
                          พร้อมนำเข้า
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-700">
                          <AlertTriangle size={11} className="shrink-0" />
                          <span>{row.errors.join(" · ")}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ปุ่มยืนยันการนำเข้า */}
          <div className="px-4 py-3 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {invalidRows.length > 0
                ? `ระบบจะสร้างเฉพาะ ${validRows.length} แถวที่ถูกต้อง และข้ามแถวที่มีปัญหาอัตโนมัติ`
                : `พร้อมสร้างบัญชีทั้งหมด ${validRows.length} คน ภายใต้สังกัด ${companyLabel}`}
            </span>
            <div className="flex items-center gap-2">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={importing}
                  className="text-button"
                >
                  ยกเลิก
                </button>
              )}
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || validRows.length === 0}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {importing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>กำลังสร้างผู้ใช้งาน...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    <span>
                      ยืนยันและสร้างผู้ใช้งานทั้งหมด ({validRows.length} คน)
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* กล่องสรุปผลหลังนำเข้าเสร็จ */}
      {result && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-700 shrink-0" />
              <span className="text-sm font-bold text-slate-900">
                สรุปผลการนำเข้าผู้ใช้งาน
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold bg-emerald-100 text-emerald-800">
                สร้างสำเร็จ {result.successCount} คน
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold ${
                  result.failedCount > 0
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                ข้าม / ล้มเหลว {result.failedCount} แถว
              </span>
            </div>
          </div>

          {result.failedRows.length > 0 ? (
            <div className="p-3.5 space-y-2">
              <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                <AlertTriangle size={14} />
                รายการแถวที่ถูกข้าม / สร้างไม่สำเร็จ ({result.failedRows.length} แถว)
              </p>
              <div className="max-h-56 overflow-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                    <tr>
                      <th className="py-2 px-3 font-semibold w-14">แถว</th>
                      <th className="py-2 px-3 font-semibold">User ID</th>
                      <th className="py-2 px-3 font-semibold">ชื่อ-นามสกุล</th>
                      <th className="py-2 px-3 font-semibold">อีเมล</th>
                      <th className="py-2 px-3 font-semibold">สาเหตุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.failedRows.map((item, idx) => (
                      <tr key={`${item.rowNumber}-${item.userId}-${idx}`}>
                        <td className="py-2 px-3 font-mono text-slate-500">
                          #{item.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-semibold text-slate-800">
                          {item.userId}
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {item.name}
                        </td>
                        <td className="py-2 px-3 text-slate-500">
                          {item.email || "-"}
                        </td>
                        <td className="py-2 px-3 text-rose-700 font-medium">
                          {item.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-3.5 text-xs text-emerald-800">
              นำเข้าผู้ใช้งานทั้งหมด {result.successCount} คน เรียบร้อยแล้ว และอัปเดตรายชื่อในตารางด้านล่างทันที
            </div>
          )}
        </div>
      )}
    </div>
  );
}
