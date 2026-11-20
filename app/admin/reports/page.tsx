"use client";

import { useState, useEffect, useCallback, useRef, Fragment } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  Settings,
  Award,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
  Search,
  X,
  FileSpreadsheet,
  RefreshCw,
  Filter,
  BarChart3,
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronRight,
  ListChecks,
  UserCheck,
  ShieldCheck,
} from "lucide-react";
import {
  type PublicUser,
  type View,
  type LearnerReportRow,
  type LearnerEmployeeReport,
  type LearnerReportSummary,
  type LearnerReportCourseOption,
  type LearnerReportStatusFilter,
  canViewLearnerReports,
  isAdminRole,
  normalizeCompanyCode,
} from "../../../lib/types";
import { CompanyProvider, useCompany } from "../../../lib/company-context";
import {
  buildEmployeeSummaryExcelRows,
  buildRawCourseExcelRows,
  formatThaiDateTime,
} from "../../../lib/learner-reports";
import Navbar from "../../../components/layout/Navbar";
import Sidebar, { type NavItem } from "../../../components/layout/Sidebar";
import FullScreenLoader from "../../../components/common/FullScreenLoader";
import ProfileModal from "../../../components/modals/ProfileModal";

const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";

type ReportViewMode = "employee" | "course";

function getStoredAuthToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getStoredAuthToken();
  return {
    "bypass-tunnel-reminder": "true",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function fetchApi(path: string, method = "GET", body?: unknown) {
  const endpoint = path.startsWith("/api/") ? path : `/api/${path}`;
  const res = await fetch(endpoint, {
    method,
    credentials: "same-origin",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data.error || "เกิดข้อผิดพลาดในการเชื่อมต่อ");
  }
  return data;
}

const EMPTY_SUMMARY: LearnerReportSummary = {
  totalLearners: 0,
  uniqueLearners: 0,
  completedCount: 0,
  passedCount: 0,
  failedCount: 0,
  inProgressCount: 0,
  passRate: 0,
};

export default function AdminReportsPage() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [ready, setReady] = useState(false);
  const [demo, setDemo] = useState(false);
  const [fallback, setFallback] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetchApi("auth/session")
      .then((d) => {
        if (!d.user || !canViewLearnerReports(d.user.role)) {
          router.replace("/");
          return;
        }
        setUser(d.user);
        setDemo(Boolean(d.demo));
        setFallback(Boolean(d.fallback));
      })
      .catch(() => {
        router.replace("/");
      })
      .finally(() => {
        setReady(true);
      });
  }, [router]);

  if (!ready || !user) {
    return <FullScreenLoader />;
  }

  return (
    <CompanyProvider user={user}>
      <AdminReportsContent
        user={user}
        setUser={setUser}
        demo={demo}
        fallback={fallback}
      />
    </CompanyProvider>
  );
}

