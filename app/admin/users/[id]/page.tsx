"use client";

import {
  use,
  useState,
  useEffect,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  Settings,
  Award,
  ArrowLeft,
  User as UserIcon,
  Building2,
  ShieldCheck,
  KeyRound,
  Mail,
  Copy,
  Check,
  Dices,
  Eye,
  EyeOff,
  RotateCcw,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Lock,
  X,
  Calendar,
  BookCheck,
  Clock,
  Cloud,
  UserCheck,
  IdCard,
  Phone,
  Briefcase,
  Layers,
  MapPin,
  AtSign,
  StickyNote,
  Send,
  PlayCircle,
} from "lucide-react";
import {
  type PublicUser,
  type PrimaryRole,
  type View,
  ROLE_LABELS,
  getRoleLabel,
  isAdminRole,
  normalizeRole,
} from "../../../../lib/types";
import { CompanyProvider } from "../../../../lib/company-context";
import Navbar from "../../../../components/layout/Navbar";
import Sidebar, { type NavItem } from "../../../../components/layout/Sidebar";
import FullScreenLoader from "../../../../components/common/FullScreenLoader";
import AccessDeniedState from "../../../../components/common/AccessDeniedState";
import ProfileModal from "../../../../components/modals/ProfileModal";
import UserAvatar from "../../../../components/common/UserAvatar";
import {
  hasAnyAdminPermission,
  hasPermission,
} from "../../../../lib/permissions";

const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";

function getStoredAuthToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function getAuthHeaders(
  extra?: Record<string, string>,
): Record<string, string> {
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
    cache: "no-store",
    credentials: "same-origin",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data.error || "เกิดข้อผิดพลาดในการเชื่อมต่อ");
  }
  return data;
}

interface AdminUserDetail {
  id: string;
  username?: string;
  empId?: string;
  employeeId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  avatarSource?: "microsoft" | "custom" | "none";
  jobTitle: string;
  department: string;
  phone: string;
  branch: string;
  managerEmail: string;
  adminNote: string;
  isActive: boolean;
  role: PrimaryRole;
  company: string;
  companyId: string;
  allowedCompanies: string[];
  hasPassword: boolean;
  azureId?: string;
  authSource: "Azure Sync" | "Manual";
  createdAt?: string | null;
  updatedAt?: string | null;
  lastLoginAt?: string | null;
  lastEmailSentAt?: string | null;
}

interface CompanyOption {
  id: string;
  name: string;
  shortName: string;
  badge: string;
  themeColor?: string;
}

interface PassedCourseItem {
  courseId: string;
  title: string;
  category: string;
  company: string;
  completedAt: string | null;
  quizScore: number | null;
  quizTotal: number | null;
}

interface InProgressCourseItem {
  courseId: string;
  title: string;
  category: string;
  company: string;
  progressPercent: number;
  completedLessons: number;
  totalLessons: number;
  updatedAt: string | null;
}

interface LearningSummary {
  passedCount: number;
  inProgressCount: number;
  passedCourses: PassedCourseItem[];
  inProgressCourses: InProgressCourseItem[];
}

interface ToastMessage {
  type: "success" | "error";
  text: string;
}

const ROLE_OPTIONS: {
  value: PrimaryRole;
  label: string;
  englishLabel: string;
  description: string;
}[] = [
  {
    value: "employee",
    label: ROLE_LABELS.employee,
    englishLabel: "Employee",
    description: "เข้าเรียนหลักสูตร ทำแบบทดสอบ และรับใบประกาศนียบัตร",
  },
  {
    value: "manager",
    label: ROLE_LABELS.manager,
    englishLabel: "Manager",
    description: "จัดการหลักสูตร บทเรียน และติดตามรายงานผลการเรียนของพนักงาน",
  },
  {
    value: "admin",
    label: ROLE_LABELS.admin,
    englishLabel: "Admin",
    description: "จัดการผู้ใช้งาน บริษัท หลักสูตร สิทธิ์การใช้งาน และระบบทั้งหมด",
  },
];

