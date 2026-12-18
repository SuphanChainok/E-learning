"use client";

import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  Fragment,
} from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  Settings,
  Award,
  ShieldCheck,
  Search,
  X,
  Lock,
  Unlock,
  CheckCircle2,
  ArrowRight,
  Building2,
  Users,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Check,
  Loader2,
} from "lucide-react";
import {
  type PublicUser,
  type Role,
  type View,
  ROLE_LABELS,
  getRoleLabel,
  isAdminRole,
  normalizeCompanyCode,
  normalizeRole,
} from "../../../lib/types";
import {
  PERMISSION_FLOW,
  PERMISSION_PRESETS,
  canManagePermissions,
  filterCoursesByAllowedCompanies,
  hasAllCompaniesAccess,
  hasAnyAdminPermission,
  pruneAssignedCoursesForAllowedCompanies,
  sanitizePermissions,
  syncAssignedCoursesForCompanyChange,
  type PermissionFlowItem,
  type PermissionKey,
} from "../../../lib/permissions";
import { CompanyProvider, useCompany } from "../../../lib/company-context";
import Navbar from "../../../components/layout/Navbar";
import Sidebar, { type NavItem } from "../../../components/layout/Sidebar";
import FullScreenLoader from "../../../components/common/FullScreenLoader";
import AccessDeniedState from "../../../components/common/AccessDeniedState";
import ProfileModal from "../../../components/modals/ProfileModal";
import UserAvatar from "../../../components/common/UserAvatar";

interface PermissionCourseItem {
  id: string;
  title: string;
  category: string;
  company: string;
  targetRole?: string;
  lessonsCount: number;
}

const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";

interface PermissionUserRow {
  id: string;
  empId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  avatarSource?: "microsoft" | "custom" | "none";
  role: "admin" | "manager" | "employee";
  company: string;
  department: string;
  jobTitle: string;
  permissions: PermissionKey[];
  allowedCompanies: string[];
  assignedCourses: string[];
}

interface DynamicCompanyOption {
  id: string;
  name: string;
  shortName?: string;
  badge?: string;
  themeColor?: string;
}

interface FloatingToast {
  id: number;
  type: "success" | "error";
  text: string;
}

const PRESET_PILL_LABELS: Record<"learner" | "instructor" | "admin", string> = {
  learner: "ผู้เรียนทั่วไป",
  instructor: "ผู้จัดการเรียน",
  admin: "Admin ทั้งหมด",
};

function sanitizeCompanyList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const item of raw) {
    const code = normalizeCompanyCode(String(item || ""));
    if (code && code !== "ALL") set.add(code);
  }
  return Array.from(set);
}

function detectPresetId(
  perms: PermissionKey[],
): "learner" | "instructor" | "admin" | "custom" {
  const sig = sanitizePermissions(perms).join(",");
  for (const preset of PERMISSION_PRESETS) {
    if (sanitizePermissions(preset.permissions).join(",") === sig) {
      return preset.id;
    }
  }
  return "custom";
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

export default function AdminPermissionsPage() {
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
      <AdminPermissionsContent
        user={user}
        setUser={setUser}
        demo={demo}
        fallback={fallback}
      />
    </CompanyProvider>
  );
}

