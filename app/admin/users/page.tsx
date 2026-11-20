"use client";

import { useState, useEffect, useMemo, useCallback, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  Settings,
  Award,
  Users,
  ShieldCheck,
  UserPlus,
  RefreshCw,
  Search,
  X,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Building2,
} from "lucide-react";
import {
  type PublicUser,
  type Course,
  type UserReport,
  type Role,
  type View,
  ROLE_LABELS,
  getRoleLabel,
  normalizeRole,
  canManageCourses,
  isAdminRole,
  normalizeCompanyCode,
  resolveCourseCompany,
} from "../../../lib/types";
import { CompanyProvider, useCompany } from "../../../lib/company-context";
import Navbar from "../../../components/layout/Navbar";
import Sidebar, { type NavItem } from "../../../components/layout/Sidebar";
import FullScreenLoader from "../../../components/common/FullScreenLoader";
import CourseAccessModal from "../../../components/modals/CourseAccessModal";
import ProfileModal from "../../../components/modals/ProfileModal";

const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";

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

export default function AdminUsersPage() {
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
        if (!canManageCourses(d.user.role)) {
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
      <AdminUsersContent
        user={user}
        setUser={setUser}
        demo={demo}
        fallback={fallback}
      />
    </CompanyProvider>
  );
}

function AdminUsersContent({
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

  const [users, setUsers] = useState<UserReport[]>([]);
  const [adminCourses, setAdminCourses] = useState<Course[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // State สำหรับการค้นหาและกรองผู้ใช้งาน
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<"all" | Role>("all");

  // State สำหรับการเพิ่มผู้ใช้งานใหม่
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<Role>("employee");

  // State สำหรับการซิงค์ Azure Entra ID
  const [syncingUsers, setSyncingUsers] = useState(false);
  const [syncStatus, setSyncStatus] = useState("");

  // State สำหรับกำหนดสิทธิ์การเข้าถึงคอร์สเรียนรายบุคคล
  const [managingUserCourses, setManagingUserCourses] =
    useState<UserReport | null>(null);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number | "all">(10);

  const notify = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : String(e));
  }, []);

  // ดึงเฉพาะข้อมูลรายชื่อผู้ใช้งาน (และรายการคอร์สสำหรับตรวจนับ/กำหนดสิทธิ์)
  const loadUsersData = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const adminCoursesPath = activeCompany
        ? `admin/courses?company=${encodeURIComponent(activeCompany)}`
        : "admin/courses";
      const [reportRes, coursesRes] = await Promise.all([
        fetchApi("admin/report"),
        fetchApi(adminCoursesPath),
      ]);
      setUsers(reportRes.users || []);
      setAdminCourses(coursesRes.courses || []);
    } catch (e) {
      notify(e);
    } finally {
      setLoadingUsers(false);
    }
  }, [activeCompany, notify]);

  useEffect(() => {
    loadUsersData();
  }, [loadUsersData]);

  // Reset pagination เมื่อเปลี่ยนคำค้นหาหรือตัวกรองสิทธิ์
  useEffect(() => {
    setCurrentPage(1);
  }, [userSearchQuery, userRoleFilter]);

  const companyCourses = useMemo(() => {
    const target = normalizeCompanyCode(activeCompany);
    return adminCourses.filter(
      (c) => normalizeCompanyCode(resolveCourseCompany(c)) === target,
    );
  }, [adminCourses, activeCompany]);

  const userSearchTerm = userSearchQuery.trim().toLocaleLowerCase();
  const filteredUsers = useMemo(
    () =>
      users.filter((u) => {
        const normRole = normalizeRole(u.role);
        const roleOk = userRoleFilter === "all" || normRole === userRoleFilter;
        const textOk =
          !userSearchTerm ||
          `${u.name} ${u.email} ${u.department ?? ""} ${u.jobTitle ?? ""}`
            .toLocaleLowerCase()
            .includes(userSearchTerm);
        return roleOk && textOk;
      }),
    [users, userRoleFilter, userSearchTerm],
  );

  const learnerUsers = useMemo(
    () => users.filter((u) => normalizeRole(u.role) === "employee"),
    [users],
  );

  const visibleUsers = useMemo(
    () =>
      isAdmin
        ? filteredUsers
        : filteredUsers.filter((u) => normalizeRole(u.role) === "employee"),
    [isAdmin, filteredUsers],
  );

  const totalPassedEnrollments = useMemo(
    () =>
      (isAdmin ? users : learnerUsers).reduce(
        (sum, u) =>
          sum +
          u.progress.filter(
            (p) => p.passed && companyCourses.some((c) => c.id === p.courseId),
          ).length,
        0,
      ),
    [isAdmin, users, learnerUsers, companyCourses],
  );

  const adminAndManagerCount = useMemo(
    () => users.filter((u) => canManageCourses(u.role)).length,
    [users],
  );

  // Pagination Calculation
  const totalItems = visibleUsers.length;
  const isAll = itemsPerPage === "all";
  const perPageNum = isAll ? totalItems : itemsPerPage;
  const totalPages = isAll
    ? 1
    : Math.max(1, Math.ceil(totalItems / perPageNum));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * perPageNum;
  const endIndex = isAll
    ? totalItems
    : Math.min(startIndex + perPageNum, totalItems);
  const paginatedUsers = isAll
    ? visibleUsers
    : visibleUsers.slice(startIndex, endIndex);

  const getPageNumbers = (): (number | string)[] => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (safePage <= 4) {
      return [1, 2, 3, 4, 5, "...", totalPages];
    }
    if (safePage >= totalPages - 3) {
      return [
        1,
        "...",
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }
    return [1, "...", safePage - 1, safePage, safePage + 1, "...", totalPages];
  };

  // Handlers
  async function handleAddUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await fetchApi("admin/users", "POST", {
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
      });
      await loadUsersData();
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserRole("employee");
      setShowAddUser(false);
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(userId: string, newRole: Role) {
    setBusy(true);
    try {
      await fetchApi("admin/users", "PUT", { userId, role: newRole });
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u)),
      );
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(u: UserReport) {
    if (
      !window.confirm(
        `ยืนยันการลบผู้ใช้งาน "${u.name}" (${u.email}) หรือไม่?\nข้อมูลความคืบหน้าและประวัติการสอบของผู้ใช้นี้จะถูกลบทั้งหมด`,
      )
    )
      return;
    setBusy(true);
    try {
      await fetchApi("admin/users/" + encodeURIComponent(u.id), "DELETE");
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncUsers() {
    setSyncingUsers(true);
    setSyncStatus("");
    try {
      const data = await fetchApi("sync-users");
      setSyncStatus(
        `ซิงค์สำเร็จ: ดึงข้อมูล ${data.totalFetched} รายการ (เพิ่มใหม่ ${data.upsertedCount}, อัปเดต ${data.modifiedCount})`,
      );
      await loadUsersData();
    } catch (err) {
      notify(err);
    } finally {
      setSyncingUsers(false);
    }
  }

  function exportReport() {
    const targetUsers = isAdmin
      ? users
      : users.filter((u) => normalizeRole(u.role) === "employee");
    const rows = [
      isAdmin
        ? ["ชื่อ", "อีเมล", "สิทธิ์", "คอร์สที่ผ่าน"]
        : ["ชื่อผู้เข้าอบรม", "อีเมล", "กำลังเรียน", "คอร์สที่ผ่าน"],
      ...targetUsers.map((u) => {
        const passed = String(
          u.progress.filter(
            (p) => p.passed && companyCourses.some((c) => c.id === p.courseId),
          ).length,
        );
        if (isAdmin) {
          return [u.name, u.email, getRoleLabel(u.role), passed];
        }
        const inProgress = String(
          u.progress.filter(
            (p) =>
              !p.passed &&
              ((p.completed && p.completed.length > 0) ||
                (p.videoProgress && p.videoProgress.length > 0)) &&
              companyCourses.some((c) => c.id === p.courseId),
          ).length,
        );
        return [u.name, u.email, inProgress, passed];
      }),
    ]
      .map((r) => r.map((v) => `"${v.replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff" + rows], { type: "text/csv;charset=utf-8" }),
    );
    a.download = isAdmin
      ? "aag-users-report.csv"
      : "aag-learning-progress-report.csv";
    a.click();
  }

  function openCoursePermModal(u: UserReport) {
    const assignableCourses = isAdmin
      ? adminCourses
      : adminCourses.filter((c) => c.targetRole !== "admin");
    setManagingUserCourses(u);
    if (!u.assignedCourses || u.assignedCourses.includes("all")) {
      setSelectedCourseIds(assignableCourses.map((c) => c.id));
    } else {
      setSelectedCourseIds(u.assignedCourses);
    }
  }

  function toggleCourseSelection(courseId: string) {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId)
        ? prev.filter((id) => id !== courseId)
        : [...prev, courseId],
    );
  }

  async function saveUserCoursePermissions() {
    if (!managingUserCourses) return;
    setBusy(true);
    try {
      const assignableCourses = isAdmin
        ? adminCourses
        : adminCourses.filter((c) => c.targetRole !== "admin");
      const isAll = selectedCourseIds.length === assignableCourses.length;
      const toSave = isAll ? ["all"] : selectedCourseIds;
      await fetchApi("admin/users", "PUT", {
        userId: managingUserCourses.id,
        assignedCourses: toSave,
      });
      setUsers((prev) =>
        prev.map((item) =>
          item.id === managingUserCourses.id
            ? { ...item, assignedCourses: toSave }
            : item,
        ),
      );
      setManagingUserCourses(null);
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    try {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      await fetchApi("auth/logout", "POST");
      router.replace("/");
    } catch (e) {
      notify(e);
    }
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

  return (
    <div className="app">
      <Sidebar
        user={user}
        view="admin"
        nav={nav}
        coursesCount={companyCourses.length}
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
            <button aria-label="ปิดข้อความ" onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}

        <div className="content">
          {/* Header ส่วนจัดการรายชื่อผู้ใช้งาน */}
          <div className="page-heading">
            <div>
              <span className="eyebrow">
                {isAdmin
                  ? `USER & RBAC MANAGEMENT · ${companyInfo.shortName || activeCompany}`
                  : `LEARNER PROGRESS · ${companyInfo.shortName || activeCompany}`}
              </span>
              <h1>
                {isAdmin
                  ? "จัดการผู้ใช้งานและสิทธิ์ระบบ"
                  : "รายชื่อผู้เข้าอบรมและติดตามผลการเรียน"}
              </h1>
              <p>
                {isAdmin
                  ? "กำหนดสิทธิ์ (Role) สร้างบัญชีผู้ใช้ใหม่ ซิงค์บุคลากรจาก Azure Entra ID และกำหนดคอร์สเรียนรายบุคคล"
                  : "ดูความคืบหน้าการเรียน กำหนดคอร์สเรียนรายบุคคล และส่งออกรายงานผลการอบรมของพนักงานในสังกัด"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/admin/courses"
                className="secondary inline-flex items-center gap-2 text-decoration-none"
              >
                <BookOpen size={16} />
                <span>จัดการหลักสูตร</span>
              </Link>
              {isAdmin && (
                <Link
                  href="/admin/companies"
                  className="secondary inline-flex items-center gap-2 text-decoration-none"
                >
                  <Building2 size={16} />
                  <span>จัดการบริษัท</span>
                </Link>
              )}
            </div>
          </div>

          {/* สถิติผู้ใช้งาน (User Statistics) */}
          <div className="stats admin-stats">
            <div>
              <span className="stat-icon circle">
                <Users />
              </span>
              <div>
                <p>{isAdmin ? "ผู้ใช้งานทั้งหมด" : "ผู้เข้าอบรมทั้งหมด"}</p>
                <b>
                  {isAdmin ? users.length : learnerUsers.length}
                  <small> คน</small>
                </b>
              </div>
            </div>
            <div>
              <span className="stat-icon circle">
                <ShieldCheck />
              </span>
              <div>
                <p>ผู้ดูแลระบบและผู้จัดการ</p>
                <b>
                  {adminAndManagerCount}
                  <small> คน</small>
                </b>
              </div>
            </div>
            <div>
              <span className="stat-icon circle">
                <Award />
              </span>
              <div>
                <p>ผ่านการอบรมรวม ({companyInfo.shortName || activeCompany})</p>
                <b>
                  {totalPassedEnrollments}
                  <small> คอร์ส</small>
                </b>
              </div>
            </div>
          </div>

          {/* กล่องตารางรายชื่อผู้ใช้งานและเครื่องมือจัดการ */}
          <section className="admin-panel">
            <div className="section-heading">
              <div>
                <h2>
                  {isAdmin
                    ? `รายชื่อผู้ใช้งานทั้งหมด (${users.length})`
                    : `รายชื่อผู้เข้าอบรม (${learnerUsers.length})`}
                </h2>
                <p className="muted" style={{ margin: "4px 0 0" }}>
                  ค้นหา กรองตามสิทธิ์ กำหนดคอร์สเรียนที่เข้าถึงได้ และส่งออกรายงาน CSV
                </p>
              </div>
              <div
                style={{
                  display: "flex",
                  gap: "8px",
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                {isAdmin && (
                  <>
                    <button
                      className="primary small-btn"
                      onClick={() => setShowAddUser(!showAddUser)}
                      type="button"
                    >
                      <UserPlus size={14} />
                      {showAddUser ? "ปิดฟอร์ม" : "เพิ่มผู้ใช้งาน"}
                    </button>
                    <button
                      className="secondary small-btn"
                      onClick={handleSyncUsers}
                      disabled={syncingUsers || busy}
                      type="button"
                    >
                      <RefreshCw size={14} />
                      {syncingUsers
                        ? "กำลังซิงค์ Azure…"
                        : "ซิงค์ผู้ใช้จาก Azure"}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="secondary small-btn"
                  onClick={exportReport}
                >
                  {isAdmin ? "ส่งออก CSV" : "ส่งออกรายงานผลการเรียน (CSV)"}
                </button>
              </div>
            </div>

            {isAdmin && syncStatus && (
              <p
                style={{
                  margin: "0 0 16px",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  background: "#eef6ea",
                  color: "#1e4c19",
                  fontSize: "13px",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <CheckCircle2 size={16} />
                <span>{syncStatus}</span>
              </p>
            )}

            {isAdmin && showAddUser && (
              <form
                onSubmit={handleAddUser}
                style={{
                  background: "#f7faf5",
                  border: "1px solid #dbe6d5",
                  borderRadius: "10px",
                  padding: "20px",
                  marginBottom: "24px",
                }}
              >
                <h3
                  style={{
                    margin: "0 0 14px",
                    fontSize: "14px",
                    color: "#2d4e24",
                  }}
                >
                  สร้างผู้ใช้งานใหม่และกำหนดสิทธิ์
                </h3>
                <div className="form-row">
                  <label>
                    ชื่อ-นามสกุล
                    <input
                      required
                      value={newUserName}
                      placeholder="เช่น สมชาย ใจดี"
                      onChange={(e) => setNewUserName(e.target.value)}
                    />
                  </label>
                  <label>
                    อีเมล
                    <input
                      required
                      type="email"
                      value={newUserEmail}
                      placeholder="user@example.com"
                      onChange={(e) => setNewUserEmail(e.target.value)}
                    />
                  </label>
                </div>
                <div className="form-row">
                  <label>
                    รหัสผ่านเริ่มต้น (อย่างน้อย 10 ตัวอักษร)
                    <input
                      required
                      type="password"
                      minLength={10}
                      value={newUserPassword}
                      placeholder="อย่างน้อย 10 ตัวอักษร"
                      onChange={(e) => setNewUserPassword(e.target.value)}
                    />
                  </label>
                  <label>
                    สิทธิ์การใช้งาน (Role)
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value as Role)}
                    >
                      <option value="employee">
                        {ROLE_LABELS.employee} (Employee)
                      </option>
                      <option value="manager">
                        {ROLE_LABELS.manager} (Manager)
                      </option>
                      <option value="admin">{ROLE_LABELS.admin} (Admin)</option>
                    </select>
                  </label>
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: "10px",
                    marginTop: "8px",
                  }}
                >
                  <button className="primary small-btn" disabled={busy}>
                    {busy ? "กำลังสร้าง…" : "บันทึกผู้ใช้งาน"}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setShowAddUser(false)}
                  >
                    ยกเลิก
                  </button>
                </div>
              </form>
            )}

            <div
              style={{
                display: "flex",
                gap: "10px",
                alignItems: "center",
                flexWrap: "wrap",
                marginBottom: "16px",
              }}
            >
              <div
                className="search"
                style={{
                  flex: "1 1 280px",
                  margin: 0,
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <Search size={16} />
                <input
                  type="search"
                  value={userSearchQuery}
                  onChange={(e) => setUserSearchQuery(e.target.value)}
                  placeholder={
                    isAdmin
                      ? "ค้นหารายชื่อ อีเมล หรือแผนก..."
                      : "ค้นหารายชื่อผู้เข้าอบรม อีเมล หรือแผนก..."
                  }
                  aria-label="ค้นหารายชื่อหรืออีเมลผู้ใช้งาน"
                  style={{
                    paddingRight: userSearchQuery ? "32px" : undefined,
                  }}
                />
                {userSearchQuery && (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setUserSearchQuery("")}
                    aria-label="ล้างคำค้นหา"
                    style={{
                      position: "absolute",
                      right: "8px",
                      padding: "4px",
                      height: "auto",
                      width: "auto",
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {isAdmin && (
                <select
                  value={userRoleFilter}
                  onChange={(e) =>
                    setUserRoleFilter(e.target.value as "all" | Role)
                  }
                  aria-label="กรองตามสิทธิ์ผู้ใช้งาน"
                  style={{
                    margin: 0,
                    width: "auto",
                    minWidth: "160px",
                    padding: "9px 12px",
                    fontSize: "13px",
                  }}
                >
                  <option value="all">ทุกสิทธิ์ ({users.length})</option>
                  <option value="admin">
                    {ROLE_LABELS.admin} (
                    {
                      users.filter((u) => normalizeRole(u.role) === "admin")
                        .length
                    }
                    )
                  </option>
                  <option value="manager">
                    {ROLE_LABELS.manager} (
                    {
                      users.filter((u) => normalizeRole(u.role) === "manager")
                        .length
                    }
                    )
                  </option>
                  <option value="employee">
                    {ROLE_LABELS.employee} (
                    {
                      users.filter((u) => normalizeRole(u.role) === "employee")
                        .length
                    }
                    )
                  </option>
                </select>
              )}

              {(userSearchQuery || (isAdmin && userRoleFilter !== "all")) && (
                <span className="muted" style={{ fontSize: "13px" }}>
                  พบ {visibleUsers.length} จาก{" "}
                  {isAdmin ? users.length : learnerUsers.length} รายการ
                </span>
              )}
            </div>

            <div className="user-table-card">
              <div className="overflow-x-auto">
                <table className="user-management-table">
                  <thead>
                    <tr>
                      <th>
                        {isAdmin ? "ชื่อ / อีเมล" : "ผู้เข้าอบรม / อีเมล"}
                      </th>
                      {isAdmin && <th>สิทธิ์ (Role)</th>}
                      <th>
                        {isAdmin ? "คอร์สที่เข้าถึง" : "คอร์สที่มอบหมาย"}
                      </th>
                      {!isAdmin && <th>กำลังเรียน</th>}
                      <th>คอร์สที่ผ่าน</th>
                      {isAdmin && (
                        <th style={{ width: "60px", textAlign: "center" }}>
                          ลบ
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {loadingUsers ? (
                      <tr>
                        <td
                          colSpan={isAdmin ? 5 : 4}
                          style={{
                            textAlign: "center",
                            padding: "36px 16px",
                            color: "#64748b",
                          }}
                        >
                          กำลังโหลดรายชื่อผู้ใช้งาน...
                        </td>
                      </tr>
                    ) : visibleUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isAdmin ? 5 : 4}
                          style={{
                            textAlign: "center",
                            padding: "36px 16px",
                            color: "#64748b",
                          }}
                        >
                          <Users
                            size={32}
                            style={{ margin: "0 auto 8px", color: "#94a3b8" }}
                          />
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: "14px",
                              color: "#334155",
                            }}
                          >
                            {isAdmin
                              ? "ไม่พบผู้ใช้งานที่ตรงกับคำค้นหา"
                              : "ไม่พบข้อมูลผู้เข้าอบรมที่ตรงกับคำค้นหา"}
                          </div>
                          <small style={{ color: "#94a3b8" }}>
                            ลองเปลี่ยนคำค้นหา หรือรีเซ็ตตัวกรองสิทธิ์
                          </small>
                        </td>
                      </tr>
                    ) : (
                      paginatedUsers.map((u) => {
                        const normRole = normalizeRole(u.role);
                        const passedCount = u.progress.filter(
                          (p) =>
                            p.passed &&
                            companyCourses.some((c) => c.id === p.courseId),
                        ).length;
                        const inProgressCount = u.progress.filter(
                          (p) =>
                            !p.passed &&
                            ((p.completed && p.completed.length > 0) ||
                              (p.videoProgress &&
                                p.videoProgress.length > 0)) &&
                            companyCourses.some((c) => c.id === p.courseId),
                        ).length;

                        return (
                          <tr key={u.id}>
                            <td>
                              <div className="user-table-user-info">
                                <b>{u.name}</b>
                                <small>{u.email}</small>
                                {(u.department || u.jobTitle) && (
                                  <span className="user-department-tag">
                                    {[u.jobTitle, u.department]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                )}
                              </div>
                            </td>
                            {isAdmin && (
                              <td>
                                <select
                                  value={normRole}
                                  disabled={
                                    busy || (user ? u.id === user.id : false)
                                  }
                                  title={
                                    user && u.id === user.id
                                      ? "ไม่สามารถเปลี่ยนสิทธิ์ของตนเองได้"
                                      : "เลือกสิทธิ์ผู้ใช้งาน"
                                  }
                                  className={`user-role-select ${
                                    normRole === "admin"
                                      ? "role-admin"
                                      : normRole === "manager"
                                        ? "role-manager"
                                        : "role-employee"
                                  }`}
                                  onChange={(e) =>
                                    handleRoleChange(
                                      u.id,
                                      e.target.value as Role,
                                    )
                                  }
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
                              </td>
                            )}
                            <td>
                              {canManageCourses(normRole) ? (
                                <span className="course-perm-badge-managed">
                                  <Sparkles size={11} /> ทุกคอร์ส
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="course-perm-outline-btn"
                                  onClick={() => openCoursePermModal(u)}
                                  title="กำหนดว่าผู้ใช้นี้เข้าเรียนคอร์สใดได้บ้าง"
                                >
                                  <SlidersHorizontal size={12} />
                                  <span>
                                    {!u.assignedCourses ||
                                    u.assignedCourses.includes("all")
                                      ? "ทุกคอร์ส"
                                      : `${u.assignedCourses.length} คอร์ส`}
                                  </span>
                                </button>
                              )}
                            </td>
                            {!isAdmin && (
                              <td>
                                <span className="course-perm-badge specific">
                                  {inProgressCount} คอร์ส
                                </span>
                              </td>
                            )}
                            <td>
                              <span
                                className={
                                  "course-perm-badge " +
                                  (passedCount > 0 ? "all" : "none")
                                }
                                style={
                                  passedCount === 0
                                    ? {
                                        background: "#f1f5f9",
                                        color: "#64748b",
                                        borderColor: "#e2e8e0",
                                      }
                                    : undefined
                                }
                              >
                                {passedCount} คอร์ส
                              </span>
                            </td>
                            {isAdmin && (
                              <td style={{ textAlign: "center" }}>
                                <button
                                  type="button"
                                  className="icon-button danger"
                                  disabled={
                                    busy || (user ? u.id === user.id : false)
                                  }
                                  title={
                                    user && u.id === user.id
                                      ? "ไม่สามารถลบบัญชีของตนเองได้"
                                      : `ลบผู้ใช้งาน ${u.name}`
                                  }
                                  aria-label={`ลบผู้ใช้งาน ${u.name}`}
                                  onClick={() => handleDeleteUser(u)}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div className="pagination-footer">
                <div className="pagination-left">
                  <div className="pagination-per-page-box">
                    <span>แสดงแถวละ:</span>
                    <select
                      value={itemsPerPage}
                      onChange={(e) => {
                        const val =
                          e.target.value === "all"
                            ? "all"
                            : Number(e.target.value);
                        setItemsPerPage(val);
                        setCurrentPage(1);
                      }}
                      className="pagination-select"
                    >
                      <option value={10}>10 รายการ</option>
                      <option value={50}>50 รายการ</option>
                      <option value={100}>100 รายการ</option>
                      <option value="all">ทั้งหมด ({totalItems})</option>
                    </select>
                  </div>

                  <div className="pagination-summary">
                    {totalItems === 0 ? (
                      "ไม่พบรายการ"
                    ) : (
                      <>
                        แสดง <b>{startIndex + 1}–{endIndex}</b> จาก{" "}
                        <b>{totalItems.toLocaleString()}</b> รายการ
                      </>
                    )}
                  </div>
                </div>

                {totalPages > 1 && (
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="pagination-btn"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      title="หน้าก่อนหน้า"
                      aria-label="หน้าก่อนหน้า"
                    >
                      <ChevronLeft size={14} />
                      <span>ก่อนหน้า</span>
                    </button>

                    <div className="pagination-pages">
                      {getPageNumbers().map((pageItem, idx) =>
                        typeof pageItem === "number" ? (
                          <button
                            key={pageItem}
                            type="button"
                            className={`pagination-page-number ${
                              pageItem === safePage ? "active" : ""
                            }`}
                            onClick={() => setCurrentPage(pageItem)}
                            aria-current={
                              pageItem === safePage ? "page" : undefined
                            }
                          >
                            {pageItem}
                          </button>
                        ) : (
                          <span key={`dots-${idx}`} className="pagination-dots">
                            …
                          </span>
                        ),
                      )}
                    </div>

                    <button
                      type="button"
                      className="pagination-btn"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages, p + 1))
                      }
                      title="หน้าถัดไป"
                      aria-label="หน้าถัดไป"
                    >
                      <span>ถัดไป</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        <footer className="app-footer">
          <div>
            <strong>AGE GROUP LEARNING</strong>
            <span>สร้างโอกาสใหม่ พัฒนาองค์ความรู้ไม่สิ้นสุด</span>
          </div>
          <div className="footer-copy">© 2026 AGE Group</div>
        </footer>
      </main>

      <CourseAccessModal
        managingUserCourses={managingUserCourses}
        setManagingUserCourses={setManagingUserCourses}
        adminCourses={
          isAdmin
            ? adminCourses
            : adminCourses.filter((c) => c.targetRole !== "admin")
        }
        selectedCourseIds={selectedCourseIds}
        setSelectedCourseIds={setSelectedCourseIds}
        busy={busy}
        saveUserCoursePermissions={saveUserCoursePermissions}
      />

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        user={user}
        setUser={(updated: PublicUser) => setUser(updated)}
        finishedCount={0}
        totalMinutes={0}
        certifiedCount={0}
        navigate={handleNavigate}
      />
    </div>
  );
}
