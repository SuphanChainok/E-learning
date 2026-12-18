"use client";
import { useState, useEffect, useCallback, useMemo, useRef, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  Settings,
  FolderKanban,
  Award,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import {
  type PublicUser,
  type PublicCourse,
  type Course,
  type CourseDraft,
  type Progress,
  type UserReport,
  type ApiResponses,
  type VideoProgress,
  type PdfProgress,
  type QuizSubmitResult,
  type Role,
  type View,
  type Company,
  getRoleLabel,
  normalizeRole,
  normalizeCompanyCode,
  hasSelectedCompany,
  resolveCourseCompany,
  DEFAULT_PASSING_SCORE,
  resolveCoursePassingScore,
  canManageCourses,
  isAdminRole,
  sortCoursesLatestFirst,
} from "../lib/types";
import { CompanyProvider, useCompany } from "../lib/company-context";
import { courseProgress, isCourseCompleted } from "../lib/course-progress";
import { formatLessonTitle } from "../lib/lesson-format";
import {
  isSupportedVideoFile,
  uploadVideoInChunks,
  type VideoUploadProgress,
} from "../lib/chunked-video-upload";
import Navbar from "../components/layout/Navbar";
import Sidebar, { type NavItem } from "../components/layout/Sidebar";
import EnterpriseLoader from "../components/common/EnterpriseLoader";
import ViewLoading from "../components/common/ViewLoading";
import FullScreenLoader from "../components/common/FullScreenLoader";
import AccessDeniedState from "../components/common/AccessDeniedState";
import CompanyDeletedScreen from "../components/common/CompanyDeletedScreen";
import {
  filterCoursesByAllowedCompanies,
  getEffectivePermissions,
  hasAllCompaniesAccess,
  hasAnyAdminPermission,
  hasPermission,
  PERMISSION_FLOW,
  resolveEffectiveAllowedCompanies,
  VIEW_TO_PERMISSION,
} from "../lib/permissions";

// โหลดหน้าหลัก (Dashboard / Login) แบบทันทีไม่ต้องรอ Chunk แยก เพื่อลดเวลาหน้าจอหมุนรอ
import DashboardView from "../components/views/DashboardView";
import LoginView from "../components/views/LoginView";

// Code-splitting เฉพาะหน้ารองและหน้าต่าง Modal ที่มีขนาดใหญ่
const MyCoursesView = dynamic(() => import("../components/views/MyCoursesView"), {
  loading: () => <ViewLoading text="กำลังโหลดคอร์สของฉัน..." />,
});
const CatalogView = dynamic(() => import("../components/views/CatalogView"), {
  loading: () => <ViewLoading text="กำลังโหลดคลังบทเรียน..." />,
});
const AdminView = dynamic(() => import("../components/views/AdminView"), {
  loading: () => <ViewLoading text="กำลังโหลดระบบจัดการ..." />,
});
const CertificatesView = dynamic(() => import("../components/views/CertificatesView"), {
  loading: () => <ViewLoading text="กำลังโหลดใบประกาศนียบัตร..." />,
});
const ClassroomView = dynamic(() => import("../components/views/ClassroomView"), {
  loading: () => <ViewLoading text="กำลังโหลดห้องเรียน..." />,
});
const ProfileView = dynamic(() => import("../components/views/ProfileView"), {
  loading: () => <ViewLoading text="กำลังโหลดข้อมูลโปรไฟล์..." />,
});
const ProfileModal = dynamic(() => import("../components/modals/ProfileModal"), {
  ssr: false,
});
const CertificateModal = dynamic(() => import("../components/modals/CertificateModal"), {
  ssr: false,
});
const CourseAccessModal = dynamic(() => import("../components/modals/CourseAccessModal"), {
  ssr: false,
});

function getApiEndpoint(path: string): string {
  const normalizedPath = path.startsWith("/api/")
    ? path
    : path.startsWith("/")
      ? `/api${path}`
      : `/api/${path}`;

  // ฝั่ง Client ให้ใช้ Relative Path (/api/...) เสมอ เพื่อไม่ผูกติดกับ IP เครื่อง
  if (typeof window !== "undefined") {
    return normalizedPath;
  }

  return normalizedPath;
}

async function safeParseJson(r: Response) {
  const text = await r.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      `เซิร์ฟเวอร์ตอบกลับในรูปแบบที่ไม่ใช่ JSON (HTTP ${r.status}) กรุณารีเฟรชหน้าเว็บอีกครั้ง`,
    );
  }
}

const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";
const AUTH_USER_STORAGE_KEY = "aag_cached_user";

function getStoredAuthToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function setStoredAuthSession(token?: string, user?: PublicUser | null) {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    }
    if (user) {
      window.localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage errors
  }
}

function clearStoredAuthSession() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(AUTH_USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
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

async function api<K extends keyof ApiResponses>(
  path: K,
  method?: "GET",
): Promise<ApiResponses[K]>;
async function api(
  path: string,
  method: string,
  body?: unknown,
): Promise<{
  ok: boolean;
  user: PublicUser;
  passed: boolean;
  score?: number;
  total?: number;
  percent?: number;
  passingScore?: number;
  passThreshold?: number;
  id: string;
}>;
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch(getApiEndpoint(path), {
    method,
    credentials: "same-origin",
    headers: getAuthHeaders({
      "Content-Type": "application/json",
    }),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (r.status === 401 && path !== "auth/session" && path !== "auth/login") {
    clearStoredAuthSession();
    if (typeof window !== "undefined") {
      fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      }).catch(() => { });
      if (window.location.pathname !== "/") {
        window.location.assign("/");
      }
    }
    throw Error("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
  }
  const data = await safeParseJson(r);
  if (r.status === 404 && data?.code === "COMPANY_DELETED") {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem("aag_active_company");
      } catch {}
      window.dispatchEvent(
        new CustomEvent("aag:company-deleted", {
          detail: {
            deletedCompany: String(data.deletedCompany || ""),
            hasOtherCompanies: data.hasOtherCompanies ?? true,
            availableCompaniesCount: data.availableCompaniesCount ?? 1,
          },
        }),
      );
    }
    const deletedErr = new Error(
      data.error || "ไม่พบพื้นที่การเรียนรู้นี้ — บริษัทนี้ถูกลบออกจากระบบแล้ว",
    ) as Error & { code?: string };
    deletedErr.code = "COMPANY_DELETED";
    throw deletedErr;
  }
  if (!r.ok) throw Error(data.error || data.message || "เกิดข้อผิดพลาด");
  return data;
}

async function uploadVideoFile(
  file: File,
  onProgress?: (progress: VideoUploadProgress) => void,
): Promise<{ ok: boolean; url: string; filename: string }> {
  return uploadVideoInChunks(file, {
    endpoint: getApiEndpoint("admin/upload-video"),
    prefix: "upload",
    authHeaders: getAuthHeaders(),
    onProgress,
  });
}

async function uploadCoverImage(
  file: File,
): Promise<{ ok: boolean; url: string; filename: string }> {
  // หากเป็นไฟล์วิดีโอหน้าปก ให้แบ่งส่งแบบ Chunked Upload เพื่อไม่ติดขนาดไฟล์
  if (isSupportedVideoFile(file)) {
    return uploadVideoInChunks(file, {
      endpoint: getApiEndpoint("admin/upload-video"),
      prefix: "cover",
      authHeaders: getAuthHeaders(),
    });
  }
  const formData = new FormData();
  formData.append("image", file);
  const r = await fetch(getApiEndpoint("admin/upload-image"), {
    method: "POST",
    credentials: "same-origin",
    headers: getAuthHeaders(),
    body: formData,
  });
  const data = await safeParseJson(r);
  if (!r.ok) throw Error(data.error || "อัปโหลดรูปภาพไม่สำเร็จ");
  return data;
}

function detectVideoDuration(fileOrUrl: File | string): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    const url =
      typeof fileOrUrl === "string"
        ? fileOrUrl
        : URL.createObjectURL(fileOrUrl);
    const cleanUp = () => {
      if (typeof fileOrUrl !== "string") {
        try {
          URL.revokeObjectURL(url);
        } catch { }
      }
    };
    video.onloadedmetadata = () => {
      const dur = Math.round(video.duration);
      cleanUp();
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    video.onerror = () => {
      cleanUp();
      resolve(0);
    };
    setTimeout(() => {
      cleanUp();
      resolve(0);
    }, 6000);
    video.src = url;
  });
}