function generateStrongPassword(length = 12): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;

  const pick = (charset: string) => {
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return charset[buf[0] % charset.length];
    }
    return charset[Math.floor(Math.random() * charset.length)];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const buf =
      typeof window !== "undefined" && window.crypto?.getRandomValues
        ? window.crypto.getRandomValues(new Uint32Array(1))[0]
        : Math.floor(Math.random() * (i + 1));
    const j = buf % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function formatThaiDate(value?: string | null): string {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatThaiDateTime(
  value?: string | null,
  emptyLabel = "-",
): string {
  if (!value) return emptyLabel;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return emptyLabel;
  const datePart = d.toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const timePart = d.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${datePart} ${timePart} น.`;
}

export default function AdminUserSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const targetUserId = decodeURIComponent(id || "");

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
      <AdminUserSettingsContent
        targetUserId={targetUserId}
        currentUser={user}
        setCurrentUser={setUser}
        demo={demo}
        fallback={fallback}
      />
    </CompanyProvider>
  );
}

function AdminUserSettingsContent({
  targetUserId,
  currentUser,
  setCurrentUser,
  demo,
  fallback,
}: {
  targetUserId: string;
  currentUser: PublicUser;
  setCurrentUser: (u: PublicUser | null) => void;
  demo: boolean;
  fallback: boolean;
}) {
  const router = useRouter();
  const canAccessUsers =
    isAdminRole(currentUser.role) || hasPermission(currentUser, "manage_users");
  const isAdmin = isAdminRole(currentUser.role) || canAccessUsers;

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [targetUser, setTargetUser] = useState<AdminUserDetail | null>(null);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [learningSummary, setLearningSummary] = useState<LearningSummary>({
    passedCount: 0,
    inProgressCount: 0,
    passedCourses: [],
    inProgressCourses: [],
  });
  const [learningTab, setLearningTab] = useState<"passed" | "in_progress">(
    "passed",
  );

  // Form states — Section 1: Profile
  const [name, setName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [branch, setBranch] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const [adminNote, setAdminNote] = useState("");
  const [isActive, setIsActive] = useState(true);

  // Form states — Section 2: Company & Role
  const [role, setRole] = useState<PrimaryRole>("employee");
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [primaryCompany, setPrimaryCompany] = useState<string>("AGE");

  // Form states — Section 3: Password & Security
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [clearingPassword, setClearingPassword] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Save & Toast states
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    if (type === "success") {
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 5000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const hydrateFromDetail = useCallback((detail: AdminUserDetail) => {
    setTargetUser(detail);
    setName(detail.name || "");
    setEmployeeId(detail.employeeId || detail.empId || "");
    setPhone(detail.phone || "");
    setJobTitle(detail.jobTitle || "");
    setDepartment(detail.department || "");
    setBranch(detail.branch || "");
    setManagerEmail(detail.managerEmail || "");
    setAdminNote(detail.adminNote || "");
    setIsActive(detail.isActive !== false);
    setRole(normalizeRole(detail.role));
    const allowed = Array.isArray(detail.allowedCompanies)
      ? detail.allowedCompanies
      : [];
    setSelectedCompanies(allowed);
    setPrimaryCompany(
      detail.company && allowed.includes(detail.company)
        ? detail.company
        : allowed[0] || detail.company || "AGE",
    );
  }, []);

  const loadUserDetail = useCallback(async () => {
    if (!canAccessUsers) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchApi(
        `/api/admin/users/${encodeURIComponent(targetUserId)}`,
      );
      if (data.user) {
        hydrateFromDetail(data.user as AdminUserDetail);
      }
      setCompanies(Array.isArray(data.companies) ? data.companies : []);
      if (data.learningSummary) {
        const ls = data.learningSummary as Partial<LearningSummary>;
        setLearningSummary({
          passedCount: ls.passedCount ?? 0,
          inProgressCount: ls.inProgressCount ?? 0,
          passedCourses: Array.isArray(ls.passedCourses)
            ? ls.passedCourses
            : [],
          inProgressCourses: Array.isArray(ls.inProgressCourses)
            ? ls.inProgressCourses
            : [],
        });
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "ไม่สามารถโหลดข้อมูลผู้ใช้งานได้",
      );
    } finally {
      setLoading(false);
    }
  }, [canAccessUsers, targetUserId, hydrateFromDetail]);

  useEffect(() => {
    void loadUserDetail();
  }, [loadUserDetail]);

  const isSelf = Boolean(
    targetUser &&
      (targetUser.id === currentUser.id || targetUserId === currentUser.id),
  );

  function toggleCompany(code: string) {
    setSelectedCompanies((prev) => {
      const exists = prev.includes(code);
      const next = exists ? prev.filter((c) => c !== code) : [...prev, code];
      if (!exists && next.length === 1) {
        setPrimaryCompany(code);
      } else if (exists && primaryCompany === code) {
        setPrimaryCompany(next[0] || "");
      }
      return next;
    });
  }

  function handleGeneratePassword() {
    const generated = generateStrongPassword(12);
    setNewPassword(generated);
    setShowPassword(true);
    setCopiedPassword(false);
  }

  async function handleCopyPassword() {
    if (!newPassword) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(newPassword);
      } else {
        const input = document.createElement("textarea");
        input.value = newPassword;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopiedPassword(true);
      window.setTimeout(() => setCopiedPassword(false), 2000);
    } catch {
      showToast("error", "ไม่สามารถคัดลอกรหัสผ่านได้ กรุณาคัดลอกด้วยตนเอง");
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!targetUser) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast("error", "กรุณาระบุชื่อ-นามสกุลผู้ใช้งาน");
      return;
    }

    const trimmedManagerEmail = managerEmail.trim().toLowerCase();
    if (
      trimmedManagerEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedManagerEmail)
    ) {
      showToast("error", "รูปแบบอีเมลผู้บังคับบัญชาไม่ถูกต้อง");
      return;
    }

    if (newPassword && newPassword.length < 6) {
      showToast("error", "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
      return;
    }

    setSaving(true);
    setToast(null);
    try {
      const payload: Record<string, unknown> = {
        name: trimmedName,
        employeeId: employeeId.trim() || null,
        phone: phone.trim() || null,
        jobTitle: jobTitle.trim() || null,
        department: department.trim() || null,
        branch: branch.trim() || null,
        managerEmail: trimmedManagerEmail || null,
        adminNote: adminNote.trim() || null,
        isActive,
        role,
        allowedCompanies: selectedCompanies,
        company:
          primaryCompany && selectedCompanies.includes(primaryCompany)
            ? primaryCompany
            : selectedCompanies[0] || targetUser.company,
      };
      if (newPassword) {
        payload.newPassword = newPassword;
      }

      const data = await fetchApi(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}`,
        "PATCH",
        payload,
      );

      if (data.user) {
        hydrateFromDetail(data.user as AdminUserDetail);
        if (isSelf) {
          setCurrentUser({
            ...currentUser,
            name: data.user.name,
            role: data.user.role,
            company: data.user.company,
            allowedCompanies: data.user.allowedCompanies,
            hasPassword: data.user.hasPassword,
          });
        }
      }
      setNewPassword("");
      setShowPassword(false);
      setCopiedPassword(false);
      showToast("success", data.message || "บันทึกการเปลี่ยนแปลงเรียบร้อยแล้ว");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการบันทึกข้อมูลผู้ใช้งาน",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSendPasswordLink() {
    if (!targetUser) return;
    setSendingLink(true);
    setToast(null);
    try {
      const data = await fetchApi(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}`,
        "POST",
        { action: "send-password-link" },
      );
      if (data.lastEmailSentAt) {
        setTargetUser((prev) =>
          prev ? { ...prev, lastEmailSentAt: String(data.lastEmailSentAt) } : prev,
        );
      }
      showToast(
        "success",
        data.message ||
          `ส่งลิงก์ตั้งรหัสผ่านไปยัง ${targetUser.email} เรียบร้อยแล้ว`,
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error
          ? err.message
          : "ไม่สามารถส่งลิงก์ตั้งรหัสผ่านทางอีเมลได้",
      );
    } finally {
      setSendingLink(false);
    }
  }

  async function handleConfirmClearPassword() {
    if (!targetUser) return;
    setClearingPassword(true);
    setToast(null);
    try {
      const data = await fetchApi(
        `/api/admin/users/${encodeURIComponent(targetUser.id)}`,
        "PATCH",
        { clearPassword: true },
      );
      if (data.user) {
        hydrateFromDetail(data.user as AdminUserDetail);
      }
      setNewPassword("");
      setShowClearConfirm(false);
      showToast(
        "success",
        data.message ||
          "ล้างรหัสผ่านเรียบร้อยแล้ว ผู้ใช้งานสามารถตั้งรหัสผ่านครั้งแรกใหม่ได้",
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "ไม่สามารถล้างรหัสผ่านได้",
      );
    } finally {
      setClearingPassword(false);
    }
  }

  async function handleLogout() {
    try {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      await fetchApi("auth/logout", "POST");
      router.replace("/");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "ออกจากระบบไม่สำเร็จ",
      );
    }
  }

  const nav: NavItem[] = [
    ["dashboard", LayoutDashboard, "ภาพรวมของฉัน"],
    ["catalog", BookOpen, "สำรวจคอร์สเรียน"],
    ["my", GraduationCap, "การเรียนรู้ของฉัน"],
    ["certificates", Award, "ใบประกาศนียบัตร"],
    ...(hasAnyAdminPermission(currentUser)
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

  return (
    <div className="app">
      <Sidebar
        user={currentUser}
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
          user={currentUser}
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

        {/* Floating Toast Notification */}
        {toast && (
          <div
            role="alert"
            className={`fixed top-20 right-4 sm:right-6 z-50 max-w-md rounded-xl px-4 py-3 shadow-lg border flex items-start gap-2.5 text-sm font-medium transition-all ${
              toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2
                size={18}
                className="text-emerald-600 shrink-0 mt-0.5"
              />
            ) : (
              <AlertCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="p-0.5 rounded-md opacity-70 hover:opacity-100 cursor-pointer shrink-0 bg-transparent"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <div className="content">
          {!canAccessUsers ? (
            <AccessDeniedState featureName="ตั้งค่าผู้ใช้งาน" />
          ) : loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs max-w-5xl mx-auto">
              <Loader2
                size={28}
                className="animate-spin text-emerald-700 mx-auto mb-3"
              />
              <p className="text-sm font-medium text-slate-600 m-0">
                กำลังโหลดข้อมูลผู้ใช้งาน...
              </p>
            </div>
          ) : loadError || !targetUser ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs max-w-xl mx-auto">
              <AlertCircle size={36} className="text-red-500 mx-auto mb-3" />
              <h2 className="text-lg font-bold text-slate-900 m-0">
                ไม่พบข้อมูลผู้ใช้งาน
              </h2>
              <p className="text-sm text-slate-500 mt-1.5 mb-5">
                {loadError ||
                  "ไม่พบบัญชีผู้ใช้งานที่ระบุ หรือบัญชีอาจถูกลบไปแล้ว"}
              </p>
              <Link
                href="/admin/users"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold transition-colors"
              >
                <ArrowLeft size={16} />
                <span>กลับไปหน้ารายชื่อผู้ใช้งาน</span>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6 max-w-5xl mx-auto">
              {/* Top Back Navigation */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link
                  href="/admin/users"
                  className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-800 transition-colors"
                >
                  <ArrowLeft size={16} />
                  <span>กลับไปหน้ารายชื่อผู้ใช้งานทั้งหมด</span>
                </Link>
                {targetUser.employeeId && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 bg-white px-3 py-1 rounded-full border border-slate-200">
                    <IdCard size={13} className="text-emerald-700" />
                    รหัสพนักงาน: {targetUser.employeeId}
                  </span>
                )}
              </div>

              {/* Profile Hero Header */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="h-2 bg-gradient-to-r from-emerald-900 via-emerald-700 to-teal-600" />
                <div className="p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    {/* Circular Avatar */}
                    <div className="relative shrink-0 self-start sm:self-center">
                      <UserAvatar
                        src={targetUser.avatarUrl}
                        name={name || targetUser.name}
                        initialsLength={2}
                        className="w-16 h-16 sm:w-18 sm:h-18 bg-gradient-to-br from-emerald-900 via-emerald-700 to-emerald-600 text-white text-xl font-bold shadow-md ring-4 ring-emerald-50"
                      />
                      <span
                        title={isActive ? "บัญชีเปิดใช้งาน" : "บัญชีปิดใช้งาน"}
                        className={`absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full ring-2 ring-white ${
                          isActive ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                      />
                    </div>

                    {/* User Identity & Badges */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 m-0 truncate">
                          {name.trim() || targetUser.name}
                        </h1>
                        {targetUser.username && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-mono text-xs font-semibold">
                            ID: {targetUser.username}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 mt-0.5 mb-2.5 truncate flex items-center gap-1.5">
                        <Mail size={14} className="text-slate-400 shrink-0" />
                        <span className="truncate">
                          {targetUser.email || "ไม่ได้ระบุอีเมล"}
                        </span>
                      </p>

                      {/* Status Badges Row */}
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Active / Inactive */}
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            isActive
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : "bg-slate-100 text-slate-600 ring-1 ring-slate-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          {isActive ? "เปิดใช้งาน (Active)" : "ปิดใช้งาน (Inactive)"}
                        </span>

                        {/* Role */}
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-900/5 text-emerald-900 ring-1 ring-emerald-900/15">
                          <ShieldCheck size={12} className="text-emerald-700" />
                          {getRoleLabel(role)}
                        </span>

                        {/* Password Status */}
                        {targetUser.hasPassword ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                            <KeyRound size={12} className="text-emerald-600" />
                            ตั้งรหัสแล้ว
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                            <KeyRound size={12} className="text-amber-600" />
                            ยังไม่ตั้งรหัส
                          </span>
                        )}

                        {/* Auth Source */}
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            targetUser.authSource === "Azure Sync"
                              ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                              : "bg-slate-100 text-slate-700 ring-1 ring-slate-200"
                          }`}
                        >
                          {targetUser.authSource === "Azure Sync" ? (
                            <Cloud size={12} className="text-sky-600" />
                          ) : (
                            <UserCheck size={12} className="text-slate-500" />
                          )}
                          {targetUser.authSource === "Azure Sync"
                            ? "Azure Sync"
                            : "Manual"}
                        </span>

                        {/* Avatar Source Badge */}
                        {targetUser.avatarUrl && (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                              targetUser.avatarSource === "microsoft"
                                ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                                : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                            }`}
                          >
                            {targetUser.avatarSource === "microsoft"
                              ? "รูปจาก Microsoft"
                              : "รูปที่อัปโหลดเอง"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Compact System Metadata Strip */}
                  <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                        <Clock size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-500">
                          เข้าสู่ระบบล่าสุด
                        </div>
                        <div className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                          {formatThaiDateTime(
                            targetUser.lastLoginAt,
                            "ยังไม่เคยเข้าสู่ระบบ",
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                        <Calendar size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-500">
                          สร้างบัญชีเมื่อ
                        </div>
                        <div className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                          {formatThaiDateTime(targetUser.createdAt, "-")}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                        <Send size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-slate-500">
                          ส่งอีเมลล่าสุด
                        </div>
                        <div className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                          {formatThaiDateTime(
                            targetUser.lastEmailSentAt,
                            "ยังไม่เคยส่ง",
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 1: ข้อมูลทั่วไป (Profile) */}
              <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                    <UserIcon size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 m-0">
                      1. ข้อมูลทั่วไป (Profile)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 mb-0">
                      จัดการข้อมูลส่วนบุคคล รหัสพนักงาน ช่องทางติดต่อ สาขา ผู้บังคับบัญชา และสถานะบัญชี
                    </p>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* ชื่อ-นามสกุล */}
                    <div>
                      <label
                        htmlFor="user-settings-name"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <UserIcon size={14} className="text-emerald-700" />
                        <span>
                          ชื่อ-นามสกุล <span className="text-red-500">*</span>
                        </span>
                      </label>
                      <input
                        id="user-settings-name"
                        type="text"
                        required
                        maxLength={100}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="เช่น สมชาย ใจดี"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>

                    {/* อีเมล Read-only */}
                    <div>
                      <label
                        htmlFor="user-settings-email"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <Mail size={14} className="text-slate-400" />
                        <span>อีเมล (Read-only)</span>
                        <Lock size={12} className="text-slate-400" />
                      </label>
                      <input
                        id="user-settings-email"
                        type="email"
                        value={targetUser.email}
                        readOnly
                        disabled
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-sm text-slate-500 cursor-not-allowed"
                      />
                      <p className="text-[11px] text-slate-400 mt-1.5 mb-0">
                        ไม่สามารถแก้ไขอีเมลได้ เพื่อป้องกันการกระทบการซิงค์บัญชีจาก Azure Entra ID
                      </p>
                    </div>

                    {/* รหัสพนักงาน */}
                    <div>
                      <label
                        htmlFor="user-settings-employee-id"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <IdCard size={14} className="text-emerald-700" />
                        <span>รหัสพนักงาน (Employee ID)</span>
                      </label>
                      <input
                        id="user-settings-employee-id"
                        type="text"
                        maxLength={60}
                        value={employeeId}
                        onChange={(e) => setEmployeeId(e.target.value)}
                        placeholder="เช่น EMP-00123"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>

                    {/* เบอร์โทรศัพท์ */}
                    <div>
                      <label
                        htmlFor="user-settings-phone"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <Phone size={14} className="text-emerald-700" />
                        <span>เบอร์โทรศัพท์ (Phone)</span>
                      </label>
                      <input
                        id="user-settings-phone"
                        type="tel"
                        maxLength={30}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="เช่น 081-234-5678"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>

                    {/* ตำแหน่ง */}
                    <div>
                      <label
                        htmlFor="user-settings-jobtitle"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <Briefcase size={14} className="text-emerald-700" />
                        <span>ตำแหน่ง (Position / Job Title)</span>
                      </label>
                      <input
                        id="user-settings-jobtitle"
                        type="text"
                        maxLength={120}
                        value={jobTitle}
                        onChange={(e) => setJobTitle(e.target.value)}
                        placeholder="เช่น เจ้าหน้าที่ฝ่ายขาย, ผู้จัดการฝ่ายบุคคล"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>

                    {/* แผนก */}
                    <div>
                      <label
                        htmlFor="user-settings-department"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <Layers size={14} className="text-emerald-700" />
                        <span>แผนก (Department)</span>
                      </label>
                      <input
                        id="user-settings-department"
                        type="text"
                        maxLength={120}
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="เช่น ฝ่ายขาย, ฝ่ายทรัพยากรบุคคล, ฝ่ายไอที"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>

                    {/* สาขา / สถานที่ทำงาน */}
                    <div>
                      <label
                        htmlFor="user-settings-branch"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <MapPin size={14} className="text-emerald-700" />
                        <span>สาขา / สถานที่ทำงาน (Branch)</span>
                      </label>
                      <input
                        id="user-settings-branch"
                        type="text"
                        maxLength={120}
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder="เช่น สำนักงานใหญ่, ท่าเรืออยุธยา, สาขารามคำแหง"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>

                    {/* อีเมลผู้บังคับบัญชา */}
                    <div>
                      <label
                        htmlFor="user-settings-manager-email"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                      >
                        <AtSign size={14} className="text-emerald-700" />
                        <span>อีเมลผู้บังคับบัญชา (Manager Email)</span>
                      </label>
                      <input
                        id="user-settings-manager-email"
                        type="email"
                        maxLength={150}
                        value={managerEmail}
                        onChange={(e) => setManagerEmail(e.target.value)}
                        placeholder="manager@age.co.th (สำหรับ CC/แจ้งเตือน)"
                        className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                      />
                    </div>
                  </div>

                  {/* Admin Note Textarea */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="user-settings-admin-note"
                        className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 !m-0"
                      >
                        <StickyNote size={14} className="text-emerald-700" />
                        <span>หมายเหตุสำหรับผู้ดูแลระบบ (Admin Note)</span>
                      </label>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {adminNote.length}/2000
                      </span>
                    </div>
                    <textarea
                      id="user-settings-admin-note"
                      rows={3}
                      maxLength={2000}
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder="บันทึกข้อมูลภายในสำหรับผู้ดูแลระบบ (ผู้ใช้ทั่วไปจะไม่เห็นข้อความนี้)"
                      className="w-full !m-0 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none resize-y min-h-[84px]"
                    />
                  </div>

                  {/* Active / Inactive Toggle */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-800">
                        สถานะบัญชีผู้ใช้งาน
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 mb-0">
                        {isActive
                          ? "บัญชีเปิดใช้งานปกติ ผู้ใช้สามารถเข้าสู่ระบบและเข้าเรียนได้"
                          : "บัญชีถูกปิดใช้งาน ผู้ใช้จะไม่สามารถเข้าสู่ระบบได้จนกว่าจะเปิดใช้งานอีกครั้ง"}
                      </p>
                      {isSelf && (
                        <p className="text-[11px] text-amber-700 mt-1 mb-0">
                          ไม่สามารถปิดการใช้งานบัญชีผู้ดูแลระบบของตนเองได้
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-xs font-semibold ${
                          isActive ? "text-emerald-700" : "text-slate-500"
                        }`}
                      >
                        {isActive
                          ? "Active (เปิดใช้งาน)"
                          : "Inactive (ปิดใช้งาน)"}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        aria-label="เปิดหรือปิดสถานะบัญชีผู้ใช้งาน"
                        disabled={isSelf}
                        onClick={() => setIsActive((prev) => !prev)}
                        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 ${
                          isActive ? "bg-emerald-700" : "bg-slate-300"
                        } ${isSelf ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                            isActive ? "translate-x-6" : "translate-x-1"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 2: สังกัดบริษัทและสิทธิ์การใช้งาน (Company & Role) */}
              <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                    <Building2 size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 m-0">
                      2. สังกัดบริษัทและสิทธิ์การใช้งาน (Company &amp; Role)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 mb-0">
                      เลือกบริษัทที่ผู้ใช้งานสังกัดหรือเข้าถึงได้ และกำหนดระดับสิทธิ์ในระบบ
                    </p>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-6">
                  {/* Multi-select Companies */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-sm font-semibold text-slate-800">
                        บริษัทที่สังกัด (เลือกได้หลายบริษัท)
                      </span>
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200">
                        เลือกแล้ว {selectedCompanies.length} บริษัท
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {companies.map((comp) => {
                        const checked = selectedCompanies.includes(comp.id);
                        const isPrimary =
                          checked &&
                          (primaryCompany === comp.id ||
                            (!selectedCompanies.includes(primaryCompany) &&
                              selectedCompanies[0] === comp.id));

                        return (
                          <div
                            key={comp.id}
                            className={`rounded-xl border p-3.5 transition-all ${
                              checked
                                ? "border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600/20"
                                : "border-slate-200 bg-white hover:border-slate-300"
                            }`}
                          >
                            <label className="flex items-start gap-3 cursor-pointer !m-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCompany(comp.id)}
                                style={{
                                  width: "16px",
                                  height: "16px",
                                  margin: "2px 0 0 0",
                                  padding: 0,
                                  accentColor: "#047857",
                                  flexShrink: 0,
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-900/5 text-slate-800">
                                    {comp.badge || comp.id}
                                  </span>
                                  {isPrimary && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-700 text-white">
                                      บริษัทหลัก
                                    </span>
                                  )}
                                </div>
                                <div className="text-sm font-semibold text-slate-900 mt-1 truncate">
                                  {comp.shortName || comp.name}
                                </div>
                                {comp.name && comp.name !== comp.shortName && (
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {comp.name}
                                  </div>
                                )}
                              </div>
                            </label>
                            {checked &&
                              !isPrimary &&
                              selectedCompanies.length > 1 && (
                                <div className="mt-2.5 pt-2 border-t border-emerald-200/60 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => setPrimaryCompany(comp.id)}
                                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer bg-transparent p-0"
                                  >
                                    ตั้งเป็นบริษัทหลัก
                                  </button>
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Role Selection */}
                  <div className="pt-5 border-t border-slate-100">
                    <div className="flex items-center gap-2 mb-3">
                      <ShieldCheck size={16} className="text-emerald-700" />
                      <span className="text-sm font-semibold text-slate-800">
                        ระดับสิทธิ์การใช้งาน (Role)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {ROLE_OPTIONS.map((opt) => {
                        const selected = role === opt.value;
                        const disabledOption =
                          isSelf && opt.value !== "admin" && role === "admin";
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={disabledOption}
                            onClick={() => setRole(opt.value)}
                            className={`text-left rounded-xl border p-4 transition-all ${
                              selected
                                ? "border-emerald-700 bg-emerald-50/60 ring-1 ring-emerald-700/20"
                                : "border-slate-200 bg-white hover:border-slate-300"
                            } ${
                              disabledOption
                                ? "opacity-50 cursor-not-allowed"
                                : "cursor-pointer"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {opt.label}
                              </span>
                              <span
                                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                  selected
                                    ? "border-emerald-700"
                                    : "border-slate-300"
                                }`}
                              >
                                {selected && (
                                  <span className="w-2 h-2 rounded-full bg-emerald-700" />
                                )}
                              </span>
                            </div>
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mt-0.5">
                              {opt.englishLabel}
                            </div>
                            <p className="text-xs text-slate-500 mt-1.5 mb-0 leading-relaxed">
                              {opt.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    {isSelf && (
                      <p className="text-[11px] text-amber-700 mt-2 mb-0">
                        ไม่สามารถลดระดับสิทธิ์ผู้ดูแลระบบของตนเองได้
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Section 3: จัดการรหัสผ่านและการส่งอีเมล (Password & Security) */}
              <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                      <KeyRound size={18} />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 m-0">
                        3. จัดการรหัสผ่านและการส่งอีเมล (Password &amp; Security)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 mb-0">
                        ตั้งรหัสผ่านใหม่ ส่งลิงก์ตั้งรหัสผ่านทางอีเมล หรือล้างรหัสผ่านเดิม
                      </p>
                    </div>
                  </div>

                  {/* Current Password Status Badge */}
                  {targetUser.hasPassword ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                        aria-hidden="true"
                      />
                      ตั้งรหัสแล้ว
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                        aria-hidden="true"
                      />
                      ยังไม่ตั้งรหัส
                    </span>
                  )}
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {/* Set New Password Input */}
                  <div>
                    <label
                      htmlFor="user-settings-new-password"
                      className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5"
                    >
                      <KeyRound size={14} className="text-emerald-700" />
                      <span>ตั้งรหัสผ่านใหม่ให้ผู้ใช้</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <input
                          id="user-settings-new-password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            setCopiedPassword(false);
                          }}
                          placeholder="กรอกรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร) หรือกดสุ่มรหัสผ่าน"
                          className="w-full !m-0 pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 font-mono focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 bg-transparent cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff size={16} />
                          ) : (
                            <Eye size={16} />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleGeneratePassword}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <Dices size={15} />
                          <span>สุ่มรหัสผ่าน</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyPassword}
                          disabled={!newPassword}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                            copiedPassword
                              ? "bg-emerald-700 text-white border-emerald-700"
                              : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                          } ${!newPassword ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                        >
                          {copiedPassword ? (
                            <>
                              <Check size={15} />
                              <span>คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy size={15} />
                              <span>คัดลอก</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 mb-0">
                      รหัสผ่านจะถูกเข้ารหัสด้วย bcrypt ก่อนบันทึกลงฐานข้อมูลเมื่อกดปุ่ม &ldquo;บันทึกการเปลี่ยนแปลง&rdquo; (เว้นว่างไว้หากไม่ต้องการเปลี่ยนรหัสผ่าน)
                    </p>
                  </div>

                  {/* Quick Security Actions + Last Email Sent Timestamp */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={!targetUser.email || sendingLink || saving}
                        onClick={handleSendPasswordLink}
                        title={
                          !targetUser.email
                            ? "บัญชีนี้ไม่ได้ระบุอีเมล จึงไม่สามารถส่งลิงก์ทางอีเมลได้"
                            : "ส่งลิงก์ตั้งรหัสผ่านทางอีเมล"
                        }
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {sendingLink ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <Mail size={15} />
                        )}
                        <span>
                          {sendingLink
                            ? "กำลังส่งอีเมล..."
                            : "ส่งลิงก์ตั้งรหัสผ่านทางอีเมล"}
                        </span>
                      </button>

                      {targetUser.lastEmailSentAt && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                          <Clock size={13} className="text-emerald-600 shrink-0" />
                          <span>
                            ส่งล่าสุดเมื่อ{" "}
                            <strong className="font-semibold text-slate-700">
                              {formatThaiDateTime(targetUser.lastEmailSentAt)}
                            </strong>
                          </span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={
                        !targetUser.hasPassword || clearingPassword || saving
                      }
                      onClick={() => setShowClearConfirm(true)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors self-start sm:self-auto ${
                        targetUser.hasPassword
                          ? "bg-white hover:bg-red-50 text-red-700 border-red-200 cursor-pointer"
                          : "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
                      }`}
                    >
                      <RotateCcw size={15} />
                      <span>ล้างรหัสผ่าน</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Section 4: สรุปการเรียน (Learning Summary - อ่านอย่างเดียว พร้อม Tab ผ่านแล้ว / กำลังเรียน) */}
              <section className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                      <BookCheck size={18} />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 m-0">
                        4. สรุปการเรียน (Learning Summary)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 mb-0">
                        ติดตามหลักสูตรที่เรียนผ่านแล้วและที่กำลังเรียนอยู่ (อ่านอย่างเดียว)
                      </p>
                    </div>
                  </div>

                  {/* Tab Switcher: ผ่านแล้ว / กำลังเรียน */}
                  <div
                    role="tablist"
                    aria-label="มุมมองสรุปการเรียน"
                    className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 self-start sm:self-auto"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={learningTab === "passed"}
                      onClick={() => setLearningTab("passed")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        learningTab === "passed"
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "bg-transparent text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Award size={13} />
                      <span>ผ่านแล้ว</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                          learningTab === "passed"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-300/60 text-slate-700"
                        }`}
                      >
                        {learningSummary.passedCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={learningTab === "in_progress"}
                      onClick={() => setLearningTab("in_progress")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        learningTab === "in_progress"
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "bg-transparent text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <PlayCircle size={13} />
                      <span>กำลังเรียน</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                          learningTab === "in_progress"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-300/60 text-slate-700"
                        }`}
                      >
                        {learningSummary.inProgressCount}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-5 sm:p-6">
                  {learningTab === "passed" ? (
                    learningSummary.passedCourses.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-8 px-4 text-center">
                        <GraduationCap
                          size={30}
                          className="text-slate-300 mx-auto mb-2"
                        />
                        <div className="text-sm font-semibold text-slate-700">
                          ยังไม่มีคอร์สที่เรียนผ่าน
                        </div>
                        <p className="text-xs text-slate-400 mt-1 mb-0">
                          เมื่อผู้ใช้งานเรียนจบและสอบผ่านหลักสูตร รายชื่อคอร์สจะปรากฏที่นี่โดยอัตโนมัติ
                        </p>
                      </div>
                    ) : (
                      <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-xl">
                        {learningSummary.passedCourses.map((course) => (
                          <div
                            key={course.courseId}
                            className="p-3.5 sm:px-4 bg-white hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80">
                                  {course.company}
                                </span>
                                <span className="text-sm font-semibold text-slate-900">
                                  {course.title}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                                <span>หมวดหมู่: {course.category}</span>
                                {course.quizScore !== null &&
                                  course.quizTotal !== null &&
                                  course.quizTotal > 0 && (
                                    <span className="text-emerald-700 font-medium">
                                      คะแนนสอบ: {course.quizScore}/
                                      {course.quizTotal}
                                    </span>
                                  )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                              <Calendar size={13} className="text-slate-400" />
                              <span>
                                ผ่านเมื่อ {formatThaiDate(course.completedAt)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )
                  ) : learningSummary.inProgressCourses.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-8 px-4 text-center">
                      <PlayCircle
                        size={30}
                        className="text-slate-300 mx-auto mb-2"
                      />
                      <div className="text-sm font-semibold text-slate-700">
                        ไม่มีคอร์สที่กำลังเรียนอยู่
                      </div>
                      <p className="text-xs text-slate-400 mt-1 mb-0">
                        คอร์สที่ผู้ใช้งานเริ่มเข้าเรียนแล้วแต่ยังไม่ผ่านเกณฑ์จะแสดงความคืบหน้าที่นี่
                      </p>
                    </div>
                  ) : (
                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-xl">
                      {learningSummary.inProgressCourses.map((course) => (
                        <div
                          key={course.courseId}
                          className="p-3.5 sm:px-4 bg-white hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 ring-1 ring-amber-200/80">
                                {course.company}
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                {course.title}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                              <span>หมวดหมู่: {course.category}</span>
                              {course.totalLessons > 0 && (
                                <span>
                                  จบแล้ว {course.completedLessons}/
                                  {course.totalLessons} บทเรียน
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 sm:w-48 shrink-0">
                            <div className="flex-1">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 mb-1">
                                <span>ความคืบหน้า</span>
                                <span className="text-emerald-700 tabular-nums">
                                  {course.progressPercent}%
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-600 transition-all"
                                  style={{
                                    width: `${Math.min(100, Math.max(4, course.progressPercent))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Sticky Bottom Action Bar */}
              <div className="sticky bottom-0 z-30 pt-2 pb-3">
                <div className="bg-white/85 backdrop-blur-md border border-slate-200/90 shadow-[0_-4px_24px_-6px_rgba(15,23,42,0.12)] rounded-2xl px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <Link
                    href="/admin/users"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-semibold transition-colors"
                  >
                    <ArrowLeft size={15} />
                    <span>กลับไปหน้ารายชื่อผู้ใช้งาน</span>
                  </Link>

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Save size={16} />
                    )}
                    <span>
                      {saving ? "กำลังบันทึก..." : "บันทึกการเปลี่ยนแปลง"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        <footer className="app-footer">
          <div>
            <strong>AGE GROUP LEARNING</strong>
            <span>สร้างโอกาสใหม่ พัฒนาองค์ความรู้ไม่สิ้นสุด</span>
          </div>
          <div className="footer-copy">© 2026 AGE Group</div>
        </footer>
      </main>

      {/* Confirmation Modal for Clear Password */}
      {showClearConfirm && targetUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-password-modal-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <RotateCcw size={20} />
              </div>
              <div>
                <h3
                  id="clear-password-modal-title"
                  className="text-base font-bold text-slate-900 m-0"
                >
                  ยืนยันการล้างรหัสผ่าน
                </h3>
                <p className="text-sm text-slate-600 mt-1 mb-0 leading-relaxed">
                  คุณต้องการล้างรหัสผ่านของ{" "}
                  <strong className="text-slate-900">{targetUser.name}</strong>{" "}
                  ({targetUser.email}) ใช่หรือไม่?
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
              รหัสผ่านเดิมจะถูกล้างออกเป็นค่าว่าง และสถานะจะเปลี่ยนเป็น{" "}
              <strong>&ldquo;ยังไม่ตั้งรหัส&rdquo;</strong>{" "}
              เพื่อให้ผู้ใช้งานสามารถกดตั้งรหัสผ่านเข้าใช้งานครั้งแรกใหม่ได้
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={clearingPassword}
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={clearingPassword}
                onClick={handleConfirmClearPassword}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-xs cursor-pointer disabled:opacity-60"
              >
                {clearingPassword && (
                  <Loader2 size={15} className="animate-spin" />
                )}
                <span>
                  {clearingPassword
                    ? "กำลังล้างรหัสผ่าน..."
                    : "ยืนยันล้างรหัสผ่าน"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        user={currentUser}
        setUser={(updated: PublicUser) => setCurrentUser(updated)}
        finishedCount={0}
        totalMinutes={0}
        certifiedCount={0}
        navigate={handleNavigate}
      />
    </div>
  );
}