function AdminReportsContent({
  user,
  setUser,
  demo,
  fallback,
}: {
  user: PublicUser;
  setUser: (u: PublicUser | null) => void;
  demo: boolean;
  fallback: boolean;
}) {
  const router = useRouter();
  const { activeCompany, companyInfo } = useCompany();
  const isAdmin = isAdminRole(user.role);
  const strictCompanyCode = normalizeCompanyCode(activeCompany || "AGE") || "AGE";

  const [rows, setRows] = useState<LearnerReportRow[]>([]);
  const [employees, setEmployees] = useState<LearnerEmployeeReport[]>([]);
  const [courses, setCourses] = useState<LearnerReportCourseOption[]>([]);
  const [summary, setSummary] = useState<LearnerReportSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  // สลับมุมมองตาราง: มุมมองรายบุคคล (ค่าเริ่มต้น) vs มุมมองรายหลักสูตร
  const [viewMode, setViewMode] = useState<ReportViewMode>("employee");
  const [expandedUserIds, setExpandedUserIds] = useState<Record<string, boolean>>({});

  // ตัวกรองข้อมูล
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("all");
  const [selectedStatus, setSelectedStatus] =
    useState<LearnerReportStatusFilter>("all");

  // UI Layout State
  const [mobile, setMobile] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const prevCompanyRef = useRef(strictCompanyCode);

  // ทุกครั้งที่สลับบริษัทใน Sidebar/Navbar ให้รีเซ็ตตัวกรองคอร์สและแถวที่คลี่อยู่ แล้วโหลดข้อมูลใหม่ทันที
  useEffect(() => {
    if (prevCompanyRef.current !== strictCompanyCode) {
      prevCompanyRef.current = strictCompanyCode;
      setSelectedCourseId("all");
      setExpandedUserIds({});
    }
  }, [strictCompanyCode]);

  // Debounce ช่องค้นหา 250ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("company", strictCompanyCode);
      if (selectedCourseId && selectedCourseId !== "all") {
        params.set("courseId", selectedCourseId);
      }
      if (selectedStatus && selectedStatus !== "all") {
        params.set("status", selectedStatus);
      }
      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }
      const data = await fetchApi(`/api/reports/learners?${params.toString()}`);
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setEmployees(Array.isArray(data.employees) ? data.employees : []);
      setCourses(Array.isArray(data.courses) ? data.courses : []);
      setSummary(data.summary || EMPTY_SUMMARY);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "ไม่สามารถโหลดรายงานผู้เรียนได้",
      );
      setRows([]);
      setEmployees([]);
      setCourses([]);
      setSummary(EMPTY_SUMMARY);
    } finally {
      setLoading(false);
    }
  }, [strictCompanyCode, selectedCourseId, selectedStatus, debouncedSearch]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const toggleExpandEmployee = useCallback((userId: string) => {
    setExpandedUserIds((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }));
  }, []);

  const allExpanded =
    employees.length > 0 && employees.every((e) => Boolean(expandedUserIds[e.userId]));

  const toggleExpandAll = useCallback(() => {
    if (allExpanded) {
      setExpandedUserIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const emp of employees) {
        next[emp.userId] = true;
      }
      setExpandedUserIds(next);
    }
  }, [allExpanded, employees]);

  // ฟังก์ชันดาวน์โหลด Excel แบบ 2 ชีตพร้อมใช้งานต่อ (Pivot Table / VLOOKUP / INDEX-MATCH)
  const handleExportExcel = useCallback(async () => {
    if ((employees.length === 0 && rows.length === 0) || exporting) return;
    setExporting(true);
    setError("");
    try {
      const XLSX = await import("xlsx");

      const calcAutoCols = (
        records: Record<string, unknown>[],
        fallbackHeaders: string[],
      ) => {
        const headers =
          records.length > 0 ? Object.keys(records[0]) : fallbackHeaders;
        return headers.map((header) => {
          const maxLen = records.reduce((max, item) => {
            const val = String(item[header] ?? "");
            return Math.max(max, val.length);
          }, header.length);
          return { wch: Math.min(48, Math.max(14, maxLen + 5)) };
        });
      };

      // ล็อกคอลัมน์รหัสพนักงาน (ID EMP) และรหัสบริษัทให้เป็น Text เสมอ เพื่อให้ VLOOKUP/INDEX-MATCH ตรงเป๊ะ
      const enforceTextColumns = (
        sheet: Record<string, any>,
        colIndices: number[],
        rowCount: number,
      ) => {
        for (let r = 1; r <= rowCount; r++) {
          for (const c of colIndices) {
            const addr = XLSX.utils.encode_cell({ r, c });
            const cell = sheet[addr];
            if (cell) {
              cell.t = "s";
              cell.v = String(cell.v ?? "");
              cell.z = "@";
            }
          }
        }
      };

      // ชีตที่ 1: สรุปรายบุคคล (1 คน = 1 แถว)
      const summaryRows = buildEmployeeSummaryExcelRows(employees);
      const summaryHeaders = [
        "รหัสบริษัท",
        "ID EMP",
        "ชื่อ-นามสกุล",
        "อีเมล",
        "จำนวนคอร์สทั้งหมด",
        "เรียนจบแล้ว (คอร์ส)",
        "สอบผ่านแล้ว (คอร์ส)",
        "ความคืบหน้าเฉลี่ย (%)",
      ];
      const summarySheet = XLSX.utils.json_to_sheet(summaryRows, {
        header: summaryHeaders,
      });
      summarySheet["!cols"] = calcAutoCols(summaryRows, summaryHeaders);
      enforceTextColumns(summarySheet, [0, 1], summaryRows.length);

      // ชีตที่ 2: ข้อมูลดิบ_รายคอร์ส (Raw Data สำหรับ Pivot Table / VLOOKUP)
      const rawRows = buildRawCourseExcelRows(rows);
      const rawHeaders = [
        "รหัสบริษัท",
        "ID EMP",
        "ชื่อ-นามสกุล",
        "อีเมล",
        "หมวดหมู่",
        "ชื่อหลักสูตร",
        "ความคืบหน้า (%)",
        "คะแนนที่ได้",
        "คะแนนเต็ม",
        "เปอร์เซ็นต์คะแนนสอบ (%)",
        "สถานะการสอบ",
        "วันที่อัปเดตล่าสุด",
      ];
      const rawSheet = XLSX.utils.json_to_sheet(rawRows, {
        header: rawHeaders,
      });
      rawSheet["!cols"] = calcAutoCols(rawRows, rawHeaders);
      enforceTextColumns(rawSheet, [0, 1], rawRows.length);

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, summarySheet, "สรุปรายบุคคล");
      XLSX.utils.book_append_sheet(workbook, rawSheet, "ข้อมูลดิบ_รายคอร์ส");

      const safeCompany =
        strictCompanyCode.replace(/[^A-Z0-9+_-]/g, "") || "AGE";
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const dd = String(now.getDate()).padStart(2, "0");
      const filename = `รายงานผู้เรียน_${safeCompany}_${yyyy}-${mm}-${dd}.xlsx`;

      XLSX.writeFile(workbook, filename);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "ไม่สามารถส่งออกไฟล์ Excel ได้ กรุณาลองใหม่อีกครั้ง",
      );
    } finally {
      setExporting(false);
    }
  }, [employees, rows, exporting, strictCompanyCode]);

  async function handleLogout() {
    try {
      await fetchApi("auth/logout", "POST");
    } catch {
      // ignore
    }
    try {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem("aag_auth_user");
    } catch {
      // ignore
    }
    setUser(null);
    router.replace("/");
  }

  const nav: NavItem[] = [
    ["dashboard", LayoutDashboard, "ภาพรวมของฉัน"],
    ["catalog", BookOpen, "สำรวจคอร์สเรียน"],
    ["my", GraduationCap, "การเรียนรู้ของฉัน"],
    ["certificates", Award, "ใบประกาศนียบัตร"],
    [
      "admin",
      Settings,
      isAdmin ? "จัดการระบบ" : "จัดการหลักสูตรและผู้เรียน",
    ],
  ];

  function handleNavigate(v: View) {
    if (v === "profile") {
      setProfileModalOpen(true);
      setMobile(false);
      return;
    }
    if (v === "admin") {
      router.push("/admin/courses");
      return;
    }
    router.push(v === "dashboard" ? "/" : `/?view=${v}`);
  }

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCourseId !== "all" ||
    selectedStatus !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setSelectedCourseId("all");
    setSelectedStatus("all");
  };

  const renderTestStatusBadge = (row: LearnerReportRow) => {
    if (row.statusKey === "passed") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
          <CheckCircle2 size={12} className="shrink-0" />
          <span>ผ่าน</span>
        </span>
      );
    }
    if (row.statusKey === "failed") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200/80 whitespace-nowrap">
          <XCircle size={12} className="shrink-0" />
          <span>ไม่ผ่าน</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600 border border-gray-200/80 whitespace-nowrap">
        <Clock size={12} className="shrink-0" />
        <span>ยังไม่สอบ</span>
      </span>
    );
  };

  const renderEmployeeOverallBadge = (emp: LearnerEmployeeReport) => {
    if (emp.overallStatusKey === "completed_all") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
          <CheckCircle2 size={12} className="shrink-0" />
          <span>ครบทั้งหมด</span>
        </span>
      );
    }
    if (emp.overallStatusKey === "in_progress") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">
          <Clock size={12} className="shrink-0" />
          <span>กำลังเรียน</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-500 border border-gray-200/80 whitespace-nowrap">
        <AlertCircle size={12} className="shrink-0" />
        <span>ยังไม่เริ่ม</span>
      </span>
    );
  };

  return (
    <div className="app">
      <Sidebar
        user={user}
        view="admin"
        nav={nav}
        coursesCount={courses.length}
        editor={null}
        mobile={mobile}
        setMobile={setMobile}
        navigate={handleNavigate}
        openCreateCourseModal={() => router.push("/admin/courses?create=1")}
        onLogout={handleLogout}
        openProfileModal={() => setProfileModalOpen(true)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      <main
        className={`workspace transition-all duration-300 ease-in-out pt-16 ${
          isSidebarCollapsed ? "collapsed md:ml-20" : "md:ml-64"
        }`}
      >
        <Navbar
          user={user}
          view="admin"
          nav={nav}
          selected={null}
          mobile={mobile}
          setMobile={setMobile}
          demo={demo}
          fallback={fallback}
          navigate={handleNavigate}
          openProfileModal={() => setProfileModalOpen(true)}
          isCollapsed={isSidebarCollapsed}
        />

        {error && (
          <div className="toast" role="alert">
            <span>{error}</span>
            <button
              type="button"
              aria-label="ปิดข้อความ"
              onClick={() => setError("")}
            >
              ×
            </button>
          </div>
        )}

        <div className="content max-w-7xl mx-auto space-y-5 pb-12">
          {/* =================================================================
              1. Header, ป้ายบริษัทแบบ Strict Isolation และปุ่มดาวน์โหลด Excel 2 ชีต
             ================================================================= */}
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-gray-100 shadow-xs">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                  <BarChart3 size={12} className="text-emerald-600" />
                  <span>LEARNER REPORTS</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[11px] font-bold shadow-2xs">
                  <Building2 size={12} />
                  <span>
                    บริษัท: {companyInfo.shortName || strictCompanyCode} ({strictCompanyCode})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                  <ShieldCheck size={12} className="text-emerald-600" />
                  <span>แยกข้อมูลเฉพาะบริษัทนี้ 100%</span>
                </span>
              </div>

              <div>
                <h1 className="m-0 text-xl sm:text-2xl font-extrabold text-gray-900 tracking-tight">
                  รายงานผลการเรียนและแบบทดสอบ
                </h1>
                <p className="m-0 mt-1 text-xs sm:text-sm text-gray-500">
                  สรุปผลแบบรายบุคคลและรายคอร์สเฉพาะบริษัท{" "}
                  <strong className="text-emerald-800 font-semibold">
                    {companyInfo.shortName || strictCompanyCode}
                  </strong>{" "}
                  พร้อมส่งออก Excel 2 ชีต (สรุปรายบุคคล + ข้อมูลดิบสำหรับ Pivot Table / VLOOKUP)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadReports()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 ring-1 ring-inset ring-gray-200 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                title="รีเฟรชข้อมูลรายงาน"
              >
                <RefreshCw
                  size={15}
                  className={
                    loading ? "animate-spin text-emerald-600" : "text-gray-500"
                  }
                />
                <span>รีเฟรช</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportExcel()}
                disabled={loading || exporting || rows.length === 0}
                className="bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed text-white rounded-xl px-4 py-2.5 text-sm font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                title={`ส่งออก Excel 2 ชีตเฉพาะบริษัท ${strictCompanyCode} ตามตัวกรองบนหน้าจอ`}
              >
                <FileSpreadsheet size={17} />
                <span>
                  {exporting
                    ? "กำลังสร้างไฟล์..."
                    : `ดาวน์โหลด Excel (.xlsx) · ${strictCompanyCode}`}
                </span>
              </button>
            </div>
          </div>

          {/* =================================================================
              2. การ์ดสรุปสถิติ 4 ใบ (Compact Stat Cards - เฉพาะบริษัทนี้)
             ================================================================= */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* การ์ด 1: ผู้เรียนทั้งหมด */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Users size={20} />
              </div>
              <div className="min-w-0">
                <p className="m-0 text-xs font-medium text-gray-500 truncate">
                  ผู้เรียนทั้งหมด
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-extrabold text-gray-900 tabular-nums">
                    {summary.uniqueLearners.toLocaleString("th-TH")}
                  </span>
                  <span className="text-[11px] text-gray-400">คน</span>
                </div>
                <span className="text-[10px] text-gray-400">
                  {summary.totalLearners.toLocaleString("th-TH")} รายการลงเรียน
                </span>
              </div>
            </div>

            {/* การ์ด 2: เรียนจบ 100% */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <BookOpen size={20} />
              </div>
              <div className="min-w-0">
                <p className="m-0 text-xs font-medium text-gray-500 truncate">
                  เรียนจบ 100%
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-extrabold text-gray-900 tabular-nums">
                    {summary.completedCount.toLocaleString("th-TH")}
                  </span>
                  <span className="text-[11px] text-gray-400">คอร์ส</span>
                </div>
              </div>
            </div>

            {/* การ์ด 3: สอบผ่านแล้ว */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-green-50 border border-green-100 text-green-700 flex items-center justify-center shrink-0">
                <Award size={20} />
              </div>
              <div className="min-w-0">
                <p className="m-0 text-xs font-medium text-gray-500 truncate">
                  สอบผ่านแล้ว
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums">
                    {summary.passedCount.toLocaleString("th-TH")}
                  </span>
                  <span className="text-[11px] text-gray-400">คอร์ส</span>
                </div>
              </div>
            </div>

            {/* การ์ด 4: อัตราการสอบผ่าน (%) */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4 flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                <TrendingUp size={20} />
              </div>
              <div className="min-w-0">
                <p className="m-0 text-xs font-medium text-gray-500 truncate">
                  อัตราการสอบผ่าน (%)
                </p>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-xl sm:text-2xl font-extrabold text-gray-900 tabular-nums">
                    {summary.passRate}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* =================================================================
              3. แถบตัวกรอง (Filter Bar)
             ================================================================= */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              {/* ช่องค้นหาด้วย ID EMP หรือชื่อพนักงาน */}
              <div className="md:col-span-5 relative">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาด้วย ID EMP หรือชื่อพนักงาน..."
                  aria-label="ค้นหาด้วย ID EMP หรือชื่อพนักงาน"
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-gray-50/80 border border-gray-200 text-xs sm:text-sm text-gray-800 placeholder:text-gray-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="ล้างคำค้นหา"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Dropdown เลือกหลักสูตร (เฉพาะบริษัทนี้) */}
              <div className="md:col-span-4">
                <div className="relative">
                  <Filter
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <select
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    aria-label="กรองตามหลักสูตร"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-gray-50/80 border border-gray-200 text-xs sm:text-sm text-gray-800 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all cursor-pointer"
                  >
                    <option value="all">
                      ทุกหลักสูตรใน {strictCompanyCode} ({courses.length})
                    </option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Dropdown เลือกสถานะผลสอบ */}
              <div className="md:col-span-3 flex items-center gap-2">
                <select
                  value={selectedStatus}
                  onChange={(e) =>
                    setSelectedStatus(
                      e.target.value as LearnerReportStatusFilter,
                    )
                  }
                  aria-label="กรองตามสถานะผลสอบ"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50/80 border border-gray-200 text-xs sm:text-sm text-gray-800 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all cursor-pointer"
                >
                  <option value="all">ทุกสถานะ</option>
                  <option value="passed">สอบผ่าน</option>
                  <option value="failed">ไม่ผ่าน</option>
                  <option value="in_progress">ยังไม่สอบ</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-3 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-gray-600 border border-gray-200 ring-1 ring-inset ring-gray-200 text-xs font-semibold shrink-0 cursor-pointer"
                    title="ล้างตัวกรองทั้งหมด"
                  >
                    ล้าง
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* =================================================================
              4. ตารางแสดงผล พร้อมปุ่มสลับมุมมอง (View Switcher) & Expandable Row
             ================================================================= */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-xs overflow-hidden">
            {/* หัวตาราง + View Switcher ด้านบนขวา */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-gray-50/60">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-gray-800">
                  {viewMode === "employee"
                    ? "สรุปรายบุคคล (คลิกที่แถวเพื่อคลี่ดูรายคอร์ส)"
                    : "ข้อมูลรายหลักสูตรทั้งหมด"}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold tabular-nums">
                  {viewMode === "employee"
                    ? `${employees.length} คน`
                    : `${rows.length} รายการ`}
                </span>
                {viewMode === "employee" && employees.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleExpandAll}
                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2 cursor-pointer ml-1"
                  >
                    {allExpanded ? "พับทั้งหมด" : "คลี่ดูทั้งหมด"}
                  </button>
                )}
              </div>

              {/* ปุ่มสลับมุมมอง (View Switcher) */}
              <div
                role="tablist"
                aria-label="สลับมุมมองตารางรายงาน"
                className="grid grid-cols-2 gap-1 p-1 bg-gray-200/70 rounded-xl w-full sm:w-auto shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "employee"}
                  onClick={() => setViewMode("employee")}
                  className={
                    viewMode === "employee"
                      ? "bg-emerald-700 text-white shadow-xs rounded-lg py-1.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                      : "text-gray-600 hover:text-gray-900 hover:bg-white/60 rounded-lg py-1.5 px-3 text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                  }
                >
                  <UserCheck size={14} className="shrink-0" />
                  <span>มุมมองรายบุคคล (แนะนำ)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "course"}
                  onClick={() => setViewMode("course")}
                  className={
                    viewMode === "course"
                      ? "bg-emerald-700 text-white shadow-xs rounded-lg py-1.5 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                      : "text-gray-600 hover:text-gray-900 hover:bg-white/60 rounded-lg py-1.5 px-3 text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                  }
                >
                  <ListChecks size={14} className="shrink-0" />
                  <span>มุมมองรายหลักสูตร (ทั้งหมด)</span>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-14 rounded-xl bg-gray-100/80 animate-pulse"
                  />
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="py-14 px-6 text-center flex flex-col items-center">
                <div className="w-14 h-14 rounded-2xl bg-gray-50 border border-gray-200/80 text-gray-400 flex items-center justify-center mb-3">
                  <AlertCircle size={26} />
                </div>
                <h3 className="m-0 text-sm sm:text-base font-bold text-gray-800">
                  ไม่พบข้อมูลรายงานผู้เรียน
                </h3>
                <p className="m-0 mt-1 text-xs sm:text-sm text-gray-500 max-w-md">
                  {hasActiveFilters
                    ? "ไม่พบรายการที่ตรงกับคำค้นหาหรือตัวกรองที่เลือก ลองปรับเปลี่ยนตัวกรองใหม่อีกครั้ง"
                    : `ยังไม่มีข้อมูลผู้เรียนหรือหลักสูตรในบริษัท ${companyInfo.shortName || strictCompanyCode} (${strictCompanyCode})`}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-4 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    แสดงรายการทั้งหมด
                  </button>
                )}
              </div>
            ) : viewMode === "employee" ? (
              /* ===============================================================
                 มุมมองที่ 1: รายบุคคล (1 พนักงาน = 1 แถว + Expandable Row)
                 =============================================================== */
              <>
                {/* Desktop Employee Grouped Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        <th className="py-3 pl-4 pr-2 w-10" aria-label="คลี่รายละเอียด" />
                        <th className="py-3 px-3 whitespace-nowrap">ID EMP</th>
                        <th className="py-3 px-4">ชื่อ-นามสกุล</th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          เรียนจบแล้ว
                        </th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          สอบผ่านแล้ว
                        </th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          ความคืบหน้าเฉลี่ย (%)
                        </th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          สถานะภาพรวม
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-sm">
                      {employees.map((emp) => {
                        const isExpanded = Boolean(expandedUserIds[emp.userId]);
                        return (
                          <Fragment key={emp.userId}>
                            <tr
                              onClick={() => toggleExpandEmployee(emp.userId)}
                              className={`cursor-pointer transition-colors ${
                                isExpanded
                                  ? "bg-emerald-50/50"
                                  : "hover:bg-emerald-50/30"
                              }`}
                            >
                              {/* ปุ่มไอคอนลูกศรคลี่ดูรายคอร์ส */}
                              <td className="py-3.5 pl-4 pr-2 align-middle">
                                <span
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                                    isExpanded
                                      ? "bg-emerald-700 text-white"
                                      : "bg-gray-100 text-gray-500"
                                  }`}
                                >
                                  {isExpanded ? (
                                    <ChevronDown size={15} />
                                  ) : (
                                    <ChevronRight size={15} />
                                  )}
                                </span>
                              </td>

                              {/* ID EMP */}
                              <td className="py-3.5 px-3 whitespace-nowrap align-middle">
                                <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold">
                                  {emp.empId}
                                </span>
                              </td>

                              {/* ชื่อ-นามสกุล */}
                              <td className="py-3.5 px-4 align-middle">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center shrink-0">
                                    {emp.fullName.charAt(0).toUpperCase()}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-bold text-gray-900 text-xs sm:text-sm truncate max-w-[220px]">
                                      {emp.fullName}
                                    </div>
                                    <div className="text-[11px] text-gray-400 truncate max-w-[240px]">
                                      {emp.department
                                        ? `${emp.department} · ${emp.email}`
                                        : emp.email}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* เรียนจบแล้ว */}
                              <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                                <span className="text-xs sm:text-sm font-bold text-gray-900 tabular-nums">
                                  {emp.completedCourses}/{emp.totalCourses}
                                </span>{" "}
                                <span className="text-xs text-gray-500">
                                  หลักสูตร
                                </span>
                              </td>

                              {/* สอบผ่านแล้ว */}
                              <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                                <span
                                  className={`text-xs sm:text-sm font-bold tabular-nums ${
                                    emp.passedCourses === emp.totalCourses &&
                                    emp.totalCourses > 0
                                      ? "text-emerald-700"
                                      : "text-gray-900"
                                  }`}
                                >
                                  {emp.passedCourses}/{emp.totalCourses}
                                </span>
                              </td>

                              {/* ความคืบหน้าเฉลี่ย (%) */}
                              <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                                <div className="w-36 space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span
                                      className={`font-bold tabular-nums ${
                                        emp.averageProgress >= 100
                                          ? "text-emerald-700"
                                          : "text-gray-700"
                                      }`}
                                    >
                                      {emp.averageProgress}%
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-gray-100 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                                      style={{
                                        width: `${Math.min(100, Math.max(0, emp.averageProgress))}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              </td>

                              {/* สถานะภาพรวม */}
                              <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                                {renderEmployeeOverallBadge(emp)}
                              </td>
                            </tr>

                            {/* Expandable Sub-Table: รายการหลักสูตรทั้งหมดของพนักงานคนนี้ */}
                            {isExpanded && (
                              <tr className="bg-slate-50/80">
                                <td colSpan={7} className="p-0">
                                  <div className="px-6 py-4 border-t border-b border-emerald-100/80">
                                    <div className="flex items-center justify-between mb-2.5">
                                      <span className="text-xs font-bold text-emerald-900">
                                        รายละเอียดหลักสูตรของ {emp.fullName} ({emp.empId}) · {emp.courses.length} หลักสูตร
                                      </span>
                                    </div>
                                    <div className="bg-white rounded-xl border border-gray-200/80 overflow-hidden">
                                      <table className="w-full text-left border-collapse">
                                        <thead>
                                          <tr className="bg-gray-50/90 border-b border-gray-100 text-[11px] font-bold text-gray-500">
                                            <th className="py-2.5 px-3.5">
                                              ชื่อหลักสูตร
                                            </th>
                                            <th className="py-2.5 px-3.5 whitespace-nowrap">
                                              ความคืบหน้า (%)
                                            </th>
                                            <th className="py-2.5 px-3.5 whitespace-nowrap">
                                              คะแนนสอบ
                                            </th>
                                            <th className="py-2.5 px-3.5 whitespace-nowrap">
                                              สถานะ
                                            </th>
                                            <th className="py-2.5 px-3.5 whitespace-nowrap">
                                              วันที่อัปเดต
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-xs">
                                          {emp.courses.map((cRow) => (
                                            <tr
                                              key={cRow.id}
                                              className="hover:bg-emerald-50/20"
                                            >
                                              <td className="py-2.5 px-3.5">
                                                <div className="font-semibold text-gray-800">
                                                  {cRow.courseTitle}
                                                </div>
                                                <span className="text-[10px] text-gray-400">
                                                  {cRow.courseCategory}
                                                </span>
                                              </td>
                                              <td className="py-2.5 px-3.5 whitespace-nowrap">
                                                <div className="flex items-center gap-2">
                                                  <div className="w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                                                    <div
                                                      className="h-full rounded-full bg-emerald-600"
                                                      style={{
                                                        width: `${Math.min(100, Math.max(0, cRow.progressPercent))}%`,
                                                      }}
                                                    />
                                                  </div>
                                                  <span className="font-bold text-gray-700 tabular-nums">
                                                    {cRow.progressPercent}%
                                                  </span>
                                                </div>
                                              </td>
                                              <td className="py-2.5 px-3.5 whitespace-nowrap font-semibold text-gray-800 tabular-nums">
                                                {cRow.postTestScore}
                                              </td>
                                              <td className="py-2.5 px-3.5 whitespace-nowrap">
                                                {renderTestStatusBadge(cRow)}
                                              </td>
                                              <td className="py-2.5 px-3.5 whitespace-nowrap text-gray-500 tabular-nums">
                                                {formatThaiDateTime(
                                                  cRow.updatedAt ||
                                                    cRow.completedAt,
                                                )}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Employee Expandable Cards */}
                <div className="md:hidden divide-y divide-gray-100">
                  {employees.map((emp) => {
                    const isExpanded = Boolean(expandedUserIds[emp.userId]);
                    return (
                      <div key={emp.userId} className="p-4 space-y-3">
                        <button
                          type="button"
                          onClick={() => toggleExpandEmployee(emp.userId)}
                          className="w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                isExpanded
                                  ? "bg-emerald-700 text-white"
                                  : "bg-gray-100 text-gray-500"
                              }`}
                            >
                              {isExpanded ? (
                                <ChevronDown size={15} />
                              ) : (
                                <ChevronRight size={15} />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                                  {emp.empId}
                                </span>
                                <span className="font-bold text-sm text-gray-900 truncate">
                                  {emp.fullName}
                                </span>
                              </div>
                              <p className="m-0 text-[11px] text-gray-400 truncate mt-0.5">
                                {emp.department
                                  ? `${emp.department} · ${emp.email}`
                                  : emp.email}
                              </p>
                            </div>
                          </div>
                          {renderEmployeeOverallBadge(emp)}
                        </button>

                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-gray-50/90 border border-gray-100 text-center">
                          <div>
                            <span className="block text-[10px] text-gray-400">
                              เรียนจบแล้ว
                            </span>
                            <strong className="text-xs font-extrabold text-gray-900 tabular-nums">
                              {emp.completedCourses}/{emp.totalCourses}
                            </strong>
                          </div>
                          <div className="border-x border-gray-200/70">
                            <span className="block text-[10px] text-gray-400">
                              สอบผ่านแล้ว
                            </span>
                            <strong className="text-xs font-extrabold text-emerald-700 tabular-nums">
                              {emp.passedCourses}/{emp.totalCourses}
                            </strong>
                          </div>
                          <div>
                            <span className="block text-[10px] text-gray-400">
                              เฉลี่ย
                            </span>
                            <strong className="text-xs font-extrabold text-gray-900 tabular-nums">
                              {emp.averageProgress}%
                            </strong>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="space-y-2 pt-1">
                            {emp.courses.map((cRow) => (
                              <div
                                key={cRow.id}
                                className="p-3 rounded-xl bg-emerald-50/35 border border-emerald-100/90 space-y-1.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-xs font-bold text-gray-800 leading-snug">
                                    {cRow.courseTitle}
                                  </span>
                                  {renderTestStatusBadge(cRow)}
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 rounded-full bg-gray-200/80 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-emerald-600"
                                      style={{
                                        width: `${Math.min(100, Math.max(0, cRow.progressPercent))}%`,
                                      }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                                    {cRow.progressPercent}%
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-gray-500">
                                  <span>
                                    คะแนนสอบ:{" "}
                                    <strong className="text-gray-800">
                                      {cRow.postTestScore}
                                    </strong>
                                  </span>
                                  <span className="tabular-nums">
                                    {formatThaiDateTime(
                                      cRow.updatedAt || cRow.completedAt,
                                    )}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              /* ===============================================================
                 มุมมองที่ 2: รายหลักสูตร (ทั้งหมด)
                 =============================================================== */
              <>
                {/* Desktop Course-Level Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                        <th className="py-3 px-4 whitespace-nowrap">ID EMP</th>
                        <th className="py-3 px-4">ชื่อผู้เรียน</th>
                        <th className="py-3 px-4">หลักสูตร</th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          ความคืบหน้า (%)
                        </th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          ผลทดสอบ (Test)
                        </th>
                        <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                        <th className="py-3 px-4 whitespace-nowrap">
                          วันที่อัปเดตล่าสุด
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-sm">
                      {rows.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-emerald-50/30 transition-colors"
                        >
                          <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                            <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold">
                              {row.empId}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center shrink-0">
                                {row.fullName.charAt(0).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <div className="font-semibold text-gray-900 text-xs sm:text-sm truncate max-w-[200px]">
                                  {row.fullName}
                                </div>
                                <div className="text-[11px] text-gray-400 truncate max-w-[200px]">
                                  {row.department
                                    ? `${row.department} · ${row.email}`
                                    : row.email}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-middle">
                            <div className="font-medium text-gray-800 text-xs sm:text-sm line-clamp-2 max-w-[240px]">
                              {row.courseTitle}
                            </div>
                            <span className="text-[10px] text-gray-400">
                              {row.courseCategory}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                            <div className="w-32 space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span
                                  className={`font-bold tabular-nums ${
                                    row.progressPercent >= 100
                                      ? "text-emerald-700"
                                      : "text-gray-700"
                                  }`}
                                >
                                  {row.progressPercent}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-gray-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, row.progressPercent))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                            <div className="text-xs sm:text-sm font-bold text-gray-800 tabular-nums">
                              {row.postTestScore}
                            </div>
                            {row.preTestScore && (
                              <div className="text-[10px] text-gray-400">
                                Pre-test: {row.preTestScore}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-middle">
                            {renderTestStatusBadge(row)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap align-middle text-xs text-gray-500 tabular-nums">
                            {formatThaiDateTime(
                              row.updatedAt || row.completedAt,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Course-Level Cards */}
                <div className="md:hidden divide-y divide-gray-100">
                  {rows.map((row) => (
                    <div key={row.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center shrink-0">
                            {row.fullName.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                                {row.empId}
                              </span>
                              <span className="font-bold text-sm text-gray-900 truncate">
                                {row.fullName}
                              </span>
                            </div>
                            <p className="m-0 text-[11px] text-gray-400 truncate mt-0.5">
                              {row.department
                                ? `${row.department} · ${row.email}`
                                : row.email}
                            </p>
                          </div>
                        </div>
                        {renderTestStatusBadge(row)}
                      </div>

                      <div className="p-3 rounded-xl bg-gray-50/90 border border-gray-100 space-y-2">
                        <div className="text-xs font-semibold text-gray-800 leading-snug">
                          {row.courseTitle}
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-gray-500">
                              ความคืบหน้าการเรียน
                            </span>
                            <span className="font-bold text-emerald-700 tabular-nums">
                              {row.progressPercent}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-gray-200/80 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-600"
                              style={{
                                width: `${Math.min(100, Math.max(0, row.progressPercent))}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="pt-1.5 border-t border-gray-200/60 flex items-center justify-between text-[11px] text-gray-500">
                          <span>
                            ผลทดสอบ:{" "}
                            <strong className="text-gray-800">
                              {row.postTestScore}
                            </strong>
                          </span>
                          <span className="tabular-nums">
                            {formatThaiDateTime(
                              row.updatedAt || row.completedAt,
                            )}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        user={user}
        setUser={(updated) => setUser(updated)}
        finishedCount={0}
        totalMinutes={0}
        certifiedCount={0}
        navigate={handleNavigate}
      />
    </div>
  );
}