const emptyCourse = (company: Company = "AGE"): CourseDraft => {
  const normCompany = normalizeCompanyCode(company) || "AGE";
  return {
    title: "",
    description: "",
    category:
      normCompany === "AAG+"
        ? "ผลิตภัณฑ์ยานยนต์"
        : normCompany === "ABM"
          ? "ผลิตภัณฑ์ชีวมวล"
          : "ความปลอดภัย",
    company: normCompany,
    companyId: normCompany,
    companyCode: normCompany,
    thumbnail:
      normCompany === "ABM"
        ? "/images/courses/abm-real-1.jpg"
        : normCompany === "AAG+"
          ? "/images/courses/aag-real-1.jpg"
          : "/images/courses/age-real-1.jpg",
    instructor:
      normCompany === "ABM"
        ? "ABM Academy"
        : normCompany === "AAG+"
          ? "AAG+ Academy"
          : normCompany === "AGE"
            ? "AGE Group Academy"
            : `${normCompany} Academy`,
    color: "mint",
    targetRole: "all",
    passingScore: DEFAULT_PASSING_SCORE,
    includeCertificateSignatory: false,
    lessons: [
      {
        title: "",
        content: "",
        minutes: 10,
        videoUrl: "",
        videoDurationSeconds: undefined,
      },
    ],
    quiz: { question: "", options: ["", "", "", ""], answer: 0 },
  };
};

export default function Academy({
  initialReady = false,
  initialUser = null,
  initialCourses = [],
  initialProgress = [],
  initialView = "dashboard",
  initialCourseId,
}: {
  initialReady?: boolean;
  initialUser?: PublicUser | null;
  initialCourses?: PublicCourse[];
  initialProgress?: Progress[];
  initialView?: View;
  initialCourseId?: string;
}) {
  const [user, setUser] = useState<PublicUser | null>(initialUser);

  return (
    <CompanyProvider user={user}>
      <AcademyContent
        user={user}
        setUser={setUser}
        initialReady={initialReady}
        initialCourses={initialCourses}
        initialProgress={initialProgress}
        initialView={initialView}
        initialCourseId={initialCourseId}
      />
    </CompanyProvider>
  );
}

