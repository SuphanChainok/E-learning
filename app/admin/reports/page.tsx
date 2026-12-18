"use client";

import { useState, useEffect, useCallback, useMemo, useRef, Fragment } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  Settings,
  Award,
  CheckCircle2,
  Search,
  X,
  FileSpreadsheet,
  RefreshCw,
  Filter,
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronRight,
  ListChecks,
  UserCheck,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  RotateCcw,
  BarChart3,
  Download,
  Minus,
  FileText,
} from "lucide-react";
import {
  type PublicUser,
  type View,
  type LearnerReportRow,
  type LearnerEmployeeReport,
  type LearnerReportSummary,
  type LearnerReportCourseOption,
  type LearnerReportStatusFilter,
  type LearnerEmployeeOverallStatus,
  isAdminRole,
  normalizeCompanyCode,
} from "../../../lib/types";
import { CompanyProvider, useCompany } from "../../../lib/company-context";
import {
  buildEmployeeSummaryExcelRows,
  buildRawCourseExcelRows,
  formatSortableDateTime,
  formatThaiDateTime,
} from "../../../lib/learner-reports";
import Navbar from "../../../components/layout/Navbar";
import Sidebar, { type NavItem } from "../../../components/layout/Sidebar";
import FullScreenLoader from "../../../components/common/FullScreenLoader";
import AccessDeniedState from "../../../components/common/AccessDeniedState";
import ProfileModal from "../../../components/modals/ProfileModal";
import UserAvatar from "../../../components/common/UserAvatar";
import { hasAnyAdminPermission, hasPermission } from "../../../lib/permissions";

const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";

type ReportViewMode = "employee" | "course";
type OverallStatusFilter = "all" | "completed_all" | "in_progress" | "not_started";
type KpiFilterKey = "all" | "completed_100" | "passed" | "unpassed";
type ReportSortField =
  | "default"
  | "empId"
  | "fullName"
  | "completedCourses"
  | "passedCourses"
  | "averageProgress";
type SortDirection = "asc" | "desc";

interface FloatingToast {
  id: number;
  type: "success" | "error";
  text: string;
}

function summarizeEmployeeFromRows(
  emp: LearnerEmployeeReport,
  empRows: LearnerReportRow[],
): LearnerEmployeeReport {
  const totalCourses = empRows.length;
  const completedCourses = empRows.filter((r) => r.progressPercent >= 100).length;
  const passedCourses = empRows.filter((r) => r.statusKey === "passed").length;
  const failedCourses = empRows.filter((r) => r.statusKey === "failed").length;
  const averageProgress =
    totalCourses > 0
      ? Math.round(
          empRows.reduce((sum, r) => sum + r.progressPercent, 0) / totalCourses,
        )
      : 0;
  const hasAnyProgress = empRows.some(
    (r) => r.progressPercent > 0 || r.hasQuizAttempt || r.updatedAt !== null,
  );

  let overallStatus: LearnerEmployeeOverallStatus;
  let overallStatusKey: "completed_all" | "in_progress" | "not_started";
  if (totalCourses > 0 && passedCourses === totalCourses) {
    overallStatus = "ครบทั้งหมด";
    overallStatusKey = "completed_all";
  } else if (hasAnyProgress || completedCourses > 0 || passedCourses > 0) {
    overallStatus = "กำลังเรียน";
    overallStatusKey = "in_progress";
  } else {
    overallStatus = "ยังไม่เริ่ม";
    overallStatusKey = "not_started";
  }

  return {
    ...emp,
    totalCourses,
    completedCourses,
    passedCourses,
    failedCourses,
    averageProgress,
    overallStatus,
    overallStatusKey,
    courses: empRows,
  };
}