function AdminPermissionsContent({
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
  const { refreshCompanies } = useCompany();
  const isAllowedToManage = canManagePermissions(user);
  const isAdmin = isAdminRole(user.role);

  // Layout State
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // Dynamic Config + Users + Filters + Pagination
  const [users, setUsers] = useState<PermissionUserRow[]>([]);
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [companies, setCompanies] = useState<DynamicCompanyOption[]>([]);
  const [courses, setCourses] = useState<PermissionCourseItem[]>([]);
  const [permissionFlow, setPermissionFlow] = useState<
    readonly PermissionFlowItem[]
  >(PERMISSION_FLOW);
  const [loading, setLoading] = useState(true);

  // Course Visual Flow Modal State (เก็บ userId เพื่อซิงค์สถานะแบบ Real-time หลัง Optimistic Auto-Save)
  const [courseModalUserId, setCourseModalUserId] = useState<string | null>(
    null,
  );
  const [courseModalSearch, setCourseModalSearch] = useState("");
  const [courseModalCompany, setCourseModalCompany] = useState("ALL");

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Bulk Selection State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkSaving, setBulkSaving] = useState(false);

  // Top-Right Minimal Soft Toast
  const [toast, setToast] = useState<FloatingToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Optimistic Auto-Save Tracking (แยก Sequence ของ permissions, allowedCompanies, assignedCourses)
  const latestDraftPermsRef = useRef<Record<string, PermissionKey[]>>({});
  const lastConfirmedPermsRef = useRef<Record<string, PermissionKey[]>>({});
  const permSeqRef = useRef<Record<string, number>>({});

  const latestDraftCompaniesRef = useRef<Record<string, string[]>>({});
  const lastConfirmedCompaniesRef = useRef<Record<string, string[]>>({});
  const companySeqRef = useRef<Record<string, number>>({});

  const latestDraftCoursesRef = useRef<Record<string, string[]>>({});
  const lastConfirmedCoursesRef = useRef<Record<string, string[]>>({});
  const courseSeqRef = useRef<Record<string, number>>({});

  const showToast = useCallback((type: "success" | "error", text: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), type, text });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Debounce ช่องค้นหา
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 200);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  // รีเซ็ตกลับหน้า 1 เมื่อเปลี่ยนตัวกรอง
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, companyFilter, roleFilter, pageSize]);

  // โหลดรายชื่อผู้ใช้ + บริษัททั้งหมดจาก DB + PERMISSION_FLOW จาก API เดียวแบบ Dynamic 100%
  const loadUsers = useCallback(async () => {
    if (!isAllowedToManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (companyFilter && companyFilter !== "ALL") {
        params.set("company", companyFilter);
      }
      if (roleFilter && roleFilter !== "all") {
        params.set("role", roleFilter);
      }

      const data = await fetchApi(`/api/admin/permissions?${params.toString()}`);

      if (Array.isArray(data.companies) && data.companies.length > 0) {
        setCompanies(
          data.companies.map((c: any) => ({
            id: normalizeCompanyCode(c.id) || c.id,
            name: c.name || c.id,
            shortName: c.shortName || c.name || c.id,
            badge: normalizeCompanyCode(c.badge || c.id) || c.id,
            themeColor: c.themeColor,
          })),
        );
      }

      if (Array.isArray(data.permissionFlow) && data.permissionFlow.length > 0) {
        setPermissionFlow(data.permissionFlow);
      }

      if (Array.isArray(data.courses)) {
        setCourses(data.courses);
      }

      const list: PermissionUserRow[] = Array.isArray(data.users)
        ? data.users.map((u: any) => ({
            ...u,
            permissions: sanitizePermissions(u.permissions),
            allowedCompanies: sanitizeCompanyList(u.allowedCompanies),
            assignedCourses: Array.isArray(u.assignedCourses)
              ? u.assignedCourses.map(String)
              : ["all"],
          }))
        : [];

      setUsers(list);
      setTotalUsersCount(
        typeof data.totalUsers === "number" ? data.totalUsers : list.length,
      );

      const nextDraftPerms: Record<string, PermissionKey[]> = {};
      const nextConfirmedPerms: Record<string, PermissionKey[]> = {};
      const nextDraftComps: Record<string, string[]> = {};
      const nextConfirmedComps: Record<string, string[]> = {};
      const nextDraftCourses: Record<string, string[]> = {};
      const nextConfirmedCourses: Record<string, string[]> = {};
      for (const item of list) {
        nextDraftPerms[item.id] = item.permissions;
        nextConfirmedPerms[item.id] = item.permissions;
        nextDraftComps[item.id] = item.allowedCompanies;
        nextConfirmedComps[item.id] = item.allowedCompanies;
        nextDraftCourses[item.id] = item.assignedCourses;
        nextConfirmedCourses[item.id] = item.assignedCourses;
      }
      latestDraftPermsRef.current = nextDraftPerms;
      lastConfirmedPermsRef.current = nextConfirmedPerms;
      latestDraftCompaniesRef.current = nextDraftComps;
      lastConfirmedCompaniesRef.current = nextConfirmedComps;
      latestDraftCoursesRef.current = nextDraftCourses;
      lastConfirmedCoursesRef.current = nextConfirmedCourses;

      setSelectedIds((prev) =>
        prev.filter((id) => list.some((u) => u.id === id)),
      );
    } catch (e) {
      showToast(
        "error",
        e instanceof Error ? e.message : "ไม่สามารถโหลดรายชื่อผู้ใช้งานได้",
      );
    } finally {
      setLoading(false);
    }
  }, [isAllowedToManage, debouncedSearch, companyFilter, roleFilter, showToast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(users.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedUsers = useMemo(
    () => users.slice(startIndex, startIndex + pageSize),
    [users, startIndex, pageSize],
  );

  const allCompanyIds = useMemo(
    () => companies.map((c) => normalizeCompanyCode(c.id)).filter(Boolean),
    [companies],
  );

  // Optimistic Auto-Save: สิทธิ์เมนู (permissions)
  const commitUserPermissions = useCallback(
    async (targetUser: PermissionUserRow, nextPermissions: PermissionKey[]) => {
      const clean = sanitizePermissions(nextPermissions);
      const userId = targetUser.id;
      const seq = (permSeqRef.current[userId] || 0) + 1;
      permSeqRef.current[userId] = seq;
      latestDraftPermsRef.current[userId] = clean;

      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, permissions: clean } : u)),
      );

      const isSelf =
        userId === user.id ||
        Boolean(
          targetUser.email &&
            user.email &&
            targetUser.email.toLowerCase() === user.email.toLowerCase(),
        );
      if (isSelf) {
        setUser({ ...user, permissions: clean });
      }

      try {
        const res = await fetchApi("/api/admin/permissions", "PATCH", {
          userId,
          permissions: clean,
        });
        const saved = sanitizePermissions(res.permissions ?? clean);

        if (permSeqRef.current[userId] === seq) {
          lastConfirmedPermsRef.current[userId] = saved;
          latestDraftPermsRef.current[userId] = saved;
          setUsers((prev) =>
            prev.map((u) => (u.id === userId ? { ...u, permissions: saved } : u)),
          );
          if (isSelf) {
            setUser({ ...user, permissions: saved });
          }
          showToast("success", `บันทึกสิทธิ์ของ ${targetUser.name} แล้ว`);
        }
      } catch (e) {
        if (permSeqRef.current[userId] === seq) {
          const rollback =
            lastConfirmedPermsRef.current[userId] ?? targetUser.permissions;
          latestDraftPermsRef.current[userId] = rollback;
          setUsers((prev) =>
            prev.map((u) =>
              u.id === userId ? { ...u, permissions: rollback } : u,
            ),
          );
          if (isSelf) {
            setUser({ ...user, permissions: rollback });
          }
          showToast(
            "error",
            `บันทึกสิทธิ์ของ ${targetUser.name} ไม่สำเร็จ: ${
              e instanceof Error ? e.message : "กรุณาลองใหม่"
            }`,
          );
        }
      }
    },
    [user, setUser, showToast],
  );

  const getEligibleCoursesForUser = useCallback(
    (rowUser: Pick<PermissionUserRow, "allowedCompanies">) =>
      filterCoursesByAllowedCompanies(
        courses,
        rowUser.allowedCompanies,
        allCompanyIds,
      ),
    [courses, allCompanyIds],
  );

  // Optimistic Auto-Save แบบ Atomic: อัปเดตทั้ง allowedCompanies + assignedCourses พร้อมกัน
  // (เปิดบริษัท -> Auto-Unlock คอร์สของบริษัทนั้น / ปิดบริษัท -> Auto-Revoke คอร์สของบริษัทนั้น)
  const commitUserCompanies = useCallback(
    async (
      targetUser: PermissionUserRow,
      nextCompanies: string[],
      options?: { unlockAllOnFullCompanies?: boolean },
    ) => {
      const clean = sanitizeCompanyList(nextCompanies);
      const userId = targetUser.id;
      const seq = (companySeqRef.current[userId] || 0) + 1;
      companySeqRef.current[userId] = seq;

      const currentCompanies =
        latestDraftCompaniesRef.current[userId] ?? targetUser.allowedCompanies;
      latestDraftCompaniesRef.current[userId] = clean;

      const currentCourses =
        latestDraftCoursesRef.current[userId] ?? targetUser.assignedCourses;
      const syncedCourses = syncAssignedCoursesForCompanyChange({
        prevAllowedCompanies: currentCompanies,
        nextAllowedCompanies: clean,
        prevAssignedCourses: currentCourses,
        allCourses: courses,
        allCompanyIds,
        unlockAllOnFullCompanies: options?.unlockAllOnFullCompanies,
      });
      const coursesChanged =
        syncedCourses.length !== currentCourses.length ||
        syncedCourses.some((id, idx) => currentCourses[idx] !== id);

      const courseSeq = (courseSeqRef.current[userId] || 0) + 1;
      courseSeqRef.current[userId] = courseSeq;
      latestDraftCoursesRef.current[userId] = syncedCourses;

      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                allowedCompanies: clean,
                assignedCourses: syncedCourses,
              }
            : u,
        ),
      );

      const isSelf =
        userId === user.id ||
        Boolean(
          targetUser.email &&
            user.email &&
            targetUser.email.toLowerCase() === user.email.toLowerCase(),
        );
      if (isSelf) {
        setUser({
          ...user,
          allowedCompanies: clean,
          assignedCourses: syncedCourses,
        });
      }

      try {
        const res = await fetchApi("/api/admin/permissions", "PATCH", {
          userId,
          allowedCompanies: clean,
          assignedCourses: syncedCourses,
        });
        const saved = sanitizeCompanyList(res.allowedCompanies ?? clean);
        const savedCourses: string[] = Array.isArray(res.assignedCourses)
          ? res.assignedCourses.map(String)
          : syncedCourses;

        if (companySeqRef.current[userId] === seq) {
          lastConfirmedCompaniesRef.current[userId] = saved;
          latestDraftCompaniesRef.current[userId] = saved;
          if (courseSeqRef.current[userId] === courseSeq) {
            lastConfirmedCoursesRef.current[userId] = savedCourses;
            latestDraftCoursesRef.current[userId] = savedCourses;
          }
          setUsers((prev) =>
            prev.map((u) =>
              u.id === userId
                ? {
                    ...u,
                    allowedCompanies: saved,
                    ...(courseSeqRef.current[userId] === courseSeq
                      ? { assignedCourses: savedCourses }
                      : {}),
                  }
                : u,
            ),
          );
          if (isSelf) {
            setUser({
              ...user,
              allowedCompanies: saved,
              ...(courseSeqRef.current[userId] === courseSeq
                ? { assignedCourses: savedCourses }
                : {}),
            });
            void refreshCompanies();
          }

          const eligibleAfter = filterCoursesByAllowedCompanies(
            courses,
            saved,
            allCompanyIds,
          );
          const unlockedAfter = savedCourses.includes("all")
            ? eligibleAfter.length
            : eligibleAfter.filter((c) => savedCourses.includes(c.id)).length;
          showToast(
            "success",
            saved.length === 0
              ? `ปิดสิทธิ์บริษัทและล็อกคอร์สทั้งหมดของ ${targetUser.name} แล้ว`
              : coursesChanged
                ? `อัปเดตสิทธิ์บริษัทและคอร์สเรียน (${unlockedAfter}/${eligibleAfter.length} คอร์ส) ของ ${targetUser.name} แล้ว`
                : `บันทึกสิทธิ์บริษัทของ ${targetUser.name} แล้ว`,
          );
        }
      } catch (e) {
        if (companySeqRef.current[userId] === seq) {
          const rollback =
            lastConfirmedCompaniesRef.current[userId] ??
            targetUser.allowedCompanies;
          const rollbackCourses =
            lastConfirmedCoursesRef.current[userId] ??
            targetUser.assignedCourses;
          latestDraftCompaniesRef.current[userId] = rollback;
          if (courseSeqRef.current[userId] === courseSeq) {
            latestDraftCoursesRef.current[userId] = rollbackCourses;
          }
          setUsers((prev) =>
            prev.map((u) =>
              u.id === userId
                ? {
                    ...u,
                    allowedCompanies: rollback,
                    ...(courseSeqRef.current[userId] === courseSeq
                      ? { assignedCourses: rollbackCourses }
                      : {}),
                  }
                : u,
            ),
          );
          if (isSelf) {
            setUser({
              ...user,
              allowedCompanies: rollback,
              ...(courseSeqRef.current[userId] === courseSeq
                ? { assignedCourses: rollbackCourses }
                : {}),
            });
          }
          showToast(
            "error",
            `บันทึกสิทธิ์บริษัทไม่สำเร็จ: ${
              e instanceof Error ? e.message : "กรุณาลองใหม่"
            }`,
          );
        }
      }
    },
    [allCompanyIds, courses, user, setUser, refreshCompanies, showToast],
  );

  const handleTogglePermission = useCallback(
    (rowUser: PermissionUserRow, permKey: PermissionKey) => {
      const currentPerms =
        latestDraftPermsRef.current[rowUser.id] ?? rowUser.permissions;
      const nextPerms = currentPerms.includes(permKey)
        ? currentPerms.filter((k) => k !== permKey)
        : sanitizePermissions([...currentPerms, permKey]);
      void commitUserPermissions(rowUser, nextPerms);
    },
    [commitUserPermissions],
  );

  const handleToggleCompany = useCallback(
    (rowUser: PermissionUserRow, companyCode: string) => {
      const code = normalizeCompanyCode(companyCode);
      if (!code) return;
      const current =
        latestDraftCompaniesRef.current[rowUser.id] ?? rowUser.allowedCompanies;
      const next = current.includes(code)
        ? current.filter((c) => c !== code)
        : sanitizeCompanyList([...current, code]);
      void commitUserCompanies(rowUser, next);
    },
    [commitUserCompanies],
  );

  const handleToggleAllCompanies = useCallback(
    (rowUser: PermissionUserRow) => {
      if (allCompanyIds.length === 0) return;
      const current =
        latestDraftCompaniesRef.current[rowUser.id] ?? rowUser.allowedCompanies;
      const hasAll = allCompanyIds.every((id) => current.includes(id));
      const fallbackHome = normalizeCompanyCode(rowUser.company) || allCompanyIds[0];
      const next = hasAll ? [fallbackHome] : [...allCompanyIds];
      void commitUserCompanies(rowUser, next, {
        unlockAllOnFullCompanies: !hasAll,
      });
    },
    [allCompanyIds, commitUserCompanies],
  );

  const handleApplyRowPreset = useCallback(
    (rowUser: PermissionUserRow, presetId: "learner" | "instructor" | "admin") => {
      const preset = PERMISSION_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      void commitUserPermissions(rowUser, preset.permissions);
    },
    [commitUserPermissions],
  );

  // เปลี่ยนบทบาท (Role) ของผู้ใช้งานผ่าน API เดิม PUT /api/admin/users
  const handleRoleChange = useCallback(
    async (rowUser: PermissionUserRow, nextRole: Role) => {
      const normNext = normalizeRole(nextRole);
      const prevRole = rowUser.role;
      if (normNext === prevRole) return;

      setUsers((prev) =>
        prev.map((u) => (u.id === rowUser.id ? { ...u, role: normNext } : u)),
      );

      try {
        await fetchApi("admin/users", "PUT", {
          userId: rowUser.id,
          role: normNext,
        });
        showToast(
          "success",
          `เปลี่ยนบทบาทของ ${rowUser.name} เป็น "${getRoleLabel(normNext)}" แล้ว`,
        );
      } catch (e) {
        setUsers((prev) =>
          prev.map((u) => (u.id === rowUser.id ? { ...u, role: prevRole } : u)),
        );
        showToast(
          "error",
          `เปลี่ยนบทบาทไม่สำเร็จ: ${
            e instanceof Error ? e.message : "กรุณาลองใหม่"
          }`,
        );
      }
    },
    [showToast],
  );

  const allCourseIds = useMemo(() => courses.map((c) => c.id), [courses]);

  // Optimistic Auto-Save: สิทธิ์เข้าเรียนเนื้อหา / คอร์สเรียน (PATCH /api/admin/permissions)
  const commitUserCourses = useCallback(
    async (targetUser: PermissionUserRow, nextAssignedCourses: string[]) => {
      const clean = nextAssignedCourses.includes("all")
        ? ["all"]
        : Array.from(new Set(nextAssignedCourses.map(String).filter(Boolean)));
      const userId = targetUser.id;
      const seq = (courseSeqRef.current[userId] || 0) + 1;
      courseSeqRef.current[userId] = seq;
      latestDraftCoursesRef.current[userId] = clean;

      // 1. Optimistic Update ทันที
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...u, assignedCourses: clean } : u,
        ),
      );

      const isSelf =
        userId === user.id ||
        Boolean(
          targetUser.email &&
            user.email &&
            targetUser.email.toLowerCase() === user.email.toLowerCase(),
        );
      if (isSelf) {
        setUser({ ...user, assignedCourses: clean });
      }

      // 2. ยิง PATCH /api/admin/permissions บันทึกเบื้องหลังทันที
      try {
        const res = await fetchApi("/api/admin/permissions", "PATCH", {
          userId,
          assignedCourses: clean,
        });
        const saved: string[] = Array.isArray(res.assignedCourses)
          ? res.assignedCourses.map(String)
          : clean;

        if (courseSeqRef.current[userId] === seq) {
          lastConfirmedCoursesRef.current[userId] = saved;
          latestDraftCoursesRef.current[userId] = saved;
          setUsers((prev) =>
            prev.map((u) =>
              u.id === userId ? { ...u, assignedCourses: saved } : u,
            ),
          );
          if (isSelf) {
            setUser({ ...user, assignedCourses: saved });
          }
          const eligibleCourses = getEligibleCoursesForUser({
            allowedCompanies:
              latestDraftCompaniesRef.current[userId] ??
              targetUser.allowedCompanies,
          });
          const eligibleTotal = eligibleCourses.length;
          const unlockedEligible = saved.includes("all")
            ? eligibleTotal
            : eligibleCourses.filter((c) => saved.includes(c.id)).length;
          const summaryLabel =
            eligibleTotal === 0
              ? "0/0 คอร์ส"
              : unlockedEligible === eligibleTotal
                ? `เปิดทุกคอร์ส (${unlockedEligible}/${eligibleTotal})`
                : unlockedEligible === 0
                  ? "ปิดทั้งหมด"
                  : `${unlockedEligible}/${eligibleTotal} คอร์ส`;
          showToast(
            "success",
            `บันทึกสิทธิ์คอร์สของ ${targetUser.name} (${summaryLabel}) แล้ว`,
          );
        }
      } catch (e) {
        if (courseSeqRef.current[userId] === seq) {
          const rollback =
            lastConfirmedCoursesRef.current[userId] ??
            targetUser.assignedCourses;
          latestDraftCoursesRef.current[userId] = rollback;
          setUsers((prev) =>
            prev.map((u) =>
              u.id === userId ? { ...u, assignedCourses: rollback } : u,
            ),
          );
          if (isSelf) {
            setUser({ ...user, assignedCourses: rollback });
          }
          showToast(
            "error",
            `บันทึกสิทธิ์คอร์สของ ${targetUser.name} ไม่สำเร็จ: ${
              e instanceof Error ? e.message : "กรุณาลองใหม่"
            }`,
          );
        }
      }
    },
    [getEligibleCoursesForUser, user, setUser, showToast],
  );

  // คลิกสลับสิทธิ์คอร์ส 1 คอร์ส (อ้างอิงเฉพาะคอร์สในบริษัทที่บัญชีนั้นมีสิทธิ์เท่านั้น)
  const handleToggleCourseChip = useCallback(
    (rowUser: PermissionUserRow, courseId: string) => {
      const currentCompanies =
        latestDraftCompaniesRef.current[rowUser.id] ?? rowUser.allowedCompanies;
      const eligibleCourses = getEligibleCoursesForUser({
        allowedCompanies: currentCompanies,
      });
      const eligibleIds = eligibleCourses.map((c) => c.id);
      if (!eligibleIds.includes(courseId)) return;

      const current =
        latestDraftCoursesRef.current[rowUser.id] ?? rowUser.assignedCourses;
      const isCurrentlyAll = current.includes("all");
      const currentEligible = isCurrentlyAll
        ? eligibleIds
        : current.filter((id) => eligibleIds.includes(id));

      const toggled = currentEligible.includes(courseId)
        ? currentEligible.filter((id) => id !== courseId)
        : Array.from(new Set([...currentEligible, courseId]));

      const hasAllCompanies = hasAllCompaniesAccess(
        currentCompanies,
        allCompanyIds,
      );
      const next =
        hasAllCompanies &&
        allCourseIds.length > 0 &&
        allCourseIds.every((id) => toggled.includes(id))
          ? ["all"]
          : toggled;

      void commitUserCourses(rowUser, next);
    },
    [allCompanyIds, allCourseIds, commitUserCourses, getEligibleCoursesForUser],
  );

  // เปิดทุกคอร์ส / ปิดทั้งหมด (จำกัดขอบเขตเฉพาะคอร์สของบริษัทที่มีสิทธิ์ + ตามตัวกรองใน Modal)
  const handleUnlockAllCourses = useCallback(
    (rowUser: PermissionUserRow, scopedCourses?: PermissionCourseItem[]) => {
      const currentCompanies =
        latestDraftCompaniesRef.current[rowUser.id] ?? rowUser.allowedCompanies;
      const eligibleCourses = getEligibleCoursesForUser({
        allowedCompanies: currentCompanies,
      });
      const eligibleIds = eligibleCourses.map((c) => c.id);
      const eligibleSet = new Set(eligibleIds);
      const targetIds = (scopedCourses ?? eligibleCourses)
        .map((c) => c.id)
        .filter((id) => eligibleSet.has(id));
      if (eligibleIds.length === 0 || targetIds.length === 0) return;

      const current =
        latestDraftCoursesRef.current[rowUser.id] ?? rowUser.assignedCourses;
      const currentEligible = current.includes("all")
        ? eligibleIds
        : current.filter((id) => eligibleSet.has(id));
      const merged = Array.from(new Set([...currentEligible, ...targetIds]));

      const hasAllCompanies = hasAllCompaniesAccess(
        currentCompanies,
        allCompanyIds,
      );
      const next =
        hasAllCompanies &&
        allCourseIds.length > 0 &&
        allCourseIds.every((id) => merged.includes(id))
          ? ["all"]
          : merged;

      void commitUserCourses(rowUser, next);
    },
    [allCompanyIds, allCourseIds, commitUserCourses, getEligibleCoursesForUser],
  );

  const handleLockAllCourses = useCallback(
    (rowUser: PermissionUserRow, scopedCourses?: PermissionCourseItem[]) => {
      const currentCompanies =
        latestDraftCompaniesRef.current[rowUser.id] ?? rowUser.allowedCompanies;
      const eligibleCourses = getEligibleCoursesForUser({
        allowedCompanies: currentCompanies,
      });
      const eligibleIds = eligibleCourses.map((c) => c.id);
      const eligibleSet = new Set(eligibleIds);
      const targetSet = new Set(
        (scopedCourses ?? eligibleCourses)
          .map((c) => c.id)
          .filter((id) => eligibleSet.has(id)),
      );
      if (eligibleIds.length === 0 || targetSet.size === 0) return;

      const current =
        latestDraftCoursesRef.current[rowUser.id] ?? rowUser.assignedCourses;
      const currentEligible = current.includes("all")
        ? eligibleIds
        : current.filter((id) => eligibleSet.has(id));
      const next = currentEligible.filter((id) => !targetSet.has(id));

      void commitUserCourses(rowUser, next);
    },
    [commitUserCourses, getEligibleCoursesForUser],
  );

  const openCourseModal = useCallback((userId: string) => {
    setCourseModalUserId(userId);
    setCourseModalSearch("");
    setCourseModalCompany("ALL");
  }, []);

  // ปิด Modal สิทธิ์คอร์สเรียนด้วยปุ่ม Escape
  useEffect(() => {
    if (!courseModalUserId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCourseModalUserId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [courseModalUserId]);

  const activeCourseModalUser = useMemo(
    () =>
      courseModalUserId
        ? users.find((u) => u.id === courseModalUserId) ?? null
        : null,
    [courseModalUserId, users],
  );

  const modalEligibleCourses = useMemo(
    () =>
      activeCourseModalUser
        ? getEligibleCoursesForUser(activeCourseModalUser)
        : [],
    [activeCourseModalUser, getEligibleCoursesForUser],
  );

  const modalEligibleCompanies = useMemo(() => {
    if (!activeCourseModalUser) return [];
    if (
      hasAllCompaniesAccess(
        activeCourseModalUser.allowedCompanies,
        allCompanyIds,
      )
    ) {
      return companies;
    }
    const allowedSet = new Set(
      activeCourseModalUser.allowedCompanies.map((c) =>
        normalizeCompanyCode(c),
      ),
    );
    return companies.filter((c) =>
      allowedSet.has(normalizeCompanyCode(c.id)),
    );
  }, [activeCourseModalUser, allCompanyIds, companies]);

  // ถ้าบริษัทที่กรองค้างไว้ใน Modal ถูกถอดสิทธิ์ออก ให้รีเซ็ตเป็น "ALL"
  useEffect(() => {
    if (courseModalCompany === "ALL") return;
    const target = normalizeCompanyCode(courseModalCompany);
    const stillAllowed = modalEligibleCompanies.some(
      (c) => normalizeCompanyCode(c.id) === target,
    );
    if (!stillAllowed) {
      setCourseModalCompany("ALL");
    }
  }, [courseModalCompany, modalEligibleCompanies]);

  const filteredModalCourses = useMemo(() => {
    const q = courseModalSearch.trim().toLocaleLowerCase();
    const targetComp =
      courseModalCompany !== "ALL"
        ? normalizeCompanyCode(courseModalCompany)
        : "";
    return modalEligibleCourses.filter((c) => {
      if (targetComp && normalizeCompanyCode(c.company) !== targetComp) {
        return false;
      }
      if (q) {
        const hay = `${c.title} ${c.category} ${c.company}`.toLocaleLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modalEligibleCourses, courseModalSearch, courseModalCompany]);

  // Checkbox Selection (Bulk)
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    paginatedUsers.length > 0 &&
    paginatedUsers.every((u) => selectedIdSet.has(u.id));

  const toggleSelectOne = useCallback((userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  }, []);

  const toggleSelectAllOnPage = useCallback(() => {
    const pageIds = paginatedUsers.map((u) => u.id);
    if (allVisibleSelected) {
      const pageIdSet = new Set(pageIds);
      setSelectedIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  }, [paginatedUsers, allVisibleSelected]);

  // Bulk Action: กำหนด Preset ให้ทุกคนที่เลือก
  const handleBulkApplyPreset = useCallback(
    async (presetId: "learner" | "instructor" | "admin") => {
      const preset = PERMISSION_PRESETS.find((p) => p.id === presetId);
      if (!preset || selectedIds.length === 0 || bulkSaving) return;

      const targetIds = [...selectedIds];
      const targetIdSet = new Set(targetIds);
      const clean = sanitizePermissions(preset.permissions);

      const previousSnapshot: Record<string, PermissionKey[]> = {};
      for (const id of targetIds) {
        previousSnapshot[id] = lastConfirmedPermsRef.current[id] ?? [];
        latestDraftPermsRef.current[id] = clean;
      }

      setBulkSaving(true);
      setUsers((prev) =>
        prev.map((u) => (targetIdSet.has(u.id) ? { ...u, permissions: clean } : u)),
      );

      const includesSelf = users.some(
        (u) =>
          targetIdSet.has(u.id) &&
          (u.id === user.id ||
            Boolean(
              u.email &&
                user.email &&
                u.email.toLowerCase() === user.email.toLowerCase(),
            )),
      );
      if (includesSelf) {
        setUser({ ...user, permissions: clean });
      }

      try {
        const res = await fetchApi("/api/admin/permissions", "PATCH", {
          userIds: targetIds,
          permissions: clean,
        });
        const saved = sanitizePermissions(res.permissions ?? clean);
        for (const id of targetIds) {
          lastConfirmedPermsRef.current[id] = saved;
          latestDraftPermsRef.current[id] = saved;
        }
        setUsers((prev) =>
          prev.map((u) =>
            targetIdSet.has(u.id) ? { ...u, permissions: saved } : u,
          ),
        );
        if (includesSelf) {
          setUser({ ...user, permissions: saved });
        }
        setSelectedIds([]);
        showToast(
          "success",
          `กำหนดสิทธิ์ "${PRESET_PILL_LABELS[presetId]}" ให้ ${targetIds.length} คนเรียบร้อยแล้ว`,
        );
      } catch (e) {
        for (const id of targetIds) {
          latestDraftPermsRef.current[id] = previousSnapshot[id] ?? [];
        }
        setUsers((prev) =>
          prev.map((u) =>
            targetIdSet.has(u.id)
              ? { ...u, permissions: previousSnapshot[u.id] ?? u.permissions }
              : u,
          ),
        );
        if (includesSelf && previousSnapshot[user.id]) {
          setUser({ ...user, permissions: previousSnapshot[user.id] });
        }
        showToast(
          "error",
          e instanceof Error
            ? e.message
            : "ไม่สามารถบันทึกสิทธิ์แบบกลุ่มได้ กรุณาลองใหม่",
        );
      } finally {
        setBulkSaving(false);
      }
    },
    [selectedIds, bulkSaving, users, user, setUser, showToast],
  );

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

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    companyFilter !== "ALL" ||
    roleFilter !== "all";

  const pageNumbers = useMemo(() => {
    const pages: (number | "...")[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safeCurrentPage > 3) pages.push("...");
      const start = Math.max(2, safeCurrentPage - 1);
      const end = Math.min(totalPages - 1, safeCurrentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (safeCurrentPage < totalPages - 2) pages.push("...");
      pages.push(totalPages);
    }
    return pages;
  }, [totalPages, safeCurrentPage]);

  const totalFlowCount = permissionFlow.length;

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
        className={`workspace transition-all duration-300 ease-in-out pt-16 ${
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

        {/* ลดพื้นที่ว่างด้านบนสุด (pt-3) แทน padding-top 100px ของ .content เดิม */}
        <div className="content max-w-full" style={{ paddingTop: 12 }}>
          {!isAllowedToManage ? (
            <AccessDeniedState featureName="กำหนดสิทธิ์การใช้งาน" />
          ) : (
            <div className="space-y-3 pb-24">
              {/* ===============================================================
                  1. Compact Header (กระชับบนมือถือ: ชื่อหน้าคู่ปุ่มรีเฟรช + ซ่อนคำอธิบายบนจอเล็ก)
                 =============================================================== */}
              <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                      <ShieldCheck size={18} />
                    </div>
                    <div className="min-w-0">
                      <h1 className="m-0 text-sm sm:text-lg font-extrabold text-slate-900 tracking-tight leading-tight truncate">
                        จัดการสิทธิ์การใช้งาน (Access Flow)
                      </h1>
                      <p className="hidden sm:block m-0 text-[11px] sm:text-xs text-slate-500 truncate mt-0.5">
                        คลิกเปิด-ปิดสิทธิ์เมนู (1 → {totalFlowCount}) และสิทธิ์เข้าถึงบริษัทได้ทันที — บันทึกอัตโนมัติแบบ Real-time
                      </p>
                    </div>
                  </div>

                  {/* ปุ่มรีเฟรชบนมือถือ (อยู่บรรทัดเดียวกับชื่อหน้า) */}
                  <button
                    type="button"
                    onClick={() => void loadUsers()}
                    disabled={loading}
                    className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw
                      size={13}
                      className={loading ? "animate-spin text-emerald-600" : ""}
                    />
                    <span>รีเฟรช</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0 sm:ml-auto">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg bg-emerald-50 border border-emerald-200/70 text-[11px] sm:text-xs font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                    <Users size={13} className="text-emerald-600" />
                    <span>
                      แสดง {paginatedUsers.length} จาก{" "}
                      {hasActiveFilters
                        ? users.length
                        : totalUsersCount || users.length}{" "}
                      คน
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={() => void loadUsers()}
                    disabled={loading}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 ring-1 ring-inset ring-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      size={13}
                      className={loading ? "animate-spin text-emerald-600" : ""}
                    />
                    <span>รีเฟรช</span>
                  </button>
                </div>
              </div>

              {/* ===============================================================
                  1. แถบตัวกรอง: 2 แถวกะทัดรัดบนมือถือ / 1 แถวแนวนอนบน Desktop (lg:)
                 =============================================================== */}
              <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-slate-200/80 shadow-xs space-y-2 lg:space-y-0 lg:flex lg:flex-nowrap lg:items-center lg:gap-2.5">
                {/* แถวที่ 1 บนมือถือ (ปุ่มเลือกทั้งหน้า + ช่องค้นหา) / Desktop ใช้ lg:contents */}
                <div className="flex items-center gap-2 lg:contents">
                  {/* ปุ่มเลือกทั้งหน้า */}
                  <label className="h-9 !my-0 px-2.5 lg:px-3 text-xs shrink-0 inline-flex items-center gap-1.5 lg:gap-2 rounded-lg bg-slate-50 border border-slate-200/80 font-semibold text-slate-700 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllOnPage}
                      disabled={paginatedUsers.length === 0}
                      aria-label="เลือกผู้ใช้งานทั้งหมดในหน้านี้"
                      className="!w-3.5 !h-3.5 lg:!w-4 lg:!h-4 !p-0 !m-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                    />
                    <span>เลือกทั้งหน้า</span>
                  </label>

                  {/* ช่องค้นหา */}
                  <div className="relative flex-1 min-w-0 lg:min-w-[220px]">
                    <Search
                      size={13}
                      className="absolute left-2.5 lg:left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ค้นหาด้วยชื่อ, ID EMP, หรืออีเมล..."
                      aria-label="ค้นหาผู้ใช้งาน"
                      className="w-full h-9 !py-0 !my-0 !pl-8 lg:!pl-9 !pr-7 lg:!pr-8 leading-normal rounded-lg bg-slate-50/70 border border-slate-200 !text-xs sm:!text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 focus:outline-none transition-all"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="ล้างคำค้นหา"
                        className="absolute right-1.5 lg:right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* แถวที่ 2 บนมือถือ (Grid 3 คอลัมน์: ทุกบริษัท + ทุกบทบาท + จำนวนต่อหน้า) / Desktop ใช้ lg:contents */}
                <div className="grid grid-cols-3 gap-1.5 lg:contents">
                  {/* คอลัมน์ 1: ทุกบริษัท */}
                  <select
                    value={companyFilter}
                    onChange={(e) => setCompanyFilter(e.target.value)}
                    aria-label="กรองตามบริษัท"
                    className="w-full lg:!w-44 h-9 !py-0 !my-0 !pl-2.5 !pr-6 min-w-0 leading-normal shrink-0 rounded-lg bg-slate-50/70 border border-slate-200 !text-xs sm:!text-sm font-medium text-slate-700 truncate focus:bg-white focus:border-emerald-600 focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">ทุกบริษัท ({companies.length})</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortName || c.name} ({c.id})
                      </option>
                    ))}
                  </select>

                  {/* คอลัมน์ 2: ทุกบทบาท */}
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    aria-label="กรองตามบทบาท"
                    className="w-full lg:!w-40 h-9 !py-0 !my-0 !pl-2.5 !pr-6 min-w-0 leading-normal shrink-0 rounded-lg bg-slate-50/70 border border-slate-200 !text-xs sm:!text-sm font-medium text-slate-700 truncate focus:bg-white focus:border-emerald-600 focus:outline-none cursor-pointer"
                  >
                    <option value="all">ทุกบทบาท</option>
                    <option value="employee">ผู้เข้าอบรม</option>
                    <option value="manager">ผู้จัดการเรียน</option>
                    <option value="admin">ผู้ดูแลระบบ</option>
                  </select>

                  {/* คอลัมน์ 3: จำนวนต่อหน้า */}
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="จำนวนรายการต่อหน้า"
                    className="w-full lg:!w-28 h-9 !py-0 !my-0 !pl-2.5 !pr-6 min-w-0 leading-normal shrink-0 rounded-lg bg-white border border-slate-200 !text-xs sm:!text-sm font-semibold text-slate-700 focus:border-emerald-600 focus:outline-none cursor-pointer"
                  >
                    <option value={10}>10 / หน้า</option>
                    <option value={20}>20 / หน้า</option>
                    <option value={50}>50 / หน้า</option>
                    <option value={100}>100 / หน้า</option>
                  </select>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setDebouncedSearch("");
                        setCompanyFilter("ALL");
                        setRoleFilter("all");
                      }}
                      className="col-span-3 lg:col-span-1 h-8 lg:h-9 shrink-0 px-2.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      ล้างตัวกรอง
                    </button>
                  )}
                </div>
              </div>

              {/* ===============================================================
                  2 & 3. รายการการ์ดพนักงาน (ซ้าย: ข้อมูล+Preset / ขวา: Chip Flow + สิทธิ์บริษัท)
                 =============================================================== */}
              {loading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3"
                    >
                      <div className="h-9 rounded-xl bg-slate-100 animate-pulse w-2/3" />
                      <div className="h-12 rounded-xl bg-slate-100 animate-pulse w-full" />
                    </div>
                  ))}
                </div>
              ) : paginatedUsers.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200/80 py-14 px-6 text-center text-sm text-slate-400">
                  ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไขการค้นหา
                </div>
              ) : (
                <div className="space-y-2.5">
                  {paginatedUsers.map((rowUser) => {
                    const isChecked = selectedIdSet.has(rowUser.id);
                    const activePreset = detectPresetId(rowUser.permissions);
                    const unlockedCount = rowUser.permissions.length;
                    const hasAllCompanies =
                      allCompanyIds.length > 0 &&
                      allCompanyIds.every((id) =>
                        rowUser.allowedCompanies.includes(id),
                      );

                    return (
                      <article
                        key={rowUser.id}
                        className={`bg-white rounded-2xl border p-3 sm:p-4 shadow-xs flex flex-col lg:flex-row lg:items-start gap-3 lg:gap-4 transition-all ${
                          isChecked
                            ? "border-emerald-400 ring-2 ring-emerald-500/15 bg-emerald-50/15"
                            : "border-slate-200/80 hover:border-slate-300/90"
                        }`}
                      >
                        {/* ฝั่งซ้าย: ข้อมูลผู้ใช้ + Preset ด่วน (3 แถวกะทัดรัด) */}
                        <div className="w-full lg:w-[275px] xl:w-[290px] shrink-0 border-b border-slate-100 pb-2.5 lg:border-b-0 lg:pb-0 lg:border-r lg:border-slate-100 lg:pr-4 flex flex-col justify-between">
                          <div>
                            {/* แถวที่ 1: ซ้าย (Checkbox + Avatar w-8 h-8 + ชื่อ/อีเมล) / ขวา (Dropdown บทบาทมุมขวาบน) */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleSelectOne(rowUser.id)}
                                  aria-label={`เลือก ${rowUser.name}`}
                                  className="!mt-1.5 !mb-0 !mx-0 !w-4 !h-4 !p-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0 accent-emerald-600"
                                />

                                <UserAvatar
                                  src={rowUser.avatarUrl}
                                  name={rowUser.name}
                                  initialsLength={1}
                                  className={`w-8 h-8 text-xs font-bold shrink-0 ${
                                    unlockedCount === totalFlowCount
                                      ? "bg-emerald-700 text-white shadow-2xs"
                                      : "bg-emerald-100 text-emerald-800"
                                  }`}
                                />

                                <div className="min-w-0 flex-1">
                                  <h2 className="m-0 text-sm font-extrabold text-slate-900 truncate leading-snug">
                                    {rowUser.name}
                                  </h2>
                                  <p className="m-0 text-[11px] text-slate-400 truncate mt-0.5">
                                    {rowUser.email}
                                  </p>
                                </div>
                              </div>

                              <select
                                value={rowUser.role}
                                disabled={rowUser.id === user.id}
                                title={
                                  rowUser.id === user.id
                                    ? "ไม่สามารถเปลี่ยนบทบาทของตนเองได้"
                                    : "เปลี่ยนบทบาท (Role)"
                                }
                                aria-label={`บทบาทของ ${rowUser.name}`}
                                onChange={(e) =>
                                  void handleRoleChange(
                                    rowUser,
                                    e.target.value as Role,
                                  )
                                }
                                className={`!w-auto min-w-[110px] max-w-[135px] h-8 !py-0 !my-0 !pl-2.5 !pr-6 min-w-0 leading-normal rounded-lg border !text-xs font-bold shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60 disabled:cursor-not-allowed ${
                                  rowUser.role === "admin"
                                    ? "bg-amber-50 border-amber-200 text-amber-800"
                                    : rowUser.role === "manager"
                                      ? "bg-sky-50 border-sky-200 text-sky-800"
                                      : "bg-slate-50 border-slate-200 text-slate-700"
                                }`}
                              >
                                <option value="employee">
                                  {ROLE_LABELS.employee}
                                </option>
                                <option value="manager">
                                  {ROLE_LABELS.manager}
                                </option>
                                <option value="admin">
                                  {ROLE_LABELS.admin}
                                </option>
                              </select>
                            </div>

                            {/* แถวที่ 2: ป้าย EMP-... + ป้ายบริษัท AGE + ป้าย 4/9 เมนู เรียงต่อกันในบรรทัดเดียว */}
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono font-bold">
                                {rowUser.empId}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                                <Building2 size={10} className="text-slate-500" />
                                {rowUser.company}
                              </span>
                              <span
                                className={`text-[11px] px-2 py-0.5 rounded-full font-bold tabular-nums ${
                                  unlockedCount === totalFlowCount
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                                }`}
                              >
                                {unlockedCount}/{totalFlowCount} เมนู
                              </span>
                            </div>
                          </div>

                          {/* แถวที่ 3: Preset ด่วน (Grid 3 คอลัมน์เต็มแถวพอดี) */}
                          <div className="grid grid-cols-3 gap-1.5 mt-2 pt-2 border-t border-slate-100">
                            {PERMISSION_PRESETS.map((preset) => {
                              const isActivePreset = activePreset === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() =>
                                    handleApplyRowPreset(rowUser, preset.id)
                                  }
                                  className={`h-7 px-2 rounded-full text-[11px] font-medium inline-flex items-center justify-center truncate transition-all cursor-pointer active:scale-95 ${
                                    isActivePreset
                                      ? "bg-emerald-700 text-white shadow-2xs"
                                      : "bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 ring-1 ring-inset ring-slate-200/90 hover:ring-emerald-300"
                                  }`}
                                >
                                  {PRESET_PILL_LABELS[preset.id]}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* ฝั่งขวา: 3 โซน Inline Permission Chips (1. เมนู / 2. บริษัท / 3. คอร์สเรียน) */}
                        <div className="flex-1 min-w-0">
                          {/* โซนที่ 1: สิทธิ์เมนูการใช้งาน (Access Flow 1 → N) */}
                          <div className="flex items-center gap-1.5 mb-2">
                            <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1">
                              <ShieldCheck size={12} className="text-emerald-600" />
                              <span>1. สิทธิ์เมนูการใช้งาน:</span>
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                              ปลดล็อก {unlockedCount}/{totalFlowCount} เมนู
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 lg:gap-1.5">
                            {permissionFlow.map((node, idx) => {
                              const isUnlocked = rowUser.permissions.includes(
                                node.key,
                              );
                              const isLastNode = idx === permissionFlow.length - 1;

                              return (
                                <Fragment key={node.key}>
                                  <div
                                    role="switch"
                                    aria-checked={isUnlocked}
                                    aria-label={`${rowUser.name} - ${node.label}: ${
                                      isUnlocked ? "ปลดล็อกแล้ว" : "ล็อกไว้"
                                    }`}
                                    title={`${node.order}. ${node.label} — ${
                                      isUnlocked
                                        ? "ปลดล็อกอยู่ คลิกเพื่อล็อก"
                                        : "ล็อกไว้ คลิกเพื่อปลดล็อก"
                                    }`}
                                    tabIndex={0}
                                    onClick={() =>
                                      handleTogglePermission(rowUser, node.key)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        handleTogglePermission(rowUser, node.key);
                                      }
                                    }}
                                    className={`px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-xl border text-[11px] lg:text-xs inline-flex items-center gap-1 lg:gap-1.5 transition-all cursor-pointer select-none active:scale-[0.97] ${
                                      isUnlocked
                                        ? "bg-emerald-50/80 border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-100/70"
                                        : "bg-slate-50 border-slate-200 text-slate-400 font-medium hover:border-slate-300 hover:text-slate-600"
                                    }`}
                                  >
                                    <span
                                      className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                                        isUnlocked
                                          ? "bg-emerald-600 text-white"
                                          : "bg-slate-200 text-slate-500"
                                      }`}
                                    >
                                      {node.order}
                                    </span>
                                    {isUnlocked ? (
                                      <Unlock
                                        size={12}
                                        className="text-emerald-600 shrink-0"
                                      />
                                    ) : (
                                      <Lock
                                        size={11}
                                        className="text-slate-400 shrink-0"
                                      />
                                    )}
                                    <span className="whitespace-nowrap">
                                      {node.shortLabel || node.label}
                                    </span>
                                  </div>

                                  {!isLastNode && (
                                    <ArrowRight
                                      aria-hidden="true"
                                      className="w-3 h-3 text-slate-300 shrink-0"
                                    />
                                  )}
                                </Fragment>
                              );
                            })}
                          </div>

                          {/* แถวที่ 2: ฝั่งซ้าย (2. สิทธิ์เข้าถึงบริษัท) + ฝั่งขวา (ปุ่มสิทธิ์คอร์สเรียน) */}
                          <div className="pt-2.5 mt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-bold text-slate-600 inline-flex items-center gap-1 mr-0.5">
                                <Building2 size={12} className="text-blue-600" />
                                <span>2. สิทธิ์เข้าถึงบริษัท:</span>
                              </span>

                              {/* ปุ่มลัด "ทุกบริษัท" */}
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => handleToggleAllCompanies(rowUser)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    handleToggleAllCompanies(rowUser);
                                  }
                                }}
                                title={
                                  hasAllCompanies
                                    ? "เปิดทุกบริษัทอยู่ — คลิกเพื่อรีเซ็ตเหลือเฉพาะบริษัทสังกัด"
                                    : "คลิกเพื่ออนุญาตให้เข้าถึงทุกบริษัท"
                                }
                                className={`px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer select-none active:scale-[0.97] ${
                                  hasAllCompanies
                                    ? "bg-blue-600 border-blue-600 text-white shadow-2xs"
                                    : "bg-white border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/60"
                                }`}
                              >
                                <Sparkles size={10} />
                                <span>ทุกบริษัท</span>
                              </div>

                              <span
                                aria-hidden="true"
                                className="h-3.5 w-px bg-slate-200 mx-0.5"
                              />

                              {/* รายชื่อบริษัททั้งหมดจาก DB */}
                              {companies.map((comp) => {
                                const code = normalizeCompanyCode(comp.id);
                                const isCompanyAllowed =
                                  rowUser.allowedCompanies.includes(code);

                                return (
                                  <div
                                    key={comp.id}
                                    role="switch"
                                    aria-checked={isCompanyAllowed}
                                    aria-label={`${rowUser.name} - บริษัท ${comp.name}: ${
                                      isCompanyAllowed ? "เข้าถึงได้" : "ไม่มีสิทธิ์"
                                    }`}
                                    title={`${comp.name} (${code}) — ${
                                      isCompanyAllowed
                                        ? "เข้าถึงได้ คลิกเพื่อยกเลิกสิทธิ์"
                                        : "ไม่มีสิทธิ์ คลิกเพื่ออนุญาต"
                                    }`}
                                    tabIndex={0}
                                    onClick={() =>
                                      handleToggleCompany(rowUser, code)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        handleToggleCompany(rowUser, code);
                                      }
                                    }}
                                    className={`px-2 py-1 lg:px-2.5 lg:py-1 rounded-lg border text-[11px] lg:text-xs font-medium inline-flex items-center gap-1 lg:gap-1.5 transition-all cursor-pointer select-none active:scale-[0.97] ${
                                      isCompanyAllowed
                                        ? "bg-blue-50 border-blue-300 text-blue-700 hover:bg-blue-100/70"
                                        : "bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600"
                                    }`}
                                  >
                                    {isCompanyAllowed ? (
                                      <Building2
                                        size={12}
                                        className="text-blue-600 shrink-0"
                                      />
                                    ) : (
                                      <Lock
                                        size={11}
                                        className="text-slate-400 shrink-0"
                                      />
                                    )}
                                    <span className="font-semibold">
                                      {comp.badge || code}
                                    </span>
                                    {isCompanyAllowed && (
                                      <Check
                                        size={11}
                                        className="text-blue-600 shrink-0"
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* ฝั่งขวา: ปุ่มกด "สิทธิ์คอร์สเรียน" เปิด Modal แบบ Visual Flow Chips (คำนวณเฉพาะบริษัทที่มีสิทธิ์) */}
                            {(() => {
                              const hasCompanyAccess =
                                rowUser.allowedCompanies.length > 0;
                              const eligibleCourses =
                                getEligibleCoursesForUser(rowUser);
                              const totalEligible = eligibleCourses.length;
                              const isAllEligibleCourses =
                                hasCompanyAccess &&
                                (rowUser.assignedCourses.includes("all") ||
                                  (totalEligible > 0 &&
                                    eligibleCourses.every((c) =>
                                      rowUser.assignedCourses.includes(c.id),
                                    )));
                              const unlockedCourseCount = !hasCompanyAccess
                                ? 0
                                : isAllEligibleCourses
                                  ? totalEligible
                                  : eligibleCourses.filter((c) =>
                                      rowUser.assignedCourses.includes(c.id),
                                    ).length;

                              return (
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => openCourseModal(rowUser.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      openCourseModal(rowUser.id);
                                    }
                                  }}
                                  title="คลิกเพื่อเปิดหน้าต่างกำหนดสิทธิ์คอร์สเรียนแบบ Visual Flow"
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer select-none active:scale-[0.97] shrink-0 ${
                                    !hasCompanyAccess
                                      ? "bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200/70"
                                      : isAllEligibleCourses
                                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                                        : "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100"
                                  }`}
                                >
                                  <BookOpen
                                    size={13}
                                    className={
                                      !hasCompanyAccess
                                        ? "text-slate-400 shrink-0"
                                        : isAllEligibleCourses
                                          ? "text-emerald-600 shrink-0"
                                          : "text-amber-600 shrink-0"
                                    }
                                  />
                                  <span className="tabular-nums whitespace-nowrap">
                                    {!hasCompanyAccess
                                      ? "สิทธิ์คอร์สเรียน: ปิดสิทธิ์บริษัท (0/0)"
                                      : isAllEligibleCourses
                                        ? `สิทธิ์คอร์สเรียน: ทุกคอร์ส (${totalEligible}/${totalEligible})`
                                        : `สิทธิ์คอร์สเรียน: ${unlockedCourseCount}/${totalEligible} คอร์ส`}
                                  </span>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* แถบ Pagination ด้านล่างรายการ */}
              {!loading && users.length > 0 && (
                <div className="bg-white px-4 py-3 rounded-xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 tabular-nums">
                    แสดงลำดับที่{" "}
                    <strong className="text-slate-800">
                      {startIndex + 1}–
                      {Math.min(startIndex + pageSize, users.length)}
                    </strong>{" "}
                    จากทั้งหมด{" "}
                    <strong className="text-slate-800">{users.length}</strong>{" "}
                    คน
                    {hasActiveFilters && totalUsersCount > users.length
                      ? ` (กรองจากทั้งหมด ${totalUsersCount} คน)`
                      : ""}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeCurrentPage <= 1}
                      onClick={() =>
                        setCurrentPage((p) => Math.max(1, p - 1))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 cursor-pointer transition-colors"
                    >
                      <ChevronLeft size={14} />
                      <span className="hidden sm:inline">ก่อนหน้า</span>
                    </button>

                    {pageNumbers.map((p, i) =>
                      p === "..." ? (
                        <span
                          key={`dots-${i}`}
                          className="px-2 text-xs text-slate-400 select-none"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setCurrentPage(p)}
                          className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                            p === safeCurrentPage
                              ? "bg-emerald-700 text-white shadow-2xs"
                              : "bg-white hover:bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200"
                          }`}
                        >
                          {p}
                        </button>
                      ),
                    )}

                    <button
                      type="button"
                      disabled={safeCurrentPage >= totalPages}
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages, p + 1))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 cursor-pointer transition-colors"
                    >
                      <span className="hidden sm:inline">ถัดไป</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* White Glass Pill Bulk Action Bar (บรรทัดเดียวคลีนๆ) */}
      {selectedIds.length > 0 && (
        <div
          role="region"
          aria-label="กำหนดสิทธิ์แบบกลุ่ม"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-md border border-emerald-200/80 shadow-xl shadow-slate-900/10 rounded-full px-4 py-2 flex items-center gap-3 overflow-x-auto"
        >
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
              {selectedIds.length}
            </span>
            <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              เลือกแล้ว {selectedIds.length} คน
            </span>
          </div>

          <span aria-hidden="true" className="h-4 w-px bg-slate-200 shrink-0" />

          <div className="flex items-center gap-1.5 shrink-0">
            {bulkSaving ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium whitespace-nowrap">
                <Loader2 size={13} className="animate-spin" />
                <span>กำลังอัปเดตสิทธิ์...</span>
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void handleBulkApplyPreset("learner")}
                  className="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-transparent hover:border-emerald-200 hover:ring-1 hover:ring-inset hover:ring-emerald-200 transition-all cursor-pointer whitespace-nowrap"
                >
                  ผู้เรียนทั่วไป
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkApplyPreset("instructor")}
                  className="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-transparent hover:border-emerald-200 hover:ring-1 hover:ring-inset hover:ring-emerald-200 transition-all cursor-pointer whitespace-nowrap"
                >
                  ผู้จัดการเรียน
                </button>
                <button
                  type="button"
                  onClick={() => void handleBulkApplyPreset("admin")}
                  className="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-transparent hover:border-emerald-200 hover:ring-1 hover:ring-inset hover:ring-emerald-200 transition-all cursor-pointer whitespace-nowrap"
                >
                  Admin ทั้งหมด
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              disabled={bulkSaving}
              aria-label="ยกเลิกการเลือกทั้งหมด"
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 px-2 py-1 rounded-full hover:bg-slate-100/80 bg-transparent transition-colors cursor-pointer whitespace-nowrap"
            >
              <X size={13} />
              <span>ยกเลิก</span>
            </button>
          </div>
        </div>
      )}

      {/* Minimal Soft Toast มุมขวาบนใต้ Navbar */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed top-20 right-6 z-50 max-w-sm bg-white rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-sm font-medium text-slate-800 border transition-all ${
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

      {/* Modal กำหนดสิทธิ์คอร์สเรียนแบบ Visual Flow Chips (กรองเฉพาะคอร์สในบริษัทที่บัญชีนั้นมีสิทธิ์) */}
      {activeCourseModalUser &&
        (() => {
          const modalHasCompanies =
            activeCourseModalUser.allowedCompanies.length > 0;
          const totalEligible = modalEligibleCourses.length;
          const isCourseUnlocked = (courseId: string) =>
            modalHasCompanies &&
            (activeCourseModalUser.assignedCourses.includes("all") ||
              activeCourseModalUser.assignedCourses.includes(courseId));

          const isAllEligibleCourses =
            modalHasCompanies &&
            (activeCourseModalUser.assignedCourses.includes("all") ||
              (totalEligible > 0 &&
                modalEligibleCourses.every((c) =>
                  activeCourseModalUser.assignedCourses.includes(c.id),
                )));
          const unlockedCourseCount = !modalHasCompanies
            ? 0
            : isAllEligibleCourses
              ? totalEligible
              : modalEligibleCourses.filter((c) =>
                  activeCourseModalUser.assignedCourses.includes(c.id),
                ).length;

          const canToggleFiltered =
            modalHasCompanies && filteredModalCourses.length > 0;
          const isFilteredAllUnlocked =
            canToggleFiltered &&
            filteredModalCourses.every((c) => isCourseUnlocked(c.id));
          const isFilteredAllLocked =
            canToggleFiltered &&
            filteredModalCourses.every((c) => !isCourseUnlocked(c.id));

          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-4 overflow-y-auto"
              onClick={() => setCourseModalUserId(null)}
              role="dialog"
              aria-modal="true"
              aria-labelledby="course-flow-modal-title"
            >
              <div
                className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col max-h-[86vh]"
                onClick={(e) => e.stopPropagation()}
              >
                {/* ส่วนหัว Modal */}
                <div className="px-5 py-4 border-b border-slate-100 space-y-3 bg-white">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                          <BookOpen size={11} />
                          <span>COURSE ACCESS FLOW</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                            !modalHasCompanies
                              ? "bg-slate-100 text-slate-500"
                              : isAllEligibleCourses
                                ? "bg-emerald-100 text-emerald-800"
                                : unlockedCourseCount === 0
                                  ? "bg-slate-100 text-slate-500"
                                  : "bg-amber-50 text-amber-800 border border-amber-200/80"
                          }`}
                        >
                          ปลดล็อก {unlockedCourseCount}/{totalEligible} คอร์ส
                        </span>
                      </div>
                      <h2
                        id="course-flow-modal-title"
                        className="m-0 mt-1 text-base sm:text-lg font-extrabold text-slate-900 leading-snug"
                      >
                        สิทธิ์คอร์สเรียน — {activeCourseModalUser.name}
                      </h2>
                      <p className="m-0 text-xs text-slate-500 truncate mt-0.5">
                        {activeCourseModalUser.email} · คลิกที่ปุ่มคอร์สเพื่อปลดล็อกหรือล็อกได้ทันที (บันทึกอัตโนมัติ)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCourseModalUserId(null)}
                      aria-label="ปิดหน้าต่าง"
                      className="w-8 h-8 rounded-xl bg-transparent hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* แถบค้นหา + กรองบริษัท (เฉพาะที่มีสิทธิ์) + ปุ่มลัด เปิดทุกคอร์ส / ปิดทั้งหมด */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="text"
                        value={courseModalSearch}
                        disabled={!modalHasCompanies}
                        onChange={(e) => setCourseModalSearch(e.target.value)}
                        placeholder="ค้นหาชื่อคอร์ส หรือหมวดหมู่..."
                        aria-label="ค้นหาคอร์สเรียน"
                        className="w-full h-9 !py-0 !my-0 !pl-9 !pr-8 leading-normal rounded-xl bg-slate-50 border border-slate-200 !text-xs sm:!text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none disabled:opacity-50"
                      />
                      {courseModalSearch && (
                        <button
                          type="button"
                          onClick={() => setCourseModalSearch("")}
                          aria-label="ล้างคำค้นหาคอร์ส"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 bg-transparent cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>

                    <select
                      value={courseModalCompany}
                      disabled={!modalHasCompanies}
                      onChange={(e) => setCourseModalCompany(e.target.value)}
                      aria-label="กรองคอร์สตามบริษัท"
                      className="w-full sm:!w-44 h-9 !py-0 !my-0 !pl-3 !pr-6 min-w-0 leading-normal shrink-0 rounded-xl bg-slate-50 border border-slate-200 !text-xs sm:!text-sm font-medium text-slate-700 focus:bg-white focus:border-emerald-600 focus:outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <option value="ALL">ทุกบริษัท ({totalEligible})</option>
                      {modalEligibleCompanies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.shortName || c.name} ({c.id})
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <button
                        type="button"
                        disabled={!canToggleFiltered}
                        onClick={() =>
                          handleUnlockAllCourses(
                            activeCourseModalUser,
                            filteredModalCourses,
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg !border text-xs font-semibold inline-flex items-center gap-1 transition-all cursor-pointer select-none active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed ${
                          isFilteredAllUnlocked
                            ? "bg-emerald-600 !border-emerald-600 text-white shadow-2xs"
                            : "bg-white !border-slate-200 text-slate-700 hover:!border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50/70"
                        }`}
                      >
                        <Sparkles size={12} />
                        <span>เปิดทุกคอร์ส</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canToggleFiltered}
                        onClick={() =>
                          handleLockAllCourses(
                            activeCourseModalUser,
                            filteredModalCourses,
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg !border text-xs font-semibold inline-flex items-center gap-1 transition-all cursor-pointer select-none active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed ${
                          isFilteredAllLocked
                            ? "bg-slate-700 !border-slate-700 text-white shadow-2xs"
                            : "bg-white !border-slate-200 text-slate-500 hover:!border-rose-200 hover:text-rose-700 hover:bg-rose-50/60"
                        }`}
                      >
                        <Lock size={12} />
                        <span>ปิดทั้งหมด</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* เนื้อหา Modal: แสดงเฉพาะคอร์สของบริษัทที่บัญชีนั้นมีสิทธิ์ */}
                <div className="p-5 overflow-y-auto flex-1 bg-slate-50/40">
                  {!modalHasCompanies ? (
                    <div className="py-12 px-4 text-center flex flex-col items-center justify-center">
                      <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/80 text-slate-400 flex items-center justify-center mb-3 shadow-2xs">
                        <Building2 size={22} />
                      </div>
                      <p className="m-0 text-xs sm:text-sm font-semibold text-slate-600 max-w-md leading-relaxed">
                        บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าถึงบริษัทใดๆ กรุณาเปิดสิทธิ์เข้าถึงบริษัทก่อนกำหนดคอร์สเรียน
                      </p>
                    </div>
                  ) : filteredModalCourses.length === 0 ? (
                    <div className="py-12 text-center text-xs sm:text-sm text-slate-400">
                      {totalEligible === 0
                        ? "ยังไม่มีคอร์สเรียนในบริษัทที่บัญชีนี้มีสิทธิ์"
                        : "ไม่พบคอร์สเรียนที่ตรงกับเงื่อนไขการค้นหา"}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {filteredModalCourses.map((course, idx) => {
                        const unlocked = isCourseUnlocked(course.id);
                        const isLastCourse =
                          idx === filteredModalCourses.length - 1;

                        return (
                          <Fragment key={course.id}>
                            <div
                              role="switch"
                              aria-checked={unlocked}
                              aria-label={`${activeCourseModalUser.name} - คอร์ส ${course.title}: ${
                                unlocked ? "ปลดล็อกแล้ว" : "ล็อกไว้"
                              }`}
                              title={`${idx + 1}. ${course.title} (${course.company}) — ${
                                unlocked
                                  ? "ปลดล็อกอยู่ คลิกเพื่อล็อก"
                                  : "ล็อกไว้ คลิกเพื่อปลดล็อก"
                              }`}
                              tabIndex={0}
                              onClick={() =>
                                handleToggleCourseChip(
                                  activeCourseModalUser,
                                  course.id,
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  handleToggleCourseChip(
                                    activeCourseModalUser,
                                    course.id,
                                  );
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-xl border text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer select-none active:scale-[0.97] max-w-full ${
                                unlocked
                                  ? "bg-emerald-50/80 border-emerald-300 text-emerald-900 hover:bg-emerald-100/70 shadow-2xs"
                                  : "bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300 hover:text-slate-600"
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                                  unlocked
                                    ? "bg-emerald-700 text-white"
                                    : "bg-slate-200 text-slate-500"
                                }`}
                              >
                                {idx + 1}
                              </span>
                              {unlocked ? (
                                <Unlock
                                  size={12}
                                  className="text-emerald-600 shrink-0"
                                />
                              ) : (
                                <Lock
                                  size={11}
                                  className="text-slate-400 shrink-0"
                                />
                              )}
                              <span
                                className={`truncate max-w-[240px] sm:max-w-[300px] ${
                                  unlocked ? "font-bold" : "font-medium"
                                }`}
                              >
                                {course.title}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase leading-none shrink-0 ${
                                  unlocked
                                    ? "bg-white/90 text-emerald-700 border border-emerald-200/80"
                                    : "bg-slate-100 text-slate-400 border border-slate-200/70"
                                }`}
                              >
                                {course.company}
                              </span>
                            </div>

                            {!isLastCourse && (
                              <ArrowRight
                                aria-hidden="true"
                                className="w-3 h-3 text-slate-300 shrink-0"
                              />
                            )}
                          </Fragment>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Footer Modal */}
                <div className="px-5 py-3 border-t border-slate-100 bg-white flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 inline-flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                    <span>ทุกการคลิกบันทึกอัตโนมัติลงระบบทันที</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCourseModalUserId(null)}
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    เสร็จสิ้น
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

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