function AcademyContent({
  user,
  setUser,
  initialReady = false,
  initialCourses = [],
  initialProgress = [],
  initialView = "dashboard",
  initialCourseId,
}: {
  user: PublicUser | null;
  setUser: (u: PublicUser | null) => void;
  initialReady?: boolean;
  initialCourses?: PublicCourse[];
  initialProgress?: Progress[];
  initialView?: View;
  initialCourseId?: string;
}) {
  const router = useRouter();
  const {
    activeCompany,
    setActiveCompany,
    companyInfo,
    allowedCompanies,
    companies: liveCompanies,
    deletedCompanyCode,
    refreshCompanies,
  } = useCompany();
  const [ready, setReady] = useState(initialReady),
    [demo, setDemo] = useState(false),
    [fallback, setFallback] = useState(false),
    [dbError, setDbError] = useState<string | null>(null),
    [view, setView] = useState<View>(initialView),
    [courses, setCourses] = useState<PublicCourse[]>(initialCourses),
    [progress, setProgress] = useState<Progress[]>(initialProgress),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState("ทั้งหมด"),
    [selected, setSelected] = useState<PublicCourse | null>(null),
    [lesson, setLesson] = useState(0),
    [answer, setAnswer] = useState<number | null>(null),
    [quizResult, setQuizResult] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [mobile, setMobile] = useState(false),
    [editor, setEditor] = useState<CourseDraft | null>(null),
    [uploadingIndex, setUploadingIndex] = useState<number | null>(null),
    [uploadStatus, setUploadStatus] = useState<string>(""),
    [uploadProgress, setUploadProgress] = useState<number | null>(null),
    [adminCourses, setAdminCourses] = useState<Course[]>([]),
    [users, setUsers] = useState<UserReport[]>([]),
    [showAddUser, setShowAddUser] = useState(false),
    [newUserName, setNewUserName] = useState(""),
    [newUserEmail, setNewUserEmail] = useState(""),
    [newUserPassword, setNewUserPassword] = useState(""),
    [newUserRole, setNewUserRole] = useState<Role>("employee"),
    [managingUserCourses, setManagingUserCourses] =
      useState<UserReport | null>(null),
    [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]),
    [syncingUsers, setSyncingUsers] = useState(false),
    [syncStatus, setSyncStatus] = useState(""),
    [userSearchQuery, setUserSearchQuery] = useState(""),
    [userRoleFilter, setUserRoleFilter] = useState<"all" | Role>("all"),
    [otpStep, setOtpStep] = useState<"email" | "otp">("email"),
    [otpEmail, setOtpEmail] = useState(""),
    [otpCode, setOtpCode] = useState(""),
    [otpResendCountdown, setOtpResendCountdown] = useState(0),
    [otpExpireCountdown, setOtpExpireCountdown] = useState(0),
    [otpInfoMessage, setOtpInfoMessage] = useState(""),
    [adminPasswordMode, setAdminPasswordMode] = useState(false),
    [certificate, setCertificate] = useState<PublicCourse | null>(null),
    [profileModalOpen, setProfileModalOpen] = useState(false),
    [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false),
    [dynamicCategories, setDynamicCategories] = useState<string[]>([]),
    [pendingCourseId, setPendingCourseId] = useState<string | null>(
      initialCourseId || null,
    ),
    [pendingLessonId, setPendingLessonId] = useState<string | null>(null),
    [companyDeletedState, setCompanyDeletedState] = useState<{
      deletedCompany: string;
      hasOtherCompanies: boolean;
      availableCompaniesCount: number;
    } | null>(null);

  const notify = useCallback((e: unknown) => {
    if (
      e &&
      typeof e === "object" &&
      (e as { code?: string }).code === "COMPANY_DELETED"
    ) {
      return;
    }
    setError(e instanceof Error ? e.message : String(e));
  }, []);

  // รับสัญญาณทันทีเมื่อ API หรือ Context ตรวจพบว่าบริษัทที่เปิดอยู่ถูกลบออกจากระบบ
  useEffect(() => {
    function handleCompanyDeletedEvent(event: Event) {
      const detail = (
        event as CustomEvent<{
          deletedCompany?: string;
          hasOtherCompanies?: boolean;
          availableCompaniesCount?: number;
        }>
      ).detail;
      try {
        window.localStorage.removeItem("aag_active_company");
      } catch {}
      setCourses([]);
      setProgress([]);
      setSelected(null);
      setEditor(null);
      setError("");
      setCompanyDeletedState({
        deletedCompany: detail?.deletedCompany || "",
        hasOtherCompanies: detail?.hasOtherCompanies ?? true,
        availableCompaniesCount:
          detail?.availableCompaniesCount ?? liveCompanies.length,
      });
    }
    window.addEventListener("aag:company-deleted", handleCompanyDeletedEvent);
    return () =>
      window.removeEventListener(
        "aag:company-deleted",
        handleCompanyDeletedEvent,
      );
  }, [liveCompanies.length]);

  useEffect(() => {
    if (!user || !deletedCompanyCode) return;
    try {
      window.localStorage.removeItem("aag_active_company");
    } catch {}
    setCourses([]);
    setProgress([]);
    setSelected(null);
    setEditor(null);
    setCompanyDeletedState({
      deletedCompany: deletedCompanyCode,
      hasOtherCompanies: isAdminRole(user.role)
        ? liveCompanies.length > 0
        : allowedCompanies.some((c) => liveCompanies.includes(c)),
      availableCompaniesCount: liveCompanies.length,
    });
  }, [user, deletedCompanyCode, allowedCompanies, liveCompanies]);

  const refreshCategories = useCallback(
    async (comp: Company = activeCompany) => {
      try {
        const url = comp
          ? `/api/categories?company=${encodeURIComponent(comp)}`
          : "/api/categories";
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (data?.ok) {
          const names: string[] = Array.isArray(data.names)
            ? data.names.map(String).filter(Boolean)
            : Array.isArray(data.categories)
              ? data.categories.map((c: any) => String(c?.name || "")).filter(Boolean)
              : [];
          setDynamicCategories(names);
        }
      } catch {
        // Ignore category fetch errors; course categories still render
      }
    },
    [activeCompany],
  );

  const refresh = useCallback(
    async (comp: Company = activeCompany) => {
      const coursesPath = comp
        ? `courses?company=${encodeURIComponent(comp)}`
        : "courses";
      const [c, p] = await Promise.all([
        api(coursesPath as "courses"),
        api("progress"),
        refreshCategories(comp),
      ]);
      setCourses(c.courses);
      setProgress(p.progress);
    },
    [activeCompany, refreshCategories],
  );

  const initialCompanyRef = useRef<Company>(activeCompany);
  const activeCompanyLiveRef = useRef<Company>(activeCompany);
  activeCompanyLiveRef.current = activeCompany;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const setActiveCompanyRef = useRef(setActiveCompany);
  setActiveCompanyRef.current = setActiveCompany;
  const routerRef = useRef(router);
  routerRef.current = router;
  const lastLoadedKeyRef = useRef<string>("");
  const attemptedCourseFetchRef = useRef<string>("");

  useEffect(() => {
    // ป้องกันเบราว์เซอร์ดึงหน้าหลักจาก Back-Forward Cache (bfcache) มาแสดงตอนกดปุ่มย้อนกลับ
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);

    let cancelled = false;
    let redirectingToOnboarding = false;
    const controller = new AbortController();

    // ป้องกันหน้าหมุนค้างตลอดกาลหาก API ตอบสนองช้าหรือเครือข่ายหลุด
    const abortTimer = window.setTimeout(() => {
      controller.abort();
    }, 8000);
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setReady(true);
    }, 4000);

    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("error");
    if (oauthError) {
      setError(oauthError);
      window.history.replaceState({}, "", window.location.pathname);
    }
    const rawRequestedView = params.get("view");
    const requestedView = (
      rawRequestedView === "classroom" ? "catalog" : rawRequestedView
    ) as View | null;
    if (
      requestedView &&
      ["dashboard", "catalog", "my", "certificates", "admin", "profile"].includes(
        requestedView,
      )
    ) {
      setView(requestedView);
    }
    const requestedCompany = normalizeCompanyCode(params.get("company"));
    let storedCompany = "";
    try {
      storedCompany = normalizeCompanyCode(
        window.localStorage.getItem("aag_active_company"),
      );
    } catch {
      storedCompany = "";
    }
    const bootstrapCompany = (requestedCompany ||
      storedCompany ||
      initialCompanyRef.current ||
      "AGE") as Company;
    if (requestedCompany) {
      initialCompanyRef.current = requestedCompany as Company;
      setActiveCompanyRef.current(requestedCompany as Company);
    } else if (storedCompany) {
      initialCompanyRef.current = storedCompany as Company;
    }
    const requestedCourse = String(
      params.get("courseId") || params.get("course") || initialCourseId || "",
    ).trim();
    if (requestedCourse) {
      setPendingCourseId(requestedCourse);
    }
    const requestedLesson = String(
      params.get("lessonId") || params.get("lesson") || "",
    ).trim();
    if (requestedLesson) {
      setPendingLessonId(requestedLesson);
    }
    if (params.get("create") === "1") {
      setView("admin");
      setEditor(emptyCourse(bootstrapCompany));
      window.history.replaceState({}, "", window.location.pathname);
    }

    async function initSession() {
      try {
        // ดึง Session + คอร์ส + ความคืบหน้า + หมวดหมู่ ในคำขอเดียว (ลด Waterfall เหลือ 1 Round-trip)
        const res = await fetch(
          `/api/auth/session?bootstrap=1&company=${encodeURIComponent(bootstrapCompany)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            headers: getAuthHeaders({ "Content-Type": "application/json" }),
            signal: controller.signal,
          },
        );

        // หาก Session หมดอายุ / ไม่ได้รับอนุญาต (401/403) ให้ล้าง Session เก่าแล้วกลับไปหน้าล็อกอินทันที
        if (res.status === 401 || res.status === 403) {
          clearStoredAuthSession();
          fetch("/api/auth/logout", {
            method: "POST",
            credentials: "same-origin",
          }).catch(() => { });
          if (!cancelled) {
            setUser(null);
            if (window.location.pathname !== "/") {
              routerRef.current.replace("/");
            }
          }
          return;
        }

        const sessionData = (await safeParseJson(res)) as ApiResponses["auth/session"] & {
          token?: string;
          error?: string;
          code?: string;
          deletedCompany?: string;
          hasOtherCompanies?: boolean;
          availableCompaniesCount?: number;
          courses?: PublicCourse[];
          progress?: Progress[];
          categories?: string[];
          activeCompany?: Company;
        };

        if (res.status === 404 && sessionData?.code === "COMPANY_DELETED") {
          try {
            window.localStorage.removeItem("aag_active_company");
          } catch {}
          if (!cancelled) {
            setCourses([]);
            setProgress([]);
            setSelected(null);
            setEditor(null);
            setCompanyDeletedState({
              deletedCompany: sessionData.deletedCompany || bootstrapCompany,
              hasOtherCompanies: sessionData.hasOtherCompanies ?? true,
              availableCompaniesCount: sessionData.availableCompaniesCount ?? 1,
            });
          }
          return;
        }

        if (!res.ok) {
          throw new Error(
            sessionData?.error || "ไม่สามารถตรวจสอบสถานะการเข้าสู่ระบบได้",
          );
        }

        if (cancelled) return;

        if (sessionData.user && sessionData.user.id) {
          setStoredAuthSession(sessionData.token, sessionData.user);
          if (
            !hasSelectedCompany(sessionData.user) &&
            window.location.pathname !== "/onboarding/select-company"
          ) {
            redirectingToOnboarding = true;
            routerRef.current.replace("/onboarding/select-company");
            return;
          }
          setUser(sessionData.user);
        } else {
          clearStoredAuthSession();
          setUser(null);
        }
        setDemo(Boolean(sessionData.demo));
        setFallback(Boolean(sessionData.fallback));
        if (sessionData.dbError) setDbError(sessionData.dbError);

        if (sessionData.user && sessionData.user.id) {
          const resolvedComp = (normalizeCompanyCode(sessionData.activeCompany) ||
            bootstrapCompany) as Company;
          if (Array.isArray(sessionData.courses) && Array.isArray(sessionData.progress)) {
            setCourses(sessionData.courses);
            setProgress(sessionData.progress);
            if (Array.isArray(sessionData.categories)) {
              setDynamicCategories(sessionData.categories);
            }
            prevCompanyRef.current = resolvedComp;
            lastLoadedKeyRef.current = `${sessionData.user.id}:${resolvedComp}`;
          } else {
            lastLoadedKeyRef.current = `${sessionData.user.id}:${resolvedComp}`;
            try {
              await refreshRef.current(resolvedComp);
            } catch (refreshErr) {
              lastLoadedKeyRef.current = "";
              if (!cancelled) notify(refreshErr);
            }
          }
        }
      } catch (err) {
        if (cancelled) return;
        // ล้าง Session ที่อาจเสียหาย/ค้าง แล้วแสดงหน้าล็อกอินพร้อมข้อความแจ้งเตือนแทนการหมุนค้าง
        clearStoredAuthSession();
        setUser(null);
        if (err instanceof Error && err.name === "AbortError") {
          setError("การเชื่อมต่อใช้เวลานานเกินกำหนด กรุณาลองรีเฟรชหน้าเว็บอีกครั้ง");
        } else {
          notify(err);
        }
      } finally {
        window.clearTimeout(abortTimer);
        window.clearTimeout(safetyTimer);
        if (!cancelled && !redirectingToOnboarding) {
          setReady(true);
        }
      }
    }

    void initSession();

    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      cancelled = true;
      window.clearTimeout(abortTimer);
      window.clearTimeout(safetyTimer);
      controller.abort();
    };
  }, [notify, setUser]);

  // รองรับการคลิกลิงก์คอร์สจากการแจ้งเตือน (NotificationMenu) ขณะอยู่หน้าแรกหรือหน้าจัดการหลักสูตร
  useEffect(() => {
    function handleOpenCourseEvent(event: Event) {
      const detail = (
        event as CustomEvent<{
          courseId?: string;
          lessonId?: string;
          company?: string;
          view?: View;
          forceRefresh?: boolean;
        }>
      ).detail;
      if (!detail) return;
      setEditor(null);
      if (detail.view) {
        setView(detail.view);
      } else {
        setView("catalog");
      }
      const normCompany = normalizeCompanyCode(detail.company);
      const targetComp = (normCompany ||
        activeCompanyLiveRef.current ||
        "AGE") as Company;
      if (normCompany && normCompany !== activeCompanyLiveRef.current) {
        setActiveCompanyRef.current(targetComp);
      }
      setPendingLessonId(detail.lessonId || null);
      if (detail.courseId) {
        attemptedCourseFetchRef.current = "";
        setPendingCourseId(detail.courseId);
      }
      if (detail.forceRefresh || normCompany) {
        void refreshRef.current(targetComp).catch(notify);
      }
    }
    window.addEventListener("aag:open-course", handleOpenCourseEvent);
    return () =>
      window.removeEventListener("aag:open-course", handleOpenCourseEvent);
  }, [notify]);

  // เปิดคอร์สและบทเรียนเป้าหมายอัตโนมัติเมื่อโหลดรายการคอร์สเสร็จ (จาก deep-link ?courseId=...&lessonId=...)
  useEffect(() => {
    if (!pendingCourseId) return;

    const match = courses.find((c) => c.id === pendingCourseId);
    if (match) {
      let targetIdx = 0;
      if (pendingLessonId && Array.isArray(match.lessons)) {
        const byIdIdx = match.lessons.findIndex((l) => l.id === pendingLessonId);
        if (byIdIdx >= 0) {
          targetIdx = byIdIdx;
        } else if (/^\d+$/.test(pendingLessonId)) {
          const numIdx = Number(pendingLessonId);
          if (numIdx >= 0 && numIdx < match.lessons.length) {
            targetIdx = numIdx;
          }
        }
      }

      window.scrollTo({ top: 0 });
      setEditor(null);
      setSelected(match);
      setLesson(targetIdx);
      setAnswer(null);
      setQuizResult("");
      setPendingCourseId(null);
      setPendingLessonId(null);
      attemptedCourseFetchRef.current = "";
      if (
        window.location.search.includes("course=") ||
        window.location.search.includes("courseId=") ||
        window.location.search.includes("lessonId=") ||
        window.location.pathname.startsWith("/courses/")
      ) {
        window.history.replaceState({}, "", "/");
      }
      return;
    }

    // หากยังไม่พบคอร์สใน state ปัจจุบัน (เช่น เพิ่งสร้าง/อัปเดตใหม่ หรืออยู่ต่างบริษัท) ให้ดึงข้อมูลคอร์สล่าสุด 1 ครั้ง
    if (
      ready &&
      user?.id &&
      attemptedCourseFetchRef.current !== pendingCourseId
    ) {
      attemptedCourseFetchRef.current = pendingCourseId;
      const targetComp =
        normalizeCompanyCode(
          new URLSearchParams(window.location.search).get("company"),
        ) || activeCompanyLiveRef.current;
      void refreshRef.current(targetComp as Company).catch(() => { });
    }
  }, [pendingCourseId, pendingLessonId, courses, ready, user?.id]);

  const prevCompanyRef = useRef<Company>(activeCompany);
  const currentUserId = user?.id || "";
  const isActiveCompanyAllowed =
    allowedCompanies.length === 0 || allowedCompanies.includes(activeCompany);
  useEffect(() => {
    if (!currentUserId) {
      lastLoadedKeyRef.current = "";
      return;
    }
    if (!ready || !isActiveCompanyAllowed) return;
    const companyChanged = prevCompanyRef.current !== activeCompany;
    if (companyChanged) {
      prevCompanyRef.current = activeCompany;
      if (!pendingCourseId) {
        setSelected(null);
      }
      setCategory("ทั้งหมด");
      setMobile(false);
    }
    const fetchKey = `${currentUserId}:${activeCompany}`;
    if (lastLoadedKeyRef.current === fetchKey) return;
    lastLoadedKeyRef.current = fetchKey;
    refreshRef.current(activeCompany).catch((err) => {
      lastLoadedKeyRef.current = "";
      notify(err);
    });
  }, [activeCompany, currentUserId, ready, isActiveCompanyAllowed, notify]);

  // หน้าจัดการหลักสูตร (/admin/courses หรือ /admin) ดึงเฉพาะข้อมูลคอร์ส ไม่ดึงข้อมูลรายชื่อผู้ใช้งาน
  const canManageAdminCourses = Boolean(
    user && hasPermission(user, "manage_courses"),
  );
  useEffect(() => {
    if (view === "admin" && currentUserId && canManageAdminCourses) {
      const adminPath = activeCompany
        ? `admin/courses?company=${encodeURIComponent(activeCompany)}`
        : "admin/courses";
      api(adminPath as "admin/courses")
        .then((c) => {
          setAdminCourses(c.courses);
        })
        .catch(notify);
    }
  }, [view, currentUserId, canManageAdminCourses, activeCompany, notify]);

  const pFor = (id: string) => progress.find((p) => p.courseId === id);
  const videoFor = (courseId: string, lessonId: string) =>
    pFor(courseId)?.videoProgress?.find((item) => item.lessonId === lessonId);
  const pdfFor = (courseId: string, lessonId: string) =>
    pFor(courseId)?.pdfProgress?.find((item) => item.lessonId === lessonId);

  const updatePdfProgress = useCallback((pdf: PdfProgress) => {
    setProgress((current) => {
      const existing = current.find((item) => item.courseId === pdf.courseId);
      if (!existing) {
        return [
          ...current,
          {
            userId: pdf.userId,
            courseId: pdf.courseId,
            completed: pdf.completed ? [pdf.lessonId] : [],
            pdfProgress: [pdf],
          },
        ];
      }
      return current.map((item) =>
        item.courseId !== pdf.courseId
          ? item
          : {
            ...item,
            completed: pdf.completed
              ? Array.from(new Set([...item.completed, pdf.lessonId]))
              : item.completed,
            pdfProgress: [
              ...(item.pdfProgress ?? []).filter(
                (entry) => entry.lessonId !== pdf.lessonId,
              ),
              pdf,
            ],
          },
      );
    });
  }, []);

  const updateVideoProgress = useCallback((video: VideoProgress) => {
    setProgress((current) => {
      const existing = current.find(
        (item) => item.courseId === video.courseId,
      );
      if (!existing)
        return [
          ...current,
          {
            userId: video.userId,
            courseId: video.courseId,
            completed: video.completed ? [video.lessonId] : [],
            videoProgress: [video],
          },
        ];
      return current.map((item) =>
        item.courseId !== video.courseId
          ? item
          : {
            ...item,
            completed: video.completed
              ? Array.from(new Set([...item.completed, video.lessonId]))
              : item.completed,
            videoProgress: [
              ...(item.videoProgress ?? []).filter(
                (entry) => entry.lessonId !== video.lessonId,
              ),
              video,
            ],
          },
      );
    });
  }, []);

  // Filter courses by activeCompany on frontend for immediate UI responsiveness and company isolation
  const resolveCourseComp = (c: PublicCourse) =>
    normalizeCompanyCode(c.companyId || c.company || resolveCourseCompany(c));
  const companyCourses = useMemo(() => {
    const target = normalizeCompanyCode(activeCompany);
    const list = courses.filter((c) => {
      const comp = resolveCourseComp(c);
      return comp === target || comp === "ALL" || comp === "all";
    });
    return sortCoursesLatestFirst(list);
  }, [courses, activeCompany]);

  const percent = (c: PublicCourse) => courseProgress(c, pFor(c.id)).percent;
  const isCompleted = (c: PublicCourse) => isCourseCompleted(c, pFor(c.id));
  const finished = companyCourses.filter((c) => isCompleted(c));
  const ongoing = companyCourses.filter(
    (c) => !isCompleted(c) && percent(c) > 0,
  );
  const certified = finished.filter((c) => pFor(c.id)?.passed);
  const minutes = companyCourses.reduce(
    (n, c) => n + courseProgress(c, pFor(c.id)).seconds / 60,
    0,
  );
  const searchTerm = query.trim().toLocaleLowerCase();
  const selectedCategory = category.trim() || "ทั้งหมด";
  const filtered = companyCourses.filter(
    (c) =>
      (selectedCategory === "ทั้งหมด" || c.category === selectedCategory) &&
      (!searchTerm ||
        `${c.title} ${c.description}`.toLocaleLowerCase().includes(searchTerm)),
  );
  const userSearchTerm = userSearchQuery.trim().toLocaleLowerCase();
  const filteredUsers = users.filter((u) => {
    const matchesRole =
      userRoleFilter === "all" || normalizeRole(u.role) === userRoleFilter;
    const matchesSearch =
      !userSearchTerm ||
      `${u.name} ${u.email} ${u.department || ""} ${u.jobTitle || ""}`
        .toLocaleLowerCase()
        .includes(userSearchTerm);
    return matchesRole && matchesSearch;
  });

  useEffect(() => {
    if (otpStep !== "otp") return;
    if (otpResendCountdown <= 0 && otpExpireCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setOtpResendCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      setOtpExpireCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpStep, otpResendCountdown, otpExpireCountdown]);

  async function requestOtpForEmail(targetEmail: string) {
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setError("กรุณากรอกอีเมลบริษัทของคุณ");
      return;
    }
    setBusy(true);
    setError("");
    setOtpInfoMessage("");
    try {
      const r = await fetch(getApiEndpoint("auth/send-otp"), {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "bypass-tunnel-reminder": "true",
        },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await safeParseJson(r);
      if (!r.ok) throw new Error(data.error || "ไม่สามารถส่งรหัส OTP ได้");
      setOtpEmail(data.email || cleanEmail);
      setOtpStep("otp");
      setOtpCode("");
      setOtpResendCountdown(60);
      setOtpExpireCountdown(data.expiresInSeconds || 300);
      setOtpInfoMessage(data.message || "ส่งรหัส OTP ไปยังอีเมลเรียบร้อยแล้ว");
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await requestOtpForEmail(otpEmail);
  }

  async function handleAdminPasswordLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const raw = Object.fromEntries(new FormData(e.currentTarget));
      const identifier = String(raw.identifier ?? raw.email ?? "").trim();
      const password = String(raw.password ?? "");
      const res = await fetch(getApiEndpoint("auth/login"), {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "bypass-tunnel-reminder": "true",
        },
        body: JSON.stringify({ identifier, email: identifier, password }),
      });
      const d = await safeParseJson(res);
      if (!res.ok) throw new Error(d.error || "เกิดข้อผิดพลาดในการเข้าสู่ระบบ");

      if (d.isFirstTime) {
        setError("");
        alert(d.message || "ระบบได้ส่งลิงก์สำหรับตั้งรหัสผ่านครั้งแรกไปยังอีเมลของคุณแล้ว");
        return;
      }

      if (d.user) {
        setStoredAuthSession(d.token, d.user);
        if (
          !hasSelectedCompany(d.user) &&
          window.location.pathname !== "/onboarding/select-company"
        ) {
          router.replace("/onboarding/select-company");
          return;
        }
        setUser(d.user);
        await refresh();
        window.scrollTo({ top: 0 });
      }
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("กรุณากรอกรหัส OTP ตัวเลข 6 หลัก");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await fetch(getApiEndpoint("auth/verify-otp"), {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "bypass-tunnel-reminder": "true",
        },
        body: JSON.stringify({ email: otpEmail, otp: cleanOtp }),
      });
      const data = await safeParseJson(r);
      if (!r.ok)
        throw new Error(data.error || "รหัส OTP ไม่ถูกต้องหรือหมดอายุ");
      setStoredAuthSession(data.token, data.user);
      setOtpStep("email");
      setOtpCode("");
      setOtpInfoMessage("");
      if (
        data.user &&
        !hasSelectedCompany(data.user) &&
        window.location.pathname !== "/onboarding/select-company"
      ) {
        router.replace("/onboarding/select-company");
        return;
      }
      setUser(data.user);
      await refresh();
      window.scrollTo({ top: 0 });
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    try {
      clearStoredAuthSession();
      await api("auth/logout", "POST");
      setUser(null);
      setCourses([]);
      setProgress([]);
      setFallback(false);
      setView("dashboard");
    } catch (e) {
      notify(e);
    }
  }

  function openCoursePermModal(u: UserReport) {
    const roleCourses = isAdminRole(user?.role)
      ? adminCourses
      : adminCourses.filter((c) => c.targetRole !== "admin");
    const assignableCourses = filterCoursesByAllowedCompanies(
      roleCourses,
      resolveEffectiveAllowedCompanies(u),
    );
    setManagingUserCourses(u);
    if (!u.assignedCourses || u.assignedCourses.includes("all")) {
      setSelectedCourseIds(assignableCourses.map((c) => c.id));
    } else {
      const eligibleIds = new Set(assignableCourses.map((c) => c.id));
      setSelectedCourseIds(u.assignedCourses.filter((id) => eligibleIds.has(id)));
    }
  }

  async function saveUserCoursePermissions() {
    if (!managingUserCourses) return;
    setBusy(true);
    try {
      const roleCourses = isAdminRole(user?.role)
        ? adminCourses
        : adminCourses.filter((c) => c.targetRole !== "admin");
      const effectiveAllowed =
        resolveEffectiveAllowedCompanies(managingUserCourses);
      const assignableCourses = filterCoursesByAllowedCompanies(
        roleCourses,
        effectiveAllowed,
      );
      const eligibleIds = new Set(assignableCourses.map((c) => c.id));
      const cleanSelected = selectedCourseIds.filter((id) => eligibleIds.has(id));
      const hasFullCompanyAccess =
        effectiveAllowed === null ||
        hasAllCompaniesAccess(effectiveAllowed, ["AGE", "ABM", "AAG+"]);
      const isAll =
        hasFullCompanyAccess &&
        assignableCourses.length > 0 &&
        cleanSelected.length === assignableCourses.length;
      const toSave = isAll ? ["all"] : cleanSelected;
      await api("admin/users", "PUT", {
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
      if (user && user.id === managingUserCourses.id) {
        setUser({ ...user, assignedCourses: toSave });
        await refresh();
      }
      setManagingUserCourses(null);
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  function navigate(v: View) {
    if (v === "profile") {
      setProfileModalOpen(true);
      setMobile(false);
      return;
    }
    window.scrollTo({ top: 0 });
    setView(v);
    setSelected(null);
    setEditor(null);
    setMobile(false);
    setQuery("");
    setError("");
    // ตรวจสอบกับเซิร์ฟเวอร์ทุกครั้งที่เปลี่ยนเมนู เพื่อให้ตัดออกจากหน้า Dashboard ทันทีหากบริษัทถูกลบระหว่างเปิดหน้าค้างไว้
    if (user?.id) {
      void refreshCompanies();
      void refreshRef.current(activeCompanyLiveRef.current).catch(notify);
    }
  }

  function openCertificatePage(course: PublicCourse) {
    navigate("certificates");
    setCertificate(course);
  }

  function openCreateCourseModal() {
    window.scrollTo({ top: 0 });
    setSelected(null);
    setView("admin");
    setEditor(emptyCourse(activeCompany));
    setMobile(false);
    setError("");
  }

  function openCourse(c: PublicCourse, targetLessonIndex?: number) {
    window.scrollTo({ top: 0 });
    setSelected(c);
    if (
      typeof targetLessonIndex === "number" &&
      targetLessonIndex >= 0 &&
      targetLessonIndex < c.lessons.length
    ) {
      setLesson(targetLessonIndex);
    } else {
      setLesson(
        Math.max(
          0,
          c.lessons.findIndex((l) => !pFor(c.id)?.completed?.includes(l.id)),
        ),
      );
    }
    setAnswer(null);
    setQuizResult("");
    setError("");
  }

  async function complete() {
    if (!selected) return;
    setBusy(true);
    try {
      await api("progress", "POST", {
        courseId: selected.id,
        lessonId: selected.lessons[lesson].id,
      });
      await refresh();
      if (lesson < selected.lessons.length - 1) setLesson(lesson + 1);
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  }

  async function submitQuiz(
    submittedAnswers?: number[],
  ): Promise<QuizSubmitResult | null> {
    if (!selected) return null;
    setBusy(true);
    try {
      const answersArray = Array.isArray(submittedAnswers)
        ? submittedAnswers
        : typeof answer === "number"
          ? [answer]
          : [];
      const d = await api("quiz", "POST", {
        courseId: selected.id,
        answer: answersArray[0] ?? answer,
        answers: answersArray,
      });
      const total = typeof d.total === "number" ? d.total : Math.max(1, answersArray.length);
      const score = typeof d.score === "number" ? d.score : d.passed ? total : 0;
      const pct =
        typeof d.percent === "number"
          ? d.percent
          : total > 0
            ? Math.round((score / total) * 100)
            : 0;
      const passingScore =
        typeof d.passingScore === "number"
          ? d.passingScore
          : typeof d.passThreshold === "number"
            ? d.passThreshold
            : resolveCoursePassingScore(selected);

      const result: QuizSubmitResult = {
        passed: Boolean(d.passed),
        score,
        total,
        percent: pct,
        passingScore,
        passThreshold: passingScore,
      };
      setQuizResult(
        result.passed
          ? `ผ่านแบบทดสอบแล้ว! ได้ ${result.score}/${result.total} คะแนน (${result.percent}% · เกณฑ์ผ่าน ${result.passingScore}%) ใบประกาศนียบัตรของคุณพร้อมแล้ว`
          : `ยังไม่ผ่านเกณฑ์ (ได้ ${result.score}/${result.total} คะแนน · ${result.percent}% — ต้องการอย่างน้อย ${result.passingScore}%) ลองทบทวนบทเรียนแล้วตอบอีกครั้ง`,
      );
      await refresh();
      return result;
    } catch (e) {
      notify(e);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleSingleVideoUpload(index: number, file: File) {
    if (!editor) return;
    setUploadingIndex(index);
    setUploadProgress(0);
    setUploadStatus(`กำลังอัปโหลด ${file.name}… 0%`);
    try {
      const [duration, uploadRes] = await Promise.all([
        detectVideoDuration(file),
        uploadVideoFile(file, (progress) => {
          setUploadProgress(progress.percent);
          setUploadStatus(
            `กำลังอัปโหลด ${file.name}… ${progress.percent}%`,
          );
        }),
      ]);
      const cleanTitle = formatLessonTitle(file.name, index);
      const durSeconds = duration > 0 ? duration : 60;
      const durMinutes = Math.max(1, Math.ceil(durSeconds / 60));
      setEditor((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          lessons: prev.lessons.map((l, j) => {
            if (j !== index) return l;
            return {
              ...l,
              title: l.title.trim() ? l.title : cleanTitle,
              content: l.content.trim()
                ? l.content
                : "กรุณารับชมวิดีโอบทเรียนให้จบเพื่อบันทึกความคืบหน้าการเรียนรู้",
              videoUrl: uploadRes.url,
              videoDurationSeconds: durSeconds,
              minutes: durMinutes,
            };
          }),
        };
      });
    } catch (e) {
      notify(e);
    } finally {
      setUploadingIndex(null);
      setUploadProgress(null);
      setUploadStatus("");
    }
  }

  async function handleBatchVideoUpload(files: FileList | File[]) {
    if (!editor || !files.length) return;
    setUploadingIndex(-1);
    setUploadProgress(0);
    try {
      const newLessons: CourseDraft["lessons"] = [];
      const fileList = Array.from(files);
      const totalBatchBytes = fileList.reduce((sum, f) => sum + f.size, 0);
      let completedBytesBeforeCurrent = 0;

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        setUploadStatus(
          `กำลังนำเข้า (${i + 1}/${fileList.length}): ${file.name}… 0%`,
        );
        const [duration, uploadRes] = await Promise.all([
          detectVideoDuration(file),
          uploadVideoFile(file, (progress) => {
            const overallBytes =
              completedBytesBeforeCurrent + progress.uploadedBytes;
            const overallPercent =
              totalBatchBytes > 0
                ? Math.min(100, Math.round((overallBytes / totalBatchBytes) * 100))
                : Math.round(((i + 1) / fileList.length) * 100);
            setUploadProgress(overallPercent);
            setUploadStatus(
              `กำลังนำเข้า (${i + 1}/${fileList.length}): ${file.name}… ${progress.percent}%`,
            );
          }),
        ]);
        completedBytesBeforeCurrent += file.size;
        const cleanTitle = formatLessonTitle(file.name, i);
        const durSeconds = duration > 0 ? duration : 60;
        newLessons.push({
          title: cleanTitle,
          content: "กรุณารับชมวิดีโอบทเรียนให้จบเพื่อบันทึกความคืบหน้าการเรียนรู้",
          minutes: Math.max(1, Math.ceil(durSeconds / 60)),
          videoUrl: uploadRes.url,
          videoDurationSeconds: durSeconds,
        });
      }
      setEditor((prev) => {
        if (!prev) return null;
        const isDefaultSingle =
          prev.lessons.length === 1 &&
          !prev.lessons[0].title.trim() &&
          !prev.lessons[0].content.trim() &&
          !prev.lessons[0].videoUrl;
        return {
          ...prev,
          lessons: isDefaultSingle
            ? newLessons
            : [...prev.lessons, ...newLessons],
        };
      });
    } catch (e) {
      notify(e);
    } finally {
      setUploadingIndex(null);
      setUploadProgress(null);
      setUploadStatus("");
    }
  }

  function autoFillQuiz() {
    if (!editor) return;
    const courseTitle = editor.title.trim() || "หลักสูตรนี้";
    setEditor({
      ...editor,
      quiz: {
        question: `ข้อใดคือเป้าหมายสำคัญของการเรียนรู้ในหลักสูตร "${courseTitle}"?`,
        options: [
          "การทำความเข้าใจและนำทักษะไปประยุกต์ใช้จริงในการทำงาน",
          "การท่องจำเนื้อหาเพียงเพื่อผ่านแบบทดสอบเท่านั้น",
          "การทำงานตามความเคยชินเดิมโดยไม่ปรับใช้สิ่งที่เรียนรู้",
        ],
        answer: 0,
      },
    });
  }

  function autoFillCourseTemplate() {
    if (!editor) return;
    setEditor({
      ...editor,
      title:
        editor.title.trim() ||
        "การทำงานร่วมกันและการสื่อสารอย่างมีประสิทธิภาพ",
      description:
        editor.description.trim() ||
        "เรียนรู้แนวทางการสื่อสาร การให้ feedback ที่สร้างสรรค์ และการบริหารเวลาเพื่อเพิ่มประสิทธิผลของทีม",
      category: editor.category || "พัฒนาตนเอง",
      instructor: editor.instructor.trim() || "ทีม People & Culture",
      color: editor.color || "mint",
      targetRole: editor.targetRole || "all",
      lessons: editor.lessons.map((l, i) => ({
        ...l,
        title: l.title.trim() || `บทที่ ${i + 1}: พื้นฐานการทำงานเป็นทีม`,
        content:
          l.content.trim() ||
          "ทำความเข้าใจบทบาทของตนเองในทีม สื่อสารอย่างตรงไปตรงมา และรับฟังความคิดเห็นเพื่อเป้าหมายร่วมกัน",
      })),
      quiz: editor.quiz.question.trim()
        ? editor.quiz
        : {
          question: "การสื่อสารที่มีประสิทธิภาพในทีมควรเริ่มต้นจากสิ่งใด?",
          options: [
            "การรับฟังอย่างตั้งใจและเข้าใจเป้าหมายร่วมกัน",
            "การสั่งการโดยไม่ต้องรอฟังข้อเสนอแนะ",
            "การหลีกเลี่ยงการพูดคุยเมื่อเกิดปัญหา",
          ],
          answer: 0,
        },
    });
  }

  function duplicateLesson(index: number) {
    if (!editor) return;
    const target = editor.lessons[index];
    const clone = {
      ...target,
      title: target.title ? `${target.title} (สำเนา)` : "บทเรียนใหม่",
    };
    const nextLessons = [...editor.lessons];
    nextLessons.splice(index + 1, 0, clone);
    setEditor({ ...editor, lessons: nextLessons });
  }

  async function saveCourse(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editor) return;
    setBusy(true);
    setError("");
    try {
      const targetCompany: Company =
        normalizeCompanyCode(
          editor.company || editor.companyCode || editor.companyId || activeCompany,
        ) || normalizeCompanyCode(activeCompany);

      const rawQuizzes =
        editor.quizzes && editor.quizzes.length > 0
          ? editor.quizzes
          : [editor.quiz];
      const normalizedQuizzes = rawQuizzes.map((q) => {
        const opts = Array.isArray(q.options)
          ? q.options.map((o) => String(o ?? "").trim())
          : [];
        const safeAns =
          typeof q.answer === "number" &&
            Number.isInteger(q.answer) &&
            q.answer >= 0 &&
            q.answer < opts.length
            ? q.answer
            : 0;
        return {
          question: String(q.question ?? "").trim(),
          options: opts,
          answer: safeAns,
        };
      });

      // ป้องกันการส่งไฟล์วิดีโอแบบ Base64 ปนไปใน JSON Payload ตอนบันทึกคอร์ส
      const hasBase64Video =
        editor.lessons.some((l) =>
          String(l.videoUrl || "").trim().toLowerCase().startsWith("data:video"),
        ) ||
        String(editor.thumbnail || "").trim().toLowerCase().startsWith("data:video");
      if (hasBase64Video) {
        throw new Error(
          "ตรวจพบข้อมูลวิดีโอแบบ Base64 กรุณาอัปโหลดไฟล์วิดีโอผ่านปุ่มอัปโหลดก่อนบันทึกคอร์ส",
        );
      }

      const normalizedPassingScore =
        editor.passingScore === undefined ||
        editor.passingScore === null ||
        String(editor.passingScore).trim() === ""
          ? DEFAULT_PASSING_SCORE
          : Math.round(Number(editor.passingScore));

      const includeSignatory =
        typeof editor.includeCertificateSignatory === "boolean"
          ? editor.includeCertificateSignatory
          : Boolean(
              editor.certificateSignatoryName?.trim() ||
                editor.certificateSignatoryTitle?.trim() ||
                editor.certificateSignatureUrl?.trim(),
            );

      const coursePayload: CourseDraft = {
        ...editor,
        company: targetCompany,
        companyId: targetCompany,
        companyCode: targetCompany,
        passingScore: normalizedPassingScore,
        includeCertificateSignatory: includeSignatory,
        certificateSignatoryName: includeSignatory
          ? editor.certificateSignatoryName?.trim() || undefined
          : undefined,
        certificateSignatoryTitle: includeSignatory
          ? editor.certificateSignatoryTitle?.trim() || undefined
          : undefined,
        certificateSignatureUrl: includeSignatory
          ? editor.certificateSignatureUrl?.trim() || undefined
          : undefined,
        quiz: normalizedQuizzes[0],
        quizzes: normalizedQuizzes,
        thumbnail: editor.thumbnail?.trim() || undefined,
      };

      await api("admin/courses", editor.id ? "PUT" : "POST", coursePayload);

      if (
        targetCompany &&
        normalizeCompanyCode(activeCompany) !== targetCompany &&
        isAdminRole(user?.role)
      ) {
        setActiveCompany(targetCompany);
      }

      const adminPath = targetCompany
        ? `admin/courses?company=${encodeURIComponent(targetCompany)}`
        : "admin/courses";

      const [, adminRes] = await Promise.all([
        refresh(targetCompany),
        api(adminPath as "admin/courses"),
        refreshCompanies(),
      ]);
      setAdminCourses(adminRes.courses);
      setEditor(null);
      router.refresh();
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : String(err || "บันทึกคอร์สไม่สำเร็จ");
      setError(message);
      throw new Error(message);
    } finally {
      setBusy(false);
    }
  }

  async function removeCourse(c: Course) {
    if (!window.confirm("ลบคอร์ส “" + c.title + "” หรือไม่?")) return;
    setBusy(true);
    try {
      await api("admin/courses/" + c.id, "DELETE");
      const targetCompany = normalizeCompanyCode(activeCompany);
      const adminPath = targetCompany
        ? `admin/courses?company=${encodeURIComponent(targetCompany)}`
        : "admin/courses";
      const [, adminRes] = await Promise.all([
        refresh(targetCompany),
        api(adminPath as "admin/courses"),
        refreshCompanies(),
      ]);
      setAdminCourses(adminRes.courses);
    } catch (e) {
      notify(e);
    } finally {
      setBusy(false);
    }
  }

  function exportReport() {
    const isAdmin = isAdminRole(user?.role);
    const targetUsers = isAdmin
      ? users
      : users.filter((u) => normalizeRole(u.role) === "employee");
    const rows = [
      isAdmin
        ? ["ชื่อ", "อีเมล", "สิทธิ์", "คอร์สที่ผ่าน"]
        : ["ชื่อผู้เข้าอบรม", "อีเมล", "แผนก/ตำแหน่ง", "คอร์สที่ผ่าน"],
      ...targetUsers.map((u) => [
        u.name,
        u.email,
        isAdmin
          ? getRoleLabel(u.role)
          : [u.jobTitle, u.department].filter(Boolean).join(" / ") || "-",
        u.progress.filter(
          (p) => p.passed && courses.some((c) => c.id === p.courseId),
        ).length,
      ]),
    ];
    const csv =
      "\uFEFF" +
      rows
        .map((r) =>
          r
            .map(
              (x) =>
                '"' +
                String(x)
                  .replace(/^[=+@-]/, "'")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "age-group-learning-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleAddUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("admin/users", "POST", {
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
      });
      const r = await api("admin/report");
      setUsers(r.users);
      setShowAddUser(false);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserRole("employee");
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
      const res = await fetch(getApiEndpoint("sync-users"), {
        method: "POST",
        credentials: "same-origin",
        headers: { "bypass-tunnel-reminder": "true" },
      });
      const data = await safeParseJson(res);
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "ซิงค์ข้อมูลผู้ใช้ไม่สำเร็จ");
      }
      setSyncStatus(
        `ซิงค์สำเร็จ (ทั้งหมด ${data.totalFetched} คน · เพิ่มใหม่ ${data.inserted} · อัปเดต ${data.updated})`,
      );
      const r = await api("admin/report");
      setUsers(r.users);
    } catch (err) {
      notify(err);
    } finally {
      setSyncingUsers(false);
    }
  }

  async function handleRoleChange(userId: string, newRole: Role) {
    try {
      setBusy(true);
      await api("admin/users", "PUT", {
        userId,
        role: newRole,
      });
      setUsers((prev) =>
        prev.map((item) =>
          item.id === userId ? { ...item, role: newRole } : item,
        ),
      );
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(u: UserReport) {
    const label = u.email || u.username || u.id;
    if (
      !window.confirm(
        `ต้องการลบผู้ใช้งาน "${u.name}" (${label}) ออกจากระบบหรือไม่?`,
      )
    )
      return;
    setBusy(true);
    try {
      await api(
        "admin/users/" + encodeURIComponent(u.id || u.email || u.username || ""),
        "DELETE",
      );
      setUsers((prev) =>
        prev.filter((item) => {
          if (u.id && item.id) return item.id !== u.id;
          if (u.email && item.email) return item.email !== u.email;
          if (u.username && item.username) return item.username !== u.username;
          return item !== u;
        }),
      );
    } catch (err) {
      notify(err);
    } finally {
      setBusy(false);
    }
  }

  if (companyDeletedState) {
    return (
      <CompanyDeletedScreen
        deletedCompany={companyDeletedState.deletedCompany}
        hasOtherCompanies={companyDeletedState.hasOtherCompanies}
        availableCompaniesCount={companyDeletedState.availableCompaniesCount}
        onAfterClear={() => setCompanyDeletedState(null)}
      />
    );
  }

  if (!ready)
    return (
      <FullScreenLoader
        text="กำลังเตรียมพื้นที่เรียนรู้ของคุณ..."
        subtext="กรุณารอสักครู่ ระบบกำลังยืนยันความปลอดภัยและจัดเตรียมหลักสูตร"
        logoUrl={companyInfo?.logoPath || "/images/logos/age-logo.png"}
      />
    );

  if (!user)
    return (
      <LoginView
        adminPasswordMode={adminPasswordMode}
        setAdminPasswordMode={setAdminPasswordMode}
        otpStep={otpStep}
        setOtpStep={setOtpStep}
        otpEmail={otpEmail}
        setOtpEmail={setOtpEmail}
        otpCode={otpCode}
        setOtpCode={setOtpCode}
        otpResendCountdown={otpResendCountdown}
        otpExpireCountdown={otpExpireCountdown}
        otpInfoMessage={otpInfoMessage}
        setOtpInfoMessage={setOtpInfoMessage}
        error={error}
        setError={setError}
        busy={busy}
        demo={demo}
        fallback={fallback}
        dbError={dbError}
        handleAdminPasswordLogin={handleAdminPasswordLogin}
        handleSendOtp={handleSendOtp}
        handleVerifyOtp={handleVerifyOtp}
        requestOtpForEmail={requestOtpForEmail}
      />
    );

  const hasSystemAdminMenu =
    isAdminRole(user.role) ||
    hasPermission(user, "manage_users") ||
    hasPermission(user, "manage_companies") ||
    hasPermission(user, "manage_permissions");

  const nav: NavItem[] = [
    ["dashboard", LayoutDashboard, "ภาพรวมของฉัน"],
    ["catalog", BookOpen, "สำรวจคอร์สเรียน"],
    ["my", GraduationCap, "การเรียนรู้ของฉัน"],
    ["certificates", Award, "ใบประกาศนียบัตร"],
    ...(hasAnyAdminPermission(user)
      ? [
        [
          "admin",
          hasSystemAdminMenu ? Settings : FolderKanban,
          hasSystemAdminMenu ? "จัดการระบบ" : "จัดการหลักสูตร",
        ] as NavItem,
      ]
      : []),
  ];

  const activeViewPermission = VIEW_TO_PERMISSION[view];
  const isActiveViewAllowed =
    !activeViewPermission || hasPermission(user, activeViewPermission);
  const activeViewPermissionLabel = activeViewPermission
    ? PERMISSION_FLOW.find((item) => item.key === activeViewPermission)?.label
    : undefined;

  const navigateToFirstAllowedView = () => {
    const perms = getEffectivePermissions(user);
    if (perms.includes("dashboard")) {
      navigate("dashboard");
      return;
    }
    if (perms.includes("catalog")) {
      navigate("catalog");
      return;
    }
    if (perms.includes("my_learning")) {
      navigate("my");
      return;
    }
    if (perms.includes("certificates")) {
      navigate("certificates");
      return;
    }
    navigate("profile");
  };

  return (
    <div className="app">
      <Sidebar
        user={user}
        view={view}
        nav={nav}
        coursesCount={companyCourses.length}
        editor={editor}
        mobile={mobile}
        setMobile={setMobile}
        navigate={navigate}
        openCreateCourseModal={openCreateCourseModal}
        onLogout={handleLogout}
        openProfileModal={() => setProfileModalOpen(true)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />
      <div
        className={`main-area ${isSidebarCollapsed ? "collapsed lg:ml-20" : "lg:ml-64"
          } transition-all duration-300 ease-in-out`}
      >
        <Navbar
          user={user}
          view={view}
          nav={nav}
          selected={selected}
          mobile={mobile}
          setMobile={setMobile}
          demo={demo}
          fallback={fallback}
          navigate={navigate}
          openProfileModal={() => setProfileModalOpen(true)}
          onLogout={handleLogout}
          isCollapsed={isSidebarCollapsed}
        />
        <main className="content pt-20 md:pt-24">
          {fallback && (
            <div className="error" role="status">
              <div>
                <b>ฐานข้อมูลยังเชื่อมต่อไม่ได้:</b> กำลังแสดงคอร์สตัวอย่างและข้อมูลในหน่วยความจำชั่วคราว ข้อมูลที่เปลี่ยนแปลงจะไม่ถูกบันทึกถาวร
              </div>
              {dbError && (
                <div className="mt-2 text-xs font-mono bg-red-950/10 p-2 rounded border border-red-400/30 break-all text-red-900">
                  <b>สาเหตุข้อผิดพลาดจากเซิร์ฟเวอร์:</b> {dbError}
                </div>
              )}
            </div>
          )}
          {error && (
            <div className="error" role="alert">
              {error}
              <button aria-label="ปิดข้อความ" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          <div
            key={selected ? `classroom-${selected.id}` : view}
            className="view-container animate-fade-slide"
          >
            {selected ? (
              <ClassroomView
                user={user}
                selected={selected}
                setSelected={setSelected}
                lesson={lesson}
                setLesson={setLesson}
                busy={busy}
                answer={answer}
                setAnswer={setAnswer}
                quizResult={quizResult}
                pFor={pFor}
                videoFor={videoFor}
                updateVideoProgress={updateVideoProgress}
                pdfFor={pdfFor}
                updatePdfProgress={updatePdfProgress}
                percent={percent}
                complete={complete}
                submitQuiz={submitQuiz}
                onOpenCertificate={openCertificatePage}
                notify={notify}
              />
            ) : !isActiveViewAllowed ? (
              <AccessDeniedState
                featureName={activeViewPermissionLabel}
                onGoBack={navigateToFirstAllowedView}
              />
            ) : view === "admin" ? (
              <AdminView
                user={user}
                courses={companyCourses}
                adminCourses={adminCourses}
                users={users}
                filteredUsers={filteredUsers}
                editor={editor}
                setEditor={setEditor}
                emptyCourse={emptyCourse}
                busy={busy}
                uploadingIndex={uploadingIndex}
                uploadStatus={uploadStatus}
                uploadProgress={uploadProgress}
                uploadCoverImage={uploadCoverImage}
                saveCourse={saveCourse}
                removeCourse={removeCourse}
                autoFillCourseTemplate={autoFillCourseTemplate}
                autoFillQuiz={autoFillQuiz}
                duplicateLesson={duplicateLesson}
                handleSingleVideoUpload={handleSingleVideoUpload}
                handleBatchVideoUpload={handleBatchVideoUpload}
                detectVideoDuration={detectVideoDuration}
                showAddUser={showAddUser}
                setShowAddUser={setShowAddUser}
                newUserName={newUserName}
                setNewUserName={setNewUserName}
                newUserEmail={newUserEmail}
                setNewUserEmail={setNewUserEmail}
                newUserPassword={newUserPassword}
                setNewUserPassword={setNewUserPassword}
                newUserRole={newUserRole}
                setNewUserRole={setNewUserRole}
                handleAddUser={handleAddUser}
                syncingUsers={syncingUsers}
                syncStatus={syncStatus}
                handleSyncUsers={handleSyncUsers}
                exportReport={exportReport}
                userSearchQuery={userSearchQuery}
                setUserSearchQuery={setUserSearchQuery}
                userRoleFilter={userRoleFilter}
                setUserRoleFilter={setUserRoleFilter}
                handleRoleChange={handleRoleChange}
                openCoursePermModal={openCoursePermModal}
                handleDeleteUser={handleDeleteUser}
              />
            ) : view === "certificates" ? (
              <CertificatesView
                user={user}
                certified={certified}
                setCertificate={setCertificate}
                navigate={navigate}
              />
            ) : view === "dashboard" ? (
              <DashboardView
                user={user}
                courses={companyCourses}
                filtered={filtered}
                ongoing={ongoing}
                finished={finished}
                minutes={minutes}
                category={category}
                setCategory={setCategory}
                dynamicCategories={dynamicCategories}
                setQuery={setQuery}
                percent={percent}
                isCompleted={isCompleted}
                openCourse={openCourse}
                navigate={navigate}
              />
            ) : view === "my" ? (
              <MyCoursesView
                user={user}
                courses={companyCourses}
                filtered={filtered}
                certified={certified}
                minutes={minutes}
                query={query}
                setQuery={setQuery}
                category={category}
                setCategory={setCategory}
                percent={percent}
                isCompleted={isCompleted}
                openCourse={openCourse}
                setCertificate={setCertificate}
                navigate={navigate}
              />
            ) : view === "profile" ? (
              <ProfileView
                user={user}
                setUser={(updated) => setUser(updated)}
                finishedCount={finished.length}
                totalMinutes={minutes}
                certifiedCount={certified.length}
                navigate={navigate}
              />
            ) : (
              <CatalogView
                courses={companyCourses}
                filtered={filtered}
                query={query}
                setQuery={setQuery}
                category={category}
                setCategory={setCategory}
                dynamicCategories={dynamicCategories}
                percent={percent}
                isCompleted={isCompleted}
                openCourse={openCourse}
              />
            )}
          </div>
          <footer>
            AGE GROUP LEARNING{" "}
            <span>สร้างโอกาสใหม่ ด้วยการเรียนรู้ไม่สิ้นสุด</span>
            <small>© {new Date().getFullYear()} AGE Group</small>
          </footer>
        </main>
      </div>
      <CourseAccessModal
        managingUserCourses={managingUserCourses}
        setManagingUserCourses={setManagingUserCourses}
        adminCourses={
          isAdminRole(user.role)
            ? adminCourses
            : adminCourses.filter((c) => c.targetRole !== "admin")
        }
        selectedCourseIds={selectedCourseIds}
        setSelectedCourseIds={setSelectedCourseIds}
        busy={busy}
        saveUserCoursePermissions={saveUserCoursePermissions}
      />
      <CertificateModal
        certificate={certificate}
        user={user}
        demo={demo}
        pFor={pFor}
        onClose={() => setCertificate(null)}
      />
      <ProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        user={user}
        setUser={(updated) => setUser(updated)}
        finishedCount={finished.length}
        totalMinutes={minutes}
        certifiedCount={certified.length}
        navigate={navigate}
      />
    </div>
  );
}