function escapeTsvCell(value: unknown): string {
  return String(value ?? "")
    .replace(/[\t\r\n]+/g, " ")
    .trim();
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  if (/[",\t]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildDelimitedReport(
  viewMode: ReportViewMode,
  employees: LearnerEmployeeReport[],
  rows: LearnerReportRow[],
  delimiter: "\t" | ",",
): string {
  const escapeCell = delimiter === "\t" ? escapeTsvCell : escapeCsvCell;
  const lines: string[] = [];

  if (viewMode === "employee") {
    lines.push(
      [
        "รหัสบริษัท",
        "ID EMP",
        "ชื่อ-นามสกุล",
        "แผนก",
        "อีเมล",
        "จำนวนคอร์สทั้งหมด",
        "เรียนจบแล้ว (คอร์ส)",
        "สอบผ่านแล้ว (คอร์ส)",
        "ความคืบหน้าเฉลี่ย (%)",
        "สถานะภาพรวม",
      ]
        .map(escapeCell)
        .join(delimiter),
    );
    for (const emp of employees) {
      lines.push(
        [
          emp.company,
          emp.empId,
          emp.fullName,
          emp.department || "-",
          emp.email,
          emp.totalCourses,
          emp.completedCourses,
          emp.passedCourses,
          emp.averageProgress,
          emp.overallStatus,
        ]
          .map(escapeCell)
          .join(delimiter),
      );
    }
  } else {
    lines.push(
      [
        "รหัสบริษัท",
        "ID EMP",
        "ชื่อ-นามสกุล",
        "แผนก",
        "อีเมล",
        "หมวดหมู่",
        "ชื่อหลักสูตร",
        "ความคืบหน้า (%)",
        "ผลทดสอบ",
        "สถานะการสอบ",
        "วันที่เรียนจบ/อัปเดต",
      ]
        .map(escapeCell)
        .join(delimiter),
    );
    for (const row of rows) {
      lines.push(
        [
          row.company,
          row.empId,
          row.fullName,
          row.department || "-",
          row.email,
          row.courseCategory,
          row.courseTitle,
          row.progressPercent,
          row.postTestScore,
          row.testStatus,
          formatSortableDateTime(row.completedAt || row.updatedAt) || "-",
        ]
          .map(escapeCell)
          .join(delimiter),
      );
    }
  }

  return lines.join("\n");
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for HTTP LAN IP contexts
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  return ok;
}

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
        if (!d.user) {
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
  const canAccessReports = hasPermission(user, "learner_reports");
  const isAdmin = isAdminRole(user.role);
  const strictCompanyCode = normalizeCompanyCode(activeCompany || "AGE") || "AGE";

  const [allRows, setAllRows] = useState<LearnerReportRow[]>([]);
  const [allEmployees, setAllEmployees] = useState<LearnerEmployeeReport[]>([]);
  const [courses, setCourses] = useState<LearnerReportCourseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [copiedTsv, setCopiedTsv] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<FloatingToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // สลับมุมมองตาราง: มุมมองรายบุคคล (ค่าเริ่มต้น) vs มุมมองรายหลักสูตร
  const [viewMode, setViewMode] = useState<ReportViewMode>("employee");
  const [expandedUserIds, setExpandedUserIds] = useState<Record<string, boolean>>({});
  const [selectedUserIds, setSelectedUserIds] = useState<Record<string, boolean>>({});

  // ตัวกรองข้อมูลอัจฉริยะ
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("all");
  const [selectedDepartment, setSelectedDepartment] = useState("all");
  const [selectedStatus, setSelectedStatus] =
    useState<LearnerReportStatusFilter>("all");
  const [overallFilter, setOverallFilter] = useState<OverallStatusFilter>("all");
  const [kpiFilter, setKpiFilter] = useState<KpiFilterKey>("all");

  // การเรียงลำดับตาราง
  const [sortField, setSortField] = useState<ReportSortField>("default");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Dropdown ส่งออก Excel แบบแยกเฉพาะที่กรอง vs ทั้งหมดของบริษัท
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  // UI Layout State (แยก Mobile Drawer ออกจาก Desktop Collapse เสมอ)
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const prevCompanyRef = useRef(strictCompanyCode);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // ปิดเมนู Export Dropdown เมื่อคลิกด้านนอกหรือกด Escape
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExportMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [exportMenuOpen]);

  // ทุกครั้งที่สลับบริษัท ให้รีเซ็ตตัวกรองและการจัดเรียงแล้วโหลดข้อมูลใหม่ทันที
  useEffect(() => {
    if (prevCompanyRef.current !== strictCompanyCode) {
      prevCompanyRef.current = strictCompanyCode;
      setSelectedCourseId("all");
      setSelectedDepartment("all");
      setSelectedStatus("all");
      setOverallFilter("all");
      setKpiFilter("all");
      setSortField("default");
      setSortDirection("asc");
      setExpandedUserIds({});
      setSelectedUserIds({});
      setExportMenuOpen(false);
    }
  }, [strictCompanyCode]);

  // Debounce ช่องค้นหา 250ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // โหลดข้อมูลรายงานทั้งบริษัทครั้งเดียว เพื่อรองรับ Smart Filter, KPI Filter และ Export ทั้งบริษัทได้ทันที
  const loadReports = useCallback(async () => {
    if (!canAccessReports) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("company", strictCompanyCode);
      const data = await fetchApi(`/api/reports/learners?${params.toString()}`);
      setAllRows(Array.isArray(data.rows) ? data.rows : []);
      setAllEmployees(Array.isArray(data.employees) ? data.employees : []);
      setCourses(Array.isArray(data.courses) ? data.courses : []);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "ไม่สามารถโหลดรายงานผู้เรียนได้",
      );
      setAllRows([]);
      setAllEmployees([]);
      setCourses([]);
    } finally {
      setLoading(false);
    }
  }, [canAccessReports, strictCompanyCode]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  // ดึงรายชื่อแผนกอัตโนมัติจากผู้เรียนทั้งหมดในบริษัทนี้
  const { departments, hasUnspecifiedDept } = useMemo(() => {
    const set = new Set<string>();
    let missingDept = false;
    for (const emp of allEmployees) {
      const dept = (emp.department || "").trim();
      if (dept) {
        set.add(dept);
      } else {
        missingDept = true;
      }
    }
    return {
      departments: Array.from(set).sort((a, b) => a.localeCompare(b, "th")),
      hasUnspecifiedDept: missingDept,
    };
  }, [allEmployees]);

  // ขั้นที่ 1: กรองด้วย ช่องค้นหา + แผนก + หลักสูตร (ฐานสำหรับ KPI Cards และ Quick Status Pills)
  const { scopedEmployees, scopedRows } = useMemo(() => {
    const q = debouncedSearch.toLocaleLowerCase();
    const matchesBase = (
      empId: string,
      fullName: string,
      email: string,
      department: string,
    ) => {
      const cleanDept = (department || "").trim();
      if (selectedDepartment === "__none__") {
        if (cleanDept) return false;
      } else if (selectedDepartment !== "all") {
        if (cleanDept !== selectedDepartment) return false;
      }
      if (!q) return true;
      return `${empId} ${fullName} ${email} ${cleanDept}`
        .toLocaleLowerCase()
        .includes(q);
    };

    const nextRows = allRows.filter((row) => {
      if (selectedCourseId !== "all" && row.courseId !== selectedCourseId) {
        return false;
      }
      return matchesBase(row.empId, row.fullName, row.email, row.department);
    });

    const nextEmployees: LearnerEmployeeReport[] = [];
    for (const emp of allEmployees) {
      if (!matchesBase(emp.empId, emp.fullName, emp.email, emp.department)) {
        continue;
      }
      const empCourses =
        selectedCourseId === "all"
          ? emp.courses
          : emp.courses.filter((c) => c.courseId === selectedCourseId);
      if (empCourses.length === 0) continue;
      nextEmployees.push(
        selectedCourseId === "all"
          ? emp
          : summarizeEmployeeFromRows(emp, empCourses),
      );
    }

    return { scopedEmployees: nextEmployees, scopedRows: nextRows };
  }, [allEmployees, allRows, debouncedSearch, selectedDepartment, selectedCourseId]);

  // ขั้นที่ 2: คำนวณ KPI Cards และตัวเลข Quick Status Pills จากขอบเขตหลักสูตร/แผนก/คำค้น
  const kpiSummary = useMemo<LearnerReportSummary>(() => {
    const completedCount = scopedRows.filter(
      (r) => r.progressPercent >= 100,
    ).length;
    const passedCount = scopedRows.filter((r) => r.statusKey === "passed").length;
    const failedCount = scopedRows.filter((r) => r.statusKey === "failed").length;
    const inProgressCount = scopedRows.filter(
      (r) => r.statusKey === "in_progress",
    ).length;
    const totalLearners = scopedRows.length;
    const passRate =
      totalLearners > 0 ? Math.round((passedCount / totalLearners) * 100) : 0;

    return {
      totalLearners,
      uniqueLearners: scopedEmployees.length,
      completedCount,
      passedCount,
      failedCount,
      inProgressCount,
      passRate,
    };
  }, [scopedEmployees.length, scopedRows]);

  // คำนวณข้อมูลกราฟจิ๋ว (Mini Charts) ภายในการ์ด KPI ทั้ง 4 ใบ
  const kpiMiniCharts = useMemo(() => {
    const total = scopedRows.length;
    const rawBuckets = [
      scopedRows.filter((r) => r.progressPercent === 0).length,
      scopedRows.filter((r) => r.progressPercent > 0 && r.progressPercent < 50)
        .length,
      scopedRows.filter((r) => r.progressPercent >= 50 && r.progressPercent < 100)
        .length,
      kpiSummary.completedCount,
      kpiSummary.passedCount,
    ];
    const maxBucket = Math.max(...rawBuckets, 0);
    const barHeights =
      maxBucket > 0
        ? rawBuckets.map((v) =>
            v === 0 ? 18 : Math.max(24, Math.round((v / maxBucket) * 100)),
          )
        : [26, 44, 34, 62, 48];

    // Smooth Mini Sparkline 5 จุดสำหรับจำนวนสอบผ่าน
    const denom = Math.max(1, total);
    const started = scopedRows.filter((r) => r.progressPercent > 0).length;
    const midProgress = scopedRows.filter((r) => r.progressPercent >= 50).length;
    const ratios =
      total > 0 && kpiSummary.passedCount > 0
        ? [
            0.08,
            Math.max(0.14, (started / denom) * 0.5),
            Math.max(0.18, (midProgress / denom) * 0.72),
            Math.max(0.22, (kpiSummary.completedCount / denom) * 0.88),
            Math.max(0.15, kpiSummary.passedCount / denom),
          ]
        : [0.06, 0.08, 0.06, 0.08, 0.06];

    const xs = [3, 15, 28, 41, 53];
    const pts = xs.map((x, i) => ({
      x,
      y: Math.round((34 - Math.min(1, ratios[i]) * 26) * 10) / 10,
    }));
    const linePath = pts.reduce((acc, p, idx) => {
      if (idx === 0) return `M ${p.x},${p.y}`;
      const prev = pts[idx - 1];
      const cx = Math.round(((prev.x + p.x) / 2) * 10) / 10;
      return `${acc} C ${cx},${prev.y} ${cx},${p.y} ${p.x},${p.y}`;
    }, "");
    const areaPath = `${linePath} L ${pts[pts.length - 1].x},38 L ${pts[0].x},38 Z`;

    return {
      hasRows: total > 0,
      barHeights,
      sparkLinePath: linePath,
      sparkAreaPath: areaPath,
      sparkEnd: pts[pts.length - 1],
    };
  }, [scopedRows, kpiSummary]);

  const statusPillCounts = useMemo(() => {
    let completedAll = 0;
    let inProgress = 0;
    let notStarted = 0;
    for (const emp of scopedEmployees) {
      if (emp.overallStatusKey === "completed_all") completedAll++;
      else if (emp.overallStatusKey === "in_progress") inProgress++;
      else notStarted++;
    }
    return {
      all: scopedEmployees.length,
      completed_all: completedAll,
      in_progress: inProgress,
      not_started: notStarted,
    };
  }, [scopedEmployees]);

  // ขั้นที่ 3: นำตัวกรองสถานะภาพรวม (Quick Pills), สถานะสอบ (Dropdown) และ KPI Card Filter มาใช้
  const { filteredEmployees, filteredRows } = useMemo(() => {
    const matchesRowStatus = (row: LearnerReportRow) => {
      if (selectedStatus !== "all" && row.statusKey !== selectedStatus) {
        return false;
      }
      if (kpiFilter === "completed_100" && row.progressPercent < 100) {
        return false;
      }
      if (kpiFilter === "passed" && row.statusKey !== "passed") {
        return false;
      }
      if (kpiFilter === "unpassed" && row.statusKey === "passed") {
        return false;
      }
      return true;
    };

    const nextEmployees: LearnerEmployeeReport[] = [];
    const allowedUserIds = new Set<string>();

    for (const emp of scopedEmployees) {
      if (overallFilter !== "all" && emp.overallStatusKey !== overallFilter) {
        continue;
      }
      if (kpiFilter === "completed_100" && emp.completedCourses === 0) {
        continue;
      }
      if (kpiFilter === "passed" && emp.passedCourses === 0) {
        continue;
      }
      if (
        kpiFilter === "unpassed" &&
        emp.passedCourses >= emp.totalCourses &&
        emp.totalCourses > 0
      ) {
        continue;
      }

      const needRowFilter = selectedStatus !== "all" || kpiFilter !== "all";
      const matchingCourses = needRowFilter
        ? emp.courses.filter(matchesRowStatus)
        : emp.courses;
      if (matchingCourses.length === 0) continue;

      allowedUserIds.add(emp.userId);
      nextEmployees.push(
        needRowFilter ? summarizeEmployeeFromRows(emp, matchingCourses) : emp,
      );
    }

    const nextRows = scopedRows.filter(
      (row) => allowedUserIds.has(row.userId) && matchesRowStatus(row),
    );

    return { filteredEmployees: nextEmployees, filteredRows: nextRows };
  }, [scopedEmployees, scopedRows, overallFilter, selectedStatus, kpiFilter]);

  // ขั้นที่ 4: จัดเรียงข้อมูล (Sorting)
  const sortedEmployees = useMemo(() => {
    if (sortField === "default") return filteredEmployees;
    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filteredEmployees].sort((a, b) => {
      if (sortField === "empId") {
        return (
          dir *
          (a.empId || "").localeCompare(b.empId || "", "th", { numeric: true })
        );
      }
      if (sortField === "fullName") {
        return dir * a.fullName.localeCompare(b.fullName, "th");
      }
      if (sortField === "completedCourses") {
        if (a.completedCourses !== b.completedCourses) {
          return dir * (a.completedCourses - b.completedCourses);
        }
        return dir * (a.passedCourses - b.passedCourses);
      }
      if (sortField === "passedCourses") {
        if (a.passedCourses !== b.passedCourses) {
          return dir * (a.passedCourses - b.passedCourses);
        }
        return dir * (a.completedCourses - b.completedCourses);
      }
      if (a.averageProgress !== b.averageProgress) {
        return dir * (a.averageProgress - b.averageProgress);
      }
      return a.fullName.localeCompare(b.fullName, "th");
    });
  }, [filteredEmployees, sortField, sortDirection]);

  const sortedRows = useMemo(() => {
    if (sortField === "default") return filteredRows;
    const dir = sortDirection === "asc" ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      if (sortField === "empId") {
        return (
          dir *
          (a.empId || "").localeCompare(b.empId || "", "th", { numeric: true })
        );
      }
      if (sortField === "fullName") {
        const cmp = dir * a.fullName.localeCompare(b.fullName, "th");
        return cmp !== 0 ? cmp : a.courseTitle.localeCompare(b.courseTitle, "th");
      }
      if (sortField === "passedCourses") {
        const aPass = a.statusKey === "passed" ? 1 : 0;
        const bPass = b.statusKey === "passed" ? 1 : 0;
        if (aPass !== bPass) return dir * (aPass - bPass);
        return dir * (a.progressPercent - b.progressPercent);
      }
      if (a.progressPercent !== b.progressPercent) {
        return dir * (a.progressPercent - b.progressPercent);
      }
      return a.fullName.localeCompare(b.fullName, "th");
    });
  }, [filteredRows, sortField, sortDirection]);

  // การเลือกแถวพนักงาน (Checkbox Multi-select)
  const visibleUserIds = useMemo(() => {
    if (viewMode === "employee") {
      return sortedEmployees.map((e) => e.userId);
    }
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const r of sortedRows) {
      if (!seen.has(r.userId)) {
        seen.add(r.userId);
        ids.push(r.userId);
      }
    }
    return ids;
  }, [viewMode, sortedEmployees, sortedRows]);

  const selectedEmployeesList = useMemo(
    () => sortedEmployees.filter((e) => Boolean(selectedUserIds[e.userId])),
    [sortedEmployees, selectedUserIds],
  );

  const selectedRowsList = useMemo(
    () => sortedRows.filter((r) => Boolean(selectedUserIds[r.userId])),
    [sortedRows, selectedUserIds],
  );

  const selectedVisibleCount = useMemo(
    () => visibleUserIds.filter((uid) => Boolean(selectedUserIds[uid])).length,
    [visibleUserIds, selectedUserIds],
  );

  const isAllVisibleSelected =
    visibleUserIds.length > 0 && selectedVisibleCount === visibleUserIds.length;
  const isPartiallySelected =
    selectedVisibleCount > 0 && selectedVisibleCount < visibleUserIds.length;

  const toggleSelectUser = useCallback((userId: string) => {
    setSelectedUserIds((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }));
  }, []);

  const toggleSelectAllVisible = useCallback(() => {
    setSelectedUserIds((prev) => {
      const next = { ...prev };
      const shouldSelect = !isAllVisibleSelected;
      for (const uid of visibleUserIds) {
        if (shouldSelect) {
          next[uid] = true;
        } else {
          delete next[uid];
        }
      }
      return next;
    });
  }, [isAllVisibleSelected, visibleUserIds]);

  const clearSelection = useCallback(() => {
    setSelectedUserIds({});
  }, []);

  const toggleSort = useCallback(
    (field: Exclude<ReportSortField, "default">) => {
      if (sortField === field) {
        setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortField(field);
        setSortDirection(
          field === "empId" || field === "fullName" ? "asc" : "desc",
        );
      }
    },
    [sortField],
  );

  const renderSortIcon = (field: Exclude<ReportSortField, "default">) => {
    if (sortField !== field) {
      return <ArrowUpDown size={13} className="text-gray-400 shrink-0" />;
    }
    return sortDirection === "asc" ? (
      <ArrowUp size={13} className="text-emerald-700 shrink-0" />
    ) : (
      <ArrowDown size={13} className="text-emerald-700 shrink-0" />
    );
  };

  // KPI Click Handlers
  const handleSelectKpi = (target: KpiFilterKey) => {
    if (target === "all") {
      setKpiFilter("all");
      setOverallFilter("all");
      setSelectedStatus("all");
      return;
    }
    if (kpiFilter === target) {
      setKpiFilter("all");
      if (target === "passed") setSelectedStatus("all");
      return;
    }
    setKpiFilter(target);
    setOverallFilter("all");
    setSelectedStatus(target === "passed" ? "passed" : "all");
  };

  const handleSelectOverallPill = (pill: OverallStatusFilter) => {
    setOverallFilter(pill);
    setKpiFilter("all");
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCourseId !== "all" ||
    selectedDepartment !== "all" ||
    selectedStatus !== "all" ||
    overallFilter !== "all" ||
    kpiFilter !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setDebouncedSearch("");
    setSelectedCourseId("all");
    setSelectedDepartment("all");
    setSelectedStatus("all");
    setOverallFilter("all");
    setKpiFilter("all");
  };

  const toggleExpandEmployee = useCallback((userId: string) => {
    setExpandedUserIds((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }));
  }, []);

  const allExpanded =
    sortedEmployees.length > 0 &&
    sortedEmployees.every((e) => Boolean(expandedUserIds[e.userId]));

  const toggleExpandAll = useCallback(() => {
    if (allExpanded) {
      setExpandedUserIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const emp of sortedEmployees) {
        next[emp.userId] = true;
      }
      setExpandedUserIds(next);
    }
  }, [allExpanded, sortedEmployees]);

  // ส่งออก Excel แบบ 2 ชีต (ทั้งหมด / เฉพาะที่กรอง / เฉพาะที่เลือก)
  const handleExportExcel = useCallback(
    async (scope: "filtered" | "all" | "selected") => {
      const targetEmployees =
        scope === "all"
          ? allEmployees
          : scope === "selected"
            ? selectedEmployeesList
            : sortedEmployees;
      const targetRows =
        scope === "all"
          ? allRows
          : scope === "selected"
            ? selectedRowsList
            : sortedRows;

      if ((targetEmployees.length === 0 && targetRows.length === 0) || exporting) {
        return;
      }

      setExportMenuOpen(false);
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

        // ล็อกคอลัมน์รหัสพนักงาน (ID EMP) และรหัสบริษัทให้เป็น Text เสมอ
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

        // ชีตที่ 1: สรุปรายบุคคล
        const summaryRows = buildEmployeeSummaryExcelRows(targetEmployees);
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

        // ชีตที่ 2: ข้อมูลดิบ_รายคอร์ส
        const rawRows = buildRawCourseExcelRows(targetRows);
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
        const suffix =
          scope === "selected"
            ? "_เลือกเฉพาะกลุ่ม"
            : scope === "filtered" && hasActiveFilters
              ? "_กรองข้อมูล"
              : "";
        const filename = `รายงานผู้เรียน_${safeCompany}${suffix}_${yyyy}-${mm}-${dd}.xlsx`;

        XLSX.writeFile(workbook, filename);
        showToast(
          "success",
          `ดาวน์โหลดไฟล์ Excel (${targetEmployees.length} คน) เรียบร้อยแล้ว`,
        );
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "ไม่สามารถส่งออกไฟล์ Excel ได้ กรุณาลองใหม่อีกครั้ง",
        );
      } finally {
        setExporting(false);
      }
    },
    [
      allEmployees,
      allRows,
      sortedEmployees,
      sortedRows,
      selectedEmployeesList,
      selectedRowsList,
      exporting,
      strictCompanyCode,
      hasActiveFilters,
      showToast,
    ],
  );

  // ส่งออก CSV (UTF-8 BOM รองรับภาษาไทยใน Excel / Google Sheets)
  const handleExportCsv = useCallback(
    (scope: "active" | "selected") => {
      const targetEmployees =
        scope === "selected" ? selectedEmployeesList : sortedEmployees;
      const targetRows =
        scope === "selected" ? selectedRowsList : sortedRows;

      if (
        (viewMode === "employee" && targetEmployees.length === 0) ||
        (viewMode === "course" && targetRows.length === 0)
      ) {
        return;
      }

      setExportMenuOpen(false);
      const csvBody = buildDelimitedReport(
        viewMode,
        targetEmployees,
        targetRows,
        ",",
      );
      const bomCsv = `\uFEFF${csvBody}`;
      const blob = new Blob([bomCsv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const safeCompany =
        strictCompanyCode.replace(/[^A-Z0-9+_-]/g, "") || "AGE";
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const dd = String(now.getDate()).padStart(2, "0");
      const viewLabel = viewMode === "employee" ? "รายบุคคล" : "รายหลักสูตร";
      const suffix = scope === "selected" ? "_เลือกเฉพาะกลุ่ม" : "";
      const link = document.createElement("a");
      link.href = url;
      link.download = `รายงานผู้เรียน_${safeCompany}_${viewLabel}${suffix}_${yyyy}-${mm}-${dd}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast(
        "success",
        `ดาวน์โหลดไฟล์ CSV (${
          viewMode === "employee"
            ? `${targetEmployees.length} คน`
            : `${targetRows.length} รายการ`
        }) เรียบร้อยแล้ว`,
      );
    },
    [
      viewMode,
      sortedEmployees,
      sortedRows,
      selectedEmployeesList,
      selectedRowsList,
      strictCompanyCode,
      showToast,
    ],
  );

  // คัดลอกข้อมูลตารางเป็น TSV เพื่อวางใน Excel / Google Sheets ได้ทันที
  const copyTsvData = useCallback(
    async (
      targetEmployees: LearnerEmployeeReport[],
      targetRows: LearnerReportRow[],
      markMainButton: boolean,
    ) => {
      if (viewMode === "employee" && targetEmployees.length === 0) return;
      if (viewMode === "course" && targetRows.length === 0) return;

      const tsvContent = buildDelimitedReport(
        viewMode,
        targetEmployees,
        targetRows,
        "\t",
      );
      const ok = await copyTextToClipboard(tsvContent);
      if (!ok) {
        showToast("error", "ไม่สามารถคัดลอกข้อมูลได้ กรุณาลองใหม่อีกครั้ง");
        return;
      }

      if (markMainButton) {
        setCopiedTsv(true);
        window.setTimeout(() => setCopiedTsv(false), 2000);
      }
      const countText =
        viewMode === "employee"
          ? `${targetEmployees.length} คน`
          : `${targetRows.length} รายการ`;
      showToast(
        "success",
        `คัดลอกแล้ว ${countText} (กด Ctrl+V วางลง Excel / Sheets ได้ทันที)`,
      );
    },
    [viewMode, showToast],
  );

  const handleCopyTsv = useCallback(async () => {
    await copyTsvData(sortedEmployees, sortedRows, true);
  }, [copyTsvData, sortedEmployees, sortedRows]);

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
    ...(hasAnyAdminPermission(user)
      ? [
          [
            "admin",
            Settings,
            isAdmin ? "จัดการระบบ" : "จัดการหลักสูตรและผู้เรียน",
          ] as NavItem,
        ]
      : []),
  ];

  function handleNavigate(v: View) {
    if (v === "profile") {
      setProfileModalOpen(true);
      setIsMobileSidebarOpen(false);
      return;
    }
    setIsMobileSidebarOpen(false);
    if (v === "admin") {
      router.push("/admin/courses");
      return;
    }
    router.push(v === "dashboard" ? "/" : `/?view=${v}`);
  }

  const renderDepartmentBadge = (department?: string) => {
    const clean = (department || "").trim();
    if (!clean) return null;
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-semibold shrink-0 max-w-[140px] truncate">
        {clean}
      </span>
    );
  };

  const renderTestStatusBadge = (row: LearnerReportRow) => {
    if (row.statusKey === "passed") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <span>ผ่าน</span>
        </span>
      );
    }
    if (row.statusKey === "failed") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200/80 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
          <span>ไม่ผ่าน</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
        <span>ยังไม่สอบ</span>
      </span>
    );
  };

  const renderEmployeeOverallBadge = (emp: LearnerEmployeeReport) => {
    if (emp.overallStatusKey === "completed_all") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <span>ครบทั้งหมด</span>
        </span>
      );
    }
    if (emp.overallStatusKey === "in_progress") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
          <span>กำลังเรียน</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
        <span>ยังไม่เริ่ม</span>
      </span>
    );
  };

  const renderCheckbox = (
    checked: boolean,
    onToggle: () => void,
    label: string,
    indeterminate = false,
  ) => (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`w-4 h-4 rounded !border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
        checked || indeterminate
          ? "bg-emerald-700 !border-emerald-700 text-white shadow-2xs"
          : "bg-white !border-slate-300 hover:!border-emerald-500 text-transparent"
      }`}
    >
      {indeterminate ? (
        <Minus size={11} strokeWidth={3} />
      ) : checked ? (
        <Check size={11} strokeWidth={3} />
      ) : null}
    </button>
  );

  const isAllKpiActive =
    kpiFilter === "all" && overallFilter === "all" && selectedStatus === "all";
  const isCompletedKpiActive = kpiFilter === "completed_100";
  const isPassedKpiActive =
    kpiFilter === "passed" || selectedStatus === "passed";
  const isUnpassedKpiActive = kpiFilter === "unpassed";

  const hasVisibleRows =
    viewMode === "employee" ? sortedEmployees.length > 0 : sortedRows.length > 0;
  const completedSharePercent =
    kpiSummary.totalLearners > 0
      ? Math.round((kpiSummary.completedCount / kpiSummary.totalLearners) * 100)
      : 0;
  const hasSelectedRows =
    viewMode === "employee"
      ? selectedEmployeesList.length > 0
      : selectedRowsList.length > 0;

  return (
    <div className="app">
      <Sidebar
        user={user}
        view="admin"
        nav={nav}
        editor={null}
        mobile={isMobileSidebarOpen}
        setMobile={setIsMobileSidebarOpen}
        navigate={handleNavigate}
        openCreateCourseModal={() => router.push("/admin/courses?create=1")}
        onLogout={handleLogout}
        openProfileModal={() => setProfileModalOpen(true)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      <main
        className={`workspace transition-all duration-300 ease-in-out pt-[65px] min-[761px]:pt-[76px] ${
          isSidebarCollapsed ? "collapsed lg:ml-20" : "lg:ml-64"
        }`}
      >
        <Navbar
          user={user}
          view="admin"
          nav={nav}
          selected={null}
          mobile={isMobileSidebarOpen}
          setMobile={setIsMobileSidebarOpen}
          demo={demo}
          fallback={fallback}
          navigate={handleNavigate}
          openProfileModal={() => setProfileModalOpen(true)}
          onLogout={handleLogout}
          isCollapsed={isSidebarCollapsed}
        />

        {/* Minimal Floating Toast มุมขวาบน */}
        {toast && (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`fixed top-20 right-4 sm:right-6 z-50 max-w-sm bg-white rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-medium text-slate-800 border transition-all ${
              toast.type === "success"
                ? "border-emerald-200 shadow-lg shadow-emerald-900/5"
                : "border-rose-200 shadow-lg shadow-rose-900/5"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="text-emerald-600 w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="text-rose-600 w-4 h-4 shrink-0" />
            )}
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="ml-1 p-0.5 bg-transparent text-slate-400 hover:text-slate-600 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
            >
              <X size={14} />
            </button>
          </div>
        )}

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

        <div className="content max-w-7xl mx-auto space-y-4 !pt-3 !pb-6 sm:!pt-4">
          {!canAccessReports ? (
            <AccessDeniedState featureName="ดูรายงานผู้เรียน & Export Excel" />
          ) : (
            <>
              {/* =================================================================
                  1. Executive Banner Header (คลีน พรีเมียม และนำข้อมูลไปใช้ต่อได้ทันที)
                 ================================================================= */}
              <div className="mt-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-3 shadow-sm flex items-center justify-center shrink-0">
                    <BarChart3 size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="!m-0 !mt-0 text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                        รายงานผลการเรียนและแบบทดสอบ
                      </h1>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-700">
                        <Building2 size={12} className="shrink-0" />
                        <span>
                          {companyInfo.shortName || strictCompanyCode} ({strictCompanyCode})
                        </span>
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-xs sm:text-sm text-slate-500">
                      ติดตามความคืบหน้าและผลสอบรายบุคคลหรือรายหลักสูตร พร้อมส่งออก Excel, CSV หรือคัดลอกลงตารางได้ทันที
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadReports()}
                    disabled={loading}
                    className="w-10 h-10 rounded-xl !border !border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                    title="รีเฟรชข้อมูลรายงาน"
                    aria-label="รีเฟรชข้อมูลรายงาน"
                  >
                    <RefreshCw
                      size={16}
                      className={loading ? "animate-spin text-emerald-600" : ""}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyTsv()}
                    disabled={loading || !hasVisibleRows}
                    className={`h-10 inline-flex items-center gap-1.5 px-3.5 rounded-xl !border text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      copiedTsv
                        ? "bg-emerald-50 text-emerald-700 !border-emerald-200"
                        : "bg-white hover:bg-slate-50 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed text-slate-700 !border-slate-200"
                    }`}
                    title="คัดลอกตารางที่แสดงอยู่เป็น TSV เพื่อนำไปวาง (Ctrl+V) ใน Excel หรือ Google Sheets"
                  >
                    {copiedTsv ? (
                      <Check size={15} className="text-emerald-600 shrink-0" />
                    ) : (
                      <Copy size={15} className="text-slate-500 shrink-0" />
                    )}
                    <span>{copiedTsv ? "คัดลอกแล้ว" : "คัดลอกตาราง"}</span>
                  </button>

                  <div className="relative" ref={exportMenuRef}>
                    <button
                      type="button"
                      onClick={() => setExportMenuOpen((prev) => !prev)}
                      disabled={
                        loading ||
                        exporting ||
                        (allEmployees.length === 0 && allRows.length === 0)
                      }
                      aria-expanded={exportMenuOpen}
                      aria-haspopup="menu"
                      className="h-10 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white rounded-xl px-4 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                      title="เลือกส่งออกรายงาน Excel 2 ชีต หรือ CSV UTF-8"
                    >
                      <Download size={15} className="shrink-0" />
                      <span>
                        {exporting ? "กำลังสร้างไฟล์..." : "ส่งออกข้อมูล"}
                      </span>
                      <ChevronDown
                        size={14}
                        className={`shrink-0 transition-transform duration-200 ${
                          exportMenuOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {exportMenuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-slate-200 shadow-xl shadow-slate-900/10 p-1.5 z-30"
                      >
                        <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          เลือกรูปแบบและขอบเขตการส่งออก
                        </div>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void handleExportExcel("all")}
                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-emerald-50/80 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <FileSpreadsheet
                              size={15}
                              className="text-emerald-700 shrink-0"
                            />
                            <span className="truncate">
                              ดาวน์โหลด Excel (.xlsx) — 2 ชีต (สรุป + ข้อมูลดิบ Pivot)
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold shrink-0">
                            {allEmployees.length} คน
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() =>
                            void handleExportExcel(
                              hasSelectedRows ? "selected" : "filtered",
                            )
                          }
                          disabled={
                            hasSelectedRows
                              ? false
                              : sortedEmployees.length === 0 &&
                                sortedRows.length === 0
                          }
                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-emerald-50/80 disabled:opacity-45 disabled:hover:bg-transparent flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Filter
                              size={14}
                              className="text-teal-700 shrink-0"
                            />
                            <span className="truncate">
                              ดาวน์โหลดเฉพาะที่กรอง/เลือกอยู่ (.xlsx)
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                            {hasSelectedRows
                              ? `เลือก ${selectedVisibleCount} คน`
                              : `${sortedEmployees.length} คน`}
                          </span>
                        </button>

                        <div className="my-1 border-t border-slate-100" />

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() =>
                            handleExportCsv(
                              hasSelectedRows ? "selected" : "active",
                            )
                          }
                          disabled={!hasVisibleRows}
                          className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-slate-50 disabled:opacity-45 disabled:hover:bg-transparent flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <FileText
                              size={15}
                              className="text-slate-500 shrink-0"
                            />
                            <span className="truncate">
                              ดาวน์โหลด CSV (UTF-8 รองรับภาษาไทย)
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold shrink-0">
                            {viewMode === "employee"
                              ? `${hasSelectedRows ? selectedEmployeesList.length : sortedEmployees.length} คน`
                              : `${hasSelectedRows ? selectedRowsList.length : sortedRows.length} แถว`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* =================================================================
                  2. การ์ดสถิติ KPI 4 ใบแบบกระชับพร้อม Mini Charts (กดกรองตารางได้ทันที)
                 ================================================================= */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {/* KPI 1: ผู้เรียนทั้งหมด + Mini Bar Chart (Indigo) */}
                <button
                  type="button"
                  onClick={() => handleSelectKpi("all")}
                  aria-pressed={isAllKpiActive}
                  className={`text-left bg-white rounded-2xl !border p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer relative overflow-hidden ${
                    isAllKpiActive
                      ? "ring-2 ring-emerald-500 !border-emerald-500"
                      : "!border-slate-200/80"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1 w-full absolute top-0 left-0 bg-gradient-to-r from-slate-600 to-indigo-600"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-xs font-medium text-slate-500 truncate">
                        ผู้เรียนทั้งหมด
                      </p>
                      <div className="flex items-baseline gap-1 mt-1">
                        <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums leading-tight">
                          {kpiSummary.uniqueLearners.toLocaleString("th-TH")}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          คน
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[11px] text-slate-400 truncate">
                        {kpiSummary.totalLearners.toLocaleString("th-TH")} รายการลงทะเบียน
                      </p>
                    </div>

                    <div
                      aria-hidden="true"
                      className="w-14 h-10 shrink-0 flex items-center justify-center rounded-xl bg-indigo-50/70 px-1.5"
                    >
                      <svg
                        viewBox="0 0 56 40"
                        className="w-full h-full overflow-visible"
                      >
                        {kpiMiniCharts.barHeights.map((pct, idx) => {
                          const barH = Math.round((pct / 100) * 30);
                          const x = 3 + idx * 10.5;
                          const y = 35 - barH;
                          const fills = [
                            "#c7d2fe",
                            "#a5b4fc",
                            "#818cf8",
                            "#6366f1",
                            "#4f46e5",
                          ];
                          return (
                            <rect
                              key={idx}
                              x={x}
                              y={y}
                              width="7.5"
                              height={barH}
                              rx="2.5"
                              fill={fills[idx]}
                              opacity={kpiMiniCharts.hasRows ? 1 : 0.4}
                            />
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                </button>

                {/* KPI 2: เรียนจบ 100% + Mini Circular Progress Ring (Emerald) */}
                <button
                  type="button"
                  onClick={() => handleSelectKpi("completed_100")}
                  aria-pressed={isCompletedKpiActive}
                  className={`text-left bg-white rounded-2xl !border p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer relative overflow-hidden ${
                    isCompletedKpiActive
                      ? "ring-2 ring-emerald-500 !border-emerald-500"
                      : "!border-slate-200/80"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1 w-full absolute top-0 left-0 bg-gradient-to-r from-emerald-500 to-emerald-600"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-xs font-medium text-slate-500 truncate">
                        เรียนจบ 100%
                      </p>
                      <div className="flex items-baseline gap-1 mt-1">
                        <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums leading-tight">
                          {kpiSummary.completedCount.toLocaleString("th-TH")}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          คอร์ส
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[11px] text-slate-400 truncate">
                        {isCompletedKpiActive
                          ? "กำลังกรองที่จบ 100%"
                          : `คิดเป็น ${completedSharePercent}% ของทั้งหมด`}
                      </p>
                    </div>

                    <div
                      aria-hidden="true"
                      className="relative w-12 h-12 shrink-0 flex items-center justify-center"
                    >
                      <svg viewBox="0 0 48 48" className="w-12 h-12 -rotate-90">
                        <circle
                          cx="24"
                          cy="24"
                          r="18.5"
                          fill="none"
                          stroke="#d1fae5"
                          strokeWidth="5"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r="18.5"
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={116.24}
                          strokeDashoffset={
                            116.24 -
                            (Math.min(100, Math.max(0, completedSharePercent)) /
                              100) *
                              116.24
                          }
                          opacity={completedSharePercent > 0 ? 1 : 0}
                          className="transition-all duration-500"
                        />
                      </svg>
                      <span className="absolute text-[10px] font-bold text-emerald-700 tabular-nums leading-none">
                        {completedSharePercent}%
                      </span>
                    </div>
                  </div>
                </button>

                {/* KPI 3: สอบผ่านแล้ว + Mini Sparkline Area (Teal) */}
                <button
                  type="button"
                  onClick={() => handleSelectKpi("passed")}
                  aria-pressed={isPassedKpiActive}
                  className={`text-left bg-white rounded-2xl !border p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer relative overflow-hidden ${
                    isPassedKpiActive
                      ? "ring-2 ring-emerald-500 !border-emerald-500"
                      : "!border-slate-200/80"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1 w-full absolute top-0 left-0 bg-gradient-to-r from-teal-500 to-cyan-600"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-xs font-medium text-slate-500 truncate">
                        สอบผ่านแล้ว
                      </p>
                      <div className="flex items-baseline gap-1 mt-1">
                        <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums leading-tight">
                          {kpiSummary.passedCount.toLocaleString("th-TH")}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">
                          คอร์ส
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[11px] text-slate-400 truncate">
                        {isPassedKpiActive
                          ? "กำลังแสดงผู้สอบผ่าน"
                          : "คลิกเพื่อกรองผู้สอบผ่าน"}
                      </p>
                    </div>

                    <div
                      aria-hidden="true"
                      className="w-14 h-10 shrink-0 flex items-center justify-center rounded-xl bg-teal-50/70 px-1"
                    >
                      <svg
                        viewBox="0 0 56 40"
                        className="w-full h-full overflow-visible"
                      >
                        <defs>
                          <linearGradient
                            id="kpiPassedSparkGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#14b8a6"
                              stopOpacity="0.32"
                            />
                            <stop
                              offset="100%"
                              stopColor="#14b8a6"
                              stopOpacity="0"
                            />
                          </linearGradient>
                        </defs>
                        <path
                          d={kpiMiniCharts.sparkAreaPath}
                          fill="url(#kpiPassedSparkGrad)"
                        />
                        <path
                          d={kpiMiniCharts.sparkLinePath}
                          fill="none"
                          stroke="#0d9488"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                        <circle
                          cx={kpiMiniCharts.sparkEnd.x}
                          cy={kpiMiniCharts.sparkEnd.y}
                          r="2.6"
                          fill="#0d9488"
                        />
                      </svg>
                    </div>
                  </div>
                </button>

                {/* KPI 4: อัตราการสอบผ่าน (%) + Mini Gauge Ring (Amber) */}
                <button
                  type="button"
                  onClick={() => handleSelectKpi("unpassed")}
                  aria-pressed={isUnpassedKpiActive}
                  className={`text-left bg-white rounded-2xl !border p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer relative overflow-hidden ${
                    isUnpassedKpiActive
                      ? "ring-2 ring-emerald-500 !border-emerald-500"
                      : "!border-slate-200/80"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1 w-full absolute top-0 left-0 bg-gradient-to-r from-amber-500 to-orange-500"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-xs font-medium text-slate-500 truncate">
                        อัตราการสอบผ่าน (%)
                      </p>
                      <div className="flex items-baseline gap-0.5 mt-1">
                        <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums leading-tight">
                          {kpiSummary.passRate}
                        </span>
                        <span className="text-xs font-semibold text-slate-400">
                          %
                        </span>
                      </div>
                      <p className="m-0 mt-1 text-[11px] text-slate-400 truncate">
                        {isUnpassedKpiActive
                          ? "กำลังกรองผู้ยังไม่ผ่าน"
                          : "คลิกติดตามผู้ยังไม่ผ่าน"}
                      </p>
                    </div>

                    <div
                      aria-hidden="true"
                      className="relative w-12 h-12 shrink-0 flex items-center justify-center"
                    >
                      <svg viewBox="0 0 48 48" className="w-12 h-12">
                        <circle
                          cx="24"
                          cy="24"
                          r="18.5"
                          fill="none"
                          stroke="#fef3c7"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray="87.18 116.24"
                          transform="rotate(135 24 24)"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r="18.5"
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={`${(Math.min(100, Math.max(0, kpiSummary.passRate)) / 100) * 87.18} 116.24`}
                          transform="rotate(135 24 24)"
                          opacity={kpiSummary.passRate > 0 ? 1 : 0}
                          className="transition-all duration-500"
                        />
                      </svg>
                      <span className="absolute text-[10px] font-bold text-amber-700 tabular-nums leading-none mt-0.5">
                        {kpiSummary.passRate}%
                      </span>
                    </div>
                  </div>
                </button>
              </div>

              {/* =================================================================
                  3. Unified Data Workspace (Toolbar + Selection Bar + Data Table)
                 ================================================================= */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                {/* แถบ Toolbar ด้านบนสุด */}
                <div className="p-4 border-b border-slate-100 bg-slate-50/60 space-y-3">
                  {/* แถวที่ 1: ค้นหา + เลือกหลักสูตร + เลือกแผนก + ผลสอบ + Segmented View Switcher */}
                  <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                      {/* ช่องค้นหา ID EMP / ชื่อ / อีเมล */}
                      <div className="relative w-full sm:w-64 lg:flex-1 lg:max-w-xs">
                        <Search
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="ค้นหา ID EMP / ชื่อ / อีเมล..."
                          aria-label="ค้นหาด้วย ID EMP ชื่อพนักงาน หรืออีเมล"
                          className="!w-full h-10 !m-0 !pl-9 !pr-8 !py-0 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            aria-label="ล้างคำค้นหา"
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      {/* Dropdown เลือกหลักสูตร */}
                      <div className="relative w-full sm:w-48">
                        <Filter
                          size={13}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <select
                          value={selectedCourseId}
                          onChange={(e) => setSelectedCourseId(e.target.value)}
                          aria-label="กรองตามหลักสูตร"
                          className="!w-full h-10 !m-0 !pl-8 !pr-3 !py-0 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-700 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all cursor-pointer"
                        >
                          <option value="all">
                            ทุกหลักสูตร ({courses.length})
                          </option>
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Dropdown เลือกแผนก (ดึงจากข้อมูลจริง) */}
                      <div className="relative w-full sm:w-44">
                        <Building2
                          size={13}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <select
                          value={selectedDepartment}
                          onChange={(e) => setSelectedDepartment(e.target.value)}
                          aria-label="กรองตามแผนก"
                          className="!w-full h-10 !m-0 !pl-8 !pr-3 !py-0 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-700 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all cursor-pointer"
                        >
                          <option value="all">
                            ทุกแผนก ({departments.length})
                          </option>
                          {departments.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                          {hasUnspecifiedDept && departments.length > 0 && (
                            <option value="__none__">ไม่ระบุแผนก</option>
                          )}
                        </select>
                      </div>

                      {/* Dropdown สถานะผลสอบ */}
                      <div className="w-full sm:w-32">
                        <select
                          value={selectedStatus}
                          onChange={(e) => {
                            const val = e.target.value as LearnerReportStatusFilter;
                            setSelectedStatus(val);
                            setKpiFilter(val === "passed" ? "passed" : "all");
                          }}
                          aria-label="กรองตามสถานะผลสอบ"
                          className="!w-full h-10 !m-0 !px-3 !py-0 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-700 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all cursor-pointer"
                        >
                          <option value="all">ทุกผลสอบ</option>
                          <option value="passed">สอบผ่าน</option>
                          <option value="failed">ไม่ผ่าน</option>
                          <option value="in_progress">ยังไม่สอบ</option>
                        </select>
                      </div>
                    </div>

                    {/* Segmented Control สลับมุมมอง */}
                    <div
                      role="tablist"
                      aria-label="สลับมุมมองตารางรายงาน"
                      className="h-10 grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-auto shrink-0"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === "employee"}
                        onClick={() => setViewMode("employee")}
                        className={
                          viewMode === "employee"
                            ? "bg-white text-emerald-700 shadow-xs rounded-lg h-8 px-3.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                            : "text-slate-600 hover:text-slate-900 rounded-lg h-8 px-3.5 text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                        }
                      >
                        <UserCheck size={14} className="shrink-0" />
                        <span>รายบุคคล</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewMode === "course"}
                        onClick={() => setViewMode("course")}
                        className={
                          viewMode === "course"
                            ? "bg-white text-emerald-700 shadow-xs rounded-lg h-8 px-3.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                            : "text-slate-600 hover:text-slate-900 rounded-lg h-8 px-3.5 text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                        }
                      >
                        <ListChecks size={14} className="shrink-0" />
                        <span>รายหลักสูตร</span>
                      </button>
                    </div>
                  </div>

                  {/* แถวที่ 2: Quick Filter สถานะแบบ Pill + ตัวเลขจำนวนคนในวงเล็บ + ล้างตัวกรอง */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div
                        role="group"
                        aria-label="กรองสถานะผู้เรียนด่วน"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        {(
                          [
                            { id: "all", label: "ทั้งหมด", count: statusPillCounts.all },
                            {
                              id: "completed_all",
                              label: "เรียนจบแล้ว",
                              count: statusPillCounts.completed_all,
                            },
                            {
                              id: "in_progress",
                              label: "กำลังเรียน",
                              count: statusPillCounts.in_progress,
                            },
                            {
                              id: "not_started",
                              label: "ยังไม่เริ่ม",
                              count: statusPillCounts.not_started,
                            },
                          ] as const
                        ).map((pill) => {
                          const active =
                            overallFilter === pill.id && kpiFilter === "all";
                          return (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() => handleSelectOverallPill(pill.id)}
                              aria-pressed={active}
                              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium !border transition-all cursor-pointer ${
                                active
                                  ? "bg-emerald-700 text-white !border-emerald-700 shadow-2xs"
                                  : "bg-white hover:bg-emerald-50/70 text-slate-600 !border-slate-200 hover:!border-emerald-200"
                              }`}
                            >
                              <span>{pill.label}</span>
                              <span
                                className={`tabular-nums font-semibold ${
                                  active ? "text-emerald-100" : "text-slate-500"
                                }`}
                              >
                                ({pill.count})
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {viewMode === "employee" && sortedEmployees.length > 0 && (
                        <button
                          type="button"
                          onClick={toggleExpandAll}
                          className="hidden sm:inline-flex items-center text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline underline-offset-2 cursor-pointer ml-2"
                        >
                          {allExpanded ? "ซ่อนรายการ" : "แสดงข้อมูลทั้งหมด"}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      <select
                        value={
                          sortField === "default"
                            ? "default"
                            : `${sortField}:${sortDirection}`
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "default") {
                            setSortField("default");
                            return;
                          }
                          const [f, d] = val.split(":") as [
                            Exclude<ReportSortField, "default">,
                            SortDirection,
                          ];
                          setSortField(f);
                          setSortDirection(d);
                        }}
                        aria-label="เรียงลำดับข้อมูล"
                        className="md:hidden h-8 !m-0 !px-2.5 !py-0 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700"
                      >
                        <option value="default">เรียง: ล่าสุด</option>
                        <option value="empId:asc">ID EMP (น้อย→มาก)</option>
                        <option value="empId:desc">ID EMP (มาก→น้อย)</option>
                        <option value="fullName:asc">ชื่อ (ก→ฮ)</option>
                        <option value="completedCourses:desc">เรียนจบมากสุด</option>
                        <option value="passedCourses:desc">สอบผ่านมากสุด</option>
                        <option value="averageProgress:desc">คืบหน้ามาก→น้อย</option>
                        <option value="averageProgress:asc">คืบหน้าน้อย→มาก</option>
                      </select>

                      <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                        แสดง{" "}
                        <strong className="text-slate-700">
                          {viewMode === "employee"
                            ? `${sortedEmployees.length} คน`
                            : `${sortedRows.length} รายการ`}
                        </strong>
                      </span>

                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 !border !border-rose-200/80 text-xs font-medium transition-colors cursor-pointer shrink-0"
                        >
                          <RotateCcw size={12} />
                          <span>ล้างตัวกรอง</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* แถบ Inline Action Bar เมื่อติ๊กเลือกพนักงานเฉพาะกลุ่ม */}
                {selectedVisibleCount > 0 && (
                  <div
                    role="region"
                    aria-label="คำสั่งสำหรับผู้เรียนที่เลือก"
                    className="px-4 py-2.5 bg-emerald-50/95 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-900">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                      <span>
                        เลือกอยู่{" "}
                        <strong className="tabular-nums">
                          {selectedVisibleCount}
                        </strong>{" "}
                        คน
                      </span>
                      <span className="text-xs font-normal text-emerald-700">
                        ({selectedRowsList.length} รายการคอร์ส)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void copyTsvData(
                            selectedEmployeesList,
                            selectedRowsList,
                            false,
                          )
                        }
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-emerald-100/60 text-emerald-800 !border !border-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Copy size={13} className="shrink-0" />
                        <span>คัดลอกที่เลือก</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleExportExcel("selected")}
                        disabled={exporting}
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet size={13} className="shrink-0" />
                        <span>ส่งออกที่เลือก</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportCsv("selected")}
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-700 !border !border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileText size={13} className="shrink-0" />
                        <span>CSV ที่เลือก</span>
                      </button>

                      <button
                        type="button"
                        onClick={clearSelection}
                        aria-label="ยกเลิกการเลือกทั้งหมด"
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-200/60 transition-colors cursor-pointer"
                        title="ยกเลิกการเลือกทั้งหมด"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                )}

                {/* ส่วนเนื้อหาตาราง */}
                {loading ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-14 rounded-xl bg-slate-100/80 animate-pulse"
                      />
                    ))}
                  </div>
                ) : !hasVisibleRows ? (
                  <div className="py-16 px-6 text-center flex flex-col items-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-400 flex items-center justify-center mb-3">
                      <AlertCircle size={24} />
                    </div>
                    <h3 className="m-0 text-sm sm:text-base font-semibold text-slate-800">
                      ไม่พบข้อมูลรายงานผู้เรียน
                    </h3>
                    <p className="m-0 mt-1 text-xs sm:text-sm text-slate-500 max-w-md">
                      {hasActiveFilters
                        ? "ไม่พบรายการที่ตรงกับคำค้นหาหรือตัวกรองที่เลือก ลองปรับเงื่อนไขใหม่อีกครั้ง"
                        : `ยังไม่มีข้อมูลผู้เรียนหรือหลักสูตรในบริษัท ${companyInfo.shortName || strictCompanyCode} (${strictCompanyCode})`}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-4 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        ล้างตัวกรองทั้งหมด
                      </button>
                    )}
                  </div>
                ) : viewMode === "employee" ? (
                  /* ===============================================================
                     มุมมองที่ 1: รายบุคคล (Desktop Table + Mobile Cards)
                     =============================================================== */
                  <>
                    {/* Desktop Employee Grouped Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200/80">
                            <th className="!py-3 !pl-4 !pr-2 w-10">
                              {renderCheckbox(
                                isAllVisibleSelected,
                                toggleSelectAllVisible,
                                "เลือกผู้เรียนทั้งหมดในหน้านี้",
                                isPartiallySelected,
                              )}
                            </th>
                            <th
                              className="!py-3 !px-2 w-9"
                              aria-label="แสดงหรือซ่อนรายละเอียด"
                            />
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort("empId")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>ID EMP</span>
                                {renderSortIcon("empId")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider">
                              <button
                                type="button"
                                onClick={() => toggleSort("fullName")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>ชื่อ-นามสกุล</span>
                                {renderSortIcon("fullName")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort("completedCourses")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>เรียนจบแล้ว</span>
                                {renderSortIcon("completedCourses")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort("passedCourses")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>สอบผ่านแล้ว</span>
                                {renderSortIcon("passedCourses")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort("averageProgress")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>ความคืบหน้าเฉลี่ย (%)</span>
                                {renderSortIcon("averageProgress")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              สถานะภาพรวม
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {sortedEmployees.map((emp) => {
                            const isExpanded = Boolean(expandedUserIds[emp.userId]);
                            const isSelected = Boolean(selectedUserIds[emp.userId]);
                            return (
                              <Fragment key={emp.userId}>
                                <tr
                                  onClick={() => toggleExpandEmployee(emp.userId)}
                                  className={`cursor-pointer transition-colors ${
                                    isSelected
                                      ? "bg-emerald-50/70 hover:bg-emerald-50"
                                      : isExpanded
                                        ? "bg-emerald-50/40"
                                        : "hover:bg-emerald-50/40"
                                  }`}
                                >
                                  <td
                                    className="!py-3 !pl-4 !pr-2 align-middle"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {renderCheckbox(
                                      isSelected,
                                      () => toggleSelectUser(emp.userId),
                                      `เลือก ${emp.fullName}`,
                                    )}
                                  </td>

                                  <td className="!py-3 !px-2 align-middle">
                                    <span
                                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                                        isExpanded
                                          ? "bg-emerald-700 text-white"
                                          : "bg-slate-100 text-slate-500"
                                      }`}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown size={14} />
                                      ) : (
                                        <ChevronRight size={14} />
                                      )}
                                    </span>
                                  </td>

                                  <td className="!py-3 !px-3 whitespace-nowrap align-middle">
                                    <span className="inline-block font-mono text-xs font-semibold bg-slate-100 text-slate-700 px-2 py-1 rounded-md">
                                      {emp.empId}
                                    </span>
                                  </td>

                                  <td className="!py-3 !px-3 align-middle">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <UserAvatar
                                        src={emp.avatarUrl}
                                        name={emp.fullName}
                                        initialsLength={1}
                                        className="w-8 h-8 bg-emerald-100/80 text-emerald-800 text-xs font-bold"
                                      />
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-semibold text-slate-900 text-sm truncate max-w-[200px]">
                                            {emp.fullName}
                                          </span>
                                          {renderDepartmentBadge(emp.department)}
                                        </div>
                                        <div className="text-[11px] text-slate-400 truncate max-w-[230px] mt-0.5">
                                          {emp.email}
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="!py-3 !px-3 whitespace-nowrap align-middle text-sm">
                                    <span className="font-semibold text-slate-900 tabular-nums">
                                      {emp.completedCourses}/{emp.totalCourses}
                                    </span>{" "}
                                    <span className="text-xs text-slate-400">
                                      หลักสูตร
                                    </span>
                                  </td>

                                  <td className="!py-3 !px-3 whitespace-nowrap align-middle text-sm">
                                    <span
                                      className={`font-semibold tabular-nums ${
                                        emp.passedCourses === emp.totalCourses &&
                                        emp.totalCourses > 0
                                          ? "text-emerald-700"
                                          : "text-slate-900"
                                      }`}
                                    >
                                      {emp.passedCourses}/{emp.totalCourses}
                                    </span>
                                  </td>

                                  <td className="!py-3 !px-3 whitespace-nowrap align-middle">
                                    <div className="flex items-center gap-2.5 w-36">
                                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-all duration-300 ${
                                            emp.averageProgress >= 100
                                              ? "bg-emerald-500"
                                              : emp.averageProgress > 0
                                                ? "bg-amber-500"
                                                : "bg-slate-300"
                                          }`}
                                          style={{
                                            width: `${Math.min(100, Math.max(0, emp.averageProgress))}%`,
                                          }}
                                        />
                                      </div>
                                      <span
                                        className={`text-xs font-semibold tabular-nums w-9 text-right shrink-0 ${
                                          emp.averageProgress >= 100
                                            ? "text-emerald-700"
                                            : "text-slate-700"
                                        }`}
                                      >
                                        {emp.averageProgress}%
                                      </span>
                                    </div>
                                  </td>

                                  <td className="!py-3 !px-3 whitespace-nowrap align-middle">
                                    {renderEmployeeOverallBadge(emp)}
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className="bg-slate-50/80">
                                    <td
                                      colSpan={8}
                                      className="!p-0 border-l-4 border-emerald-500"
                                    >
                                      <div className="px-6 py-4">
                                        <div className="flex items-center justify-between mb-2.5">
                                          <span className="text-xs font-semibold text-slate-700">
                                            รายละเอียดหลักสูตรของ{" "}
                                            <strong className="text-emerald-800">
                                              {emp.fullName}
                                            </strong>{" "}
                                            ({emp.empId}) · {emp.courses.length} หลักสูตร
                                          </span>
                                        </div>
                                        <div className="bg-white rounded-xl border border-slate-200/80 overflow-x-auto shadow-2xs">
                                          <table className="w-full text-left border-collapse">
                                            <thead>
                                              <tr className="bg-slate-50 border-b border-slate-200/70">
                                                <th className="!py-2.5 !px-3 !text-[11px] !font-semibold !text-slate-500 uppercase tracking-wider">
                                                  ชื่อหลักสูตร
                                                </th>
                                                <th className="!py-2.5 !px-3 !text-[11px] !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                                  % ความคืบหน้า
                                                </th>
                                                <th className="!py-2.5 !px-3 !text-[11px] !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                                  คะแนนสอบ (ผลสอบ)
                                                </th>
                                                <th className="!py-2.5 !px-3 !text-[11px] !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                                  วันที่เรียนจบ / อัปเดต
                                                </th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 text-xs">
                                              {emp.courses.map((cRow) => (
                                                <tr
                                                  key={cRow.id}
                                                  className="hover:bg-emerald-50/40 transition-colors"
                                                >
                                                  <td className="!py-2.5 !px-3">
                                                    <div className="font-semibold text-slate-800">
                                                      {cRow.courseTitle}
                                                    </div>
                                                    <span className="text-[10px] text-slate-400">
                                                      {cRow.courseCategory}
                                                    </span>
                                                  </td>
                                                  <td className="!py-2.5 !px-3 whitespace-nowrap">
                                                    <div className="flex items-center gap-2 w-32">
                                                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                                        <div
                                                          className={`h-full rounded-full ${
                                                            cRow.progressPercent >= 100
                                                              ? "bg-emerald-500"
                                                              : cRow.progressPercent > 0
                                                                ? "bg-amber-500"
                                                                : "bg-slate-300"
                                                          }`}
                                                          style={{
                                                            width: `${Math.min(100, Math.max(0, cRow.progressPercent))}%`,
                                                          }}
                                                        />
                                                      </div>
                                                      <span className="font-semibold text-slate-700 tabular-nums w-9 text-right shrink-0">
                                                        {cRow.progressPercent}%
                                                      </span>
                                                    </div>
                                                  </td>
                                                  <td className="!py-2.5 !px-3 whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-2">
                                                      <span className="font-semibold text-slate-800 tabular-nums">
                                                        {cRow.postTestScore}
                                                      </span>
                                                      {renderTestStatusBadge(cRow)}
                                                    </div>
                                                  </td>
                                                  <td className="!py-2.5 !px-3 whitespace-nowrap text-slate-500 tabular-nums">
                                                    {formatThaiDateTime(
                                                      cRow.completedAt ||
                                                        cRow.updatedAt,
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
                    <div className="md:hidden divide-y divide-slate-100">
                      {sortedEmployees.map((emp) => {
                        const isExpanded = Boolean(expandedUserIds[emp.userId]);
                        const isSelected = Boolean(selectedUserIds[emp.userId]);
                        return (
                          <div
                            key={emp.userId}
                            className={`p-4 space-y-2.5 transition-colors ${
                              isSelected ? "bg-emerald-50/50" : ""
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <div className="pt-1">
                                {renderCheckbox(
                                  isSelected,
                                  () => toggleSelectUser(emp.userId),
                                  `เลือก ${emp.fullName}`,
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleExpandEmployee(emp.userId)}
                                className="flex-1 min-w-0 text-left flex items-start justify-between gap-2 cursor-pointer"
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                      isExpanded
                                        ? "bg-emerald-700 text-white"
                                        : "bg-slate-100 text-slate-500"
                                    }`}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown size={14} />
                                    ) : (
                                      <ChevronRight size={14} />
                                    )}
                                  </span>
                                    <UserAvatar
                                      src={emp.avatarUrl}
                                      name={emp.fullName}
                                      initialsLength={1}
                                      className="w-8 h-8 bg-emerald-100/80 text-emerald-800 text-xs font-bold shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold">
                                          {emp.empId}
                                        </span>
                                      <span className="font-semibold text-sm text-slate-900 truncate">
                                        {emp.fullName}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                      {renderDepartmentBadge(emp.department)}
                                      <span className="text-[11px] text-slate-400 truncate">
                                        {emp.email}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                {renderEmployeeOverallBadge(emp)}
                              </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-100 text-center">
                              <div>
                                <span className="block text-[10px] text-slate-400">
                                  เรียนจบแล้ว
                                </span>
                                <strong className="text-xs font-bold text-slate-900 tabular-nums">
                                  {emp.completedCourses}/{emp.totalCourses}
                                </strong>
                              </div>
                              <div className="border-x border-slate-200/70">
                                <span className="block text-[10px] text-slate-400">
                                  สอบผ่านแล้ว
                                </span>
                                <strong className="text-xs font-bold text-emerald-700 tabular-nums">
                                  {emp.passedCourses}/{emp.totalCourses}
                                </strong>
                              </div>
                              <div>
                                <span className="block text-[10px] text-slate-400">
                                  เฉลี่ย
                                </span>
                                <strong className="text-xs font-bold text-slate-900 tabular-nums">
                                  {emp.averageProgress}%
                                </strong>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="space-y-2 pt-1 pl-3 bg-slate-50/80 border-l-4 border-emerald-500 rounded-r-xl p-2.5">
                                {emp.courses.map((cRow) => (
                                  <div
                                    key={cRow.id}
                                    className="p-3 rounded-xl bg-white border border-slate-200/70 space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="text-xs font-semibold text-slate-800 leading-snug">
                                        {cRow.courseTitle}
                                      </span>
                                      {renderTestStatusBadge(cRow)}
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            cRow.progressPercent >= 100
                                              ? "bg-emerald-500"
                                              : cRow.progressPercent > 0
                                                ? "bg-amber-500"
                                                : "bg-slate-300"
                                          }`}
                                          style={{
                                            width: `${Math.min(100, Math.max(0, cRow.progressPercent))}%`,
                                          }}
                                        />
                                      </div>
                                      <span className="text-[11px] font-semibold text-slate-700 tabular-nums w-9 text-right shrink-0">
                                        {cRow.progressPercent}%
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                                      <span>
                                        คะแนนสอบ:{" "}
                                        <strong className="text-slate-800">
                                          {cRow.postTestScore}
                                        </strong>
                                      </span>
                                      <span className="tabular-nums">
                                        {formatThaiDateTime(
                                          cRow.completedAt || cRow.updatedAt,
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
                     มุมมองที่ 2: รายหลักสูตร (Desktop Table + Mobile Cards)
                     =============================================================== */
                  <>
                    {/* Desktop Course-Level Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200/80">
                            <th className="!py-3 !pl-4 !pr-2 w-10">
                              {renderCheckbox(
                                isAllVisibleSelected,
                                toggleSelectAllVisible,
                                "เลือกผู้เรียนทั้งหมดในหน้านี้",
                                isPartiallySelected,
                              )}
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort("empId")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>ID EMP</span>
                                {renderSortIcon("empId")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider">
                              <button
                                type="button"
                                onClick={() => toggleSort("fullName")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>ชื่อผู้เรียน</span>
                                {renderSortIcon("fullName")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider">
                              หลักสูตร
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort("averageProgress")}
                                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                              >
                                <span>ความคืบหน้า (%)</span>
                                {renderSortIcon("averageProgress")}
                              </button>
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              ผลทดสอบ (Test)
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              สถานะ
                            </th>
                            <th className="!py-3 !px-3 !text-xs !font-semibold !text-slate-500 uppercase tracking-wider whitespace-nowrap">
                              วันที่เรียนจบ / อัปเดต
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {sortedRows.map((row) => {
                            const isSelected = Boolean(selectedUserIds[row.userId]);
                            return (
                              <tr
                                key={row.id}
                                className={`transition-colors ${
                                  isSelected
                                    ? "bg-emerald-50/70 hover:bg-emerald-50"
                                    : "hover:bg-emerald-50/40"
                                }`}
                              >
                                <td className="!py-3 !pl-4 !pr-2 align-middle">
                                  {renderCheckbox(
                                    isSelected,
                                    () => toggleSelectUser(row.userId),
                                    `เลือก ${row.fullName}`,
                                  )}
                                </td>
                                <td className="!py-3 !px-3 whitespace-nowrap align-middle">
                                  <span className="inline-block font-mono text-xs font-semibold bg-slate-100 text-slate-700 px-2 py-1 rounded-md">
                                    {row.empId}
                                  </span>
                                </td>
                                <td className="!py-3 !px-3 align-middle">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <UserAvatar
                                      src={row.avatarUrl}
                                      name={row.fullName}
                                      initialsLength={1}
                                      className="w-8 h-8 bg-emerald-100/80 text-emerald-800 text-xs font-bold"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-slate-900 text-sm truncate max-w-[180px]">
                                          {row.fullName}
                                        </span>
                                        {renderDepartmentBadge(row.department)}
                                      </div>
                                      <div className="text-[11px] text-slate-400 truncate max-w-[200px] mt-0.5">
                                        {row.email}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="!py-3 !px-3 align-middle">
                                  <div className="font-medium text-slate-800 text-sm line-clamp-2 max-w-[240px]">
                                    {row.courseTitle}
                                  </div>
                                  <span className="text-[10px] text-slate-400">
                                    {row.courseCategory}
                                  </span>
                                </td>
                                <td className="!py-3 !px-3 whitespace-nowrap align-middle">
                                  <div className="flex items-center gap-2.5 w-36">
                                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          row.progressPercent >= 100
                                            ? "bg-emerald-500"
                                            : row.progressPercent > 0
                                              ? "bg-amber-500"
                                              : "bg-slate-300"
                                        }`}
                                        style={{
                                          width: `${Math.min(100, Math.max(0, row.progressPercent))}%`,
                                        }}
                                      />
                                    </div>
                                    <span
                                      className={`text-xs font-semibold tabular-nums w-9 text-right shrink-0 ${
                                        row.progressPercent >= 100
                                          ? "text-emerald-700"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      {row.progressPercent}%
                                    </span>
                                  </div>
                                </td>
                                <td className="!py-3 !px-3 whitespace-nowrap align-middle text-sm">
                                  <div className="font-semibold text-slate-800 tabular-nums">
                                    {row.postTestScore}
                                  </div>
                                  {row.preTestScore && (
                                    <div className="text-[10px] text-slate-400">
                                      Pre-test: {row.preTestScore}
                                    </div>
                                  )}
                                </td>
                                <td className="!py-3 !px-3 whitespace-nowrap align-middle">
                                  {renderTestStatusBadge(row)}
                                </td>
                                <td className="!py-3 !px-3 whitespace-nowrap align-middle text-xs text-slate-500 tabular-nums">
                                  {formatThaiDateTime(
                                    row.completedAt || row.updatedAt,
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Course-Level Cards */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {sortedRows.map((row) => {
                        const isSelected = Boolean(selectedUserIds[row.userId]);
                        return (
                          <div
                            key={row.id}
                            className={`p-4 space-y-2.5 transition-colors ${
                              isSelected ? "bg-emerald-50/50" : ""
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div className="pt-1.5">
                                  {renderCheckbox(
                                    isSelected,
                                    () => toggleSelectUser(row.userId),
                                    `เลือก ${row.fullName}`,
                                  )}
                                </div>
                                <UserAvatar
                                  src={row.avatarUrl}
                                  name={row.fullName}
                                  initialsLength={1}
                                  className="w-8 h-8 bg-emerald-100/80 text-emerald-800 text-xs font-bold"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-semibold">
                                      {row.empId}
                                    </span>
                                    <span className="font-semibold text-sm text-slate-900 truncate">
                                      {row.fullName}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                    {renderDepartmentBadge(row.department)}
                                    <span className="text-[11px] text-slate-400 truncate">
                                      {row.email}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              {renderTestStatusBadge(row)}
                            </div>

                            <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-2">
                              <div className="text-xs font-semibold text-slate-800 leading-snug">
                                {row.courseTitle}
                              </div>

                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      row.progressPercent >= 100
                                        ? "bg-emerald-500"
                                        : row.progressPercent > 0
                                          ? "bg-amber-500"
                                          : "bg-slate-300"
                                    }`}
                                    style={{
                                      width: `${Math.min(100, Math.max(0, row.progressPercent))}%`,
                                    }}
                                  />
                                </div>
                                <span className="text-[11px] font-semibold text-slate-700 tabular-nums w-9 text-right shrink-0">
                                  {row.progressPercent}%
                                </span>
                              </div>

                              <div className="pt-1.5 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
                                <span>
                                  ผลทดสอบ:{" "}
                                  <strong className="text-slate-800">
                                    {row.postTestScore}
                                  </strong>
                                </span>
                                <span className="tabular-nums">
                                  {formatThaiDateTime(
                                    row.completedAt || row.updatedAt,
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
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
