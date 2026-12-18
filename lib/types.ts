export type PrimaryRole = "admin" | "manager" | "employee";
export type Role =
  | PrimaryRole
  | "learner"
  | "student"
  | "instructor"
  | "super_admin";
export type View = "dashboard" | "catalog" | "my" | "certificates" | "admin" | "profile";

export type Company = string;
export const COMPANIES: Company[] = ["ABM", "AGE", "AAG+"];

export { type CompanyConfig, COMPANIES_CONFIG } from "./company-config.ts";
import { type CompanyConfig, COMPANIES_CONFIG } from "./company-config.ts";
export type CompanyInfo = CompanyConfig;
export const COMPANIES_INFO: Record<Company, CompanyInfo> = COMPANIES_CONFIG;

export function normalizeCompanyCode(code?: string | null): string {
  if (!code) return "";
  const upper = String(code).trim().toUpperCase();
  if (upper === "AAG" || upper === "AAG+") {
    return "AAG+";
  }
  return upper;
}

export function getUserPrimaryCompany(
  user:
    | {
        company?: string | null;
        companyId?: string | null;
        allowedCompanies?: readonly string[] | null;
      }
    | null
    | undefined,
): string {
  if (!user) return "";
  const direct = normalizeCompanyCode(user.companyId || user.company || "");
  if (direct && direct !== "ALL") return direct;
  if (Array.isArray(user.allowedCompanies)) {
    for (const item of user.allowedCompanies) {
      const code = normalizeCompanyCode(item);
      if (code && code !== "ALL") return code;
    }
  }
  return "";
}

export function hasSelectedCompany(
  user:
    | {
        company?: string | null;
        companyId?: string | null;
        allowedCompanies?: readonly string[] | null;
      }
    | null
    | undefined,
): boolean {
  return Boolean(getUserPrimaryCompany(user));
}

export function resolveCourseCompany(c: {
  id?: string;
  company?: Company | string;
  companyId?: string;
  companyCode?: string;
}): Company {
  const raw = normalizeCompanyCode(c.company || c.companyCode || c.companyId);
  if (raw) {
    return raw as Company;
  }
  if (c.id?.includes("aag") || c.id?.includes("video-learning")) return "AAG+";
  if (c.id?.includes("cyber") || c.id?.includes("abm")) return "ABM";
  return "AGE";
}

export const DEFAULT_BUILTIN_COURSE_IDS = new Set([
  "video-learning-demo",
  "aag-zeekr",
  "aag-sales",
  "aag-ev-battery",
  "abm-biomass",
  "abm-qc",
  "age-safety",
  "age-logistics",
  "welcome-aag",
  "digital-productivity",
  "cyber-awareness",
  "communication",
]);

export function getCourseSortTime(c: { id: string; createdAt?: string }): number {
  if (c.createdAt) {
    const t = new Date(c.createdAt).getTime();
    if (!isNaN(t) && t > 0) return t;
  }
  // Newly created or custom courses should be prioritized ahead of default courses
  if (!DEFAULT_BUILTIN_COURSE_IDS.has(c.id)) {
    return 1893456000000;
  }
  return 0;
}

export function sortCoursesLatestFirst<T extends { id: string; createdAt?: string }>(list: T[]): T[] {
  return list.slice().sort((a, b) => {
    const tA = getCourseSortTime(a);
    const tB = getCourseSortTime(b);
    if (tA !== tB) return tB - tA;
    return 0;
  });
}

export const COURSE_CATEGORIES = [
  "ทั้งหมด",
  "องค์กรและวัฒนธรรม",
  "ทักษะดิจิทัล",
  "ความปลอดภัย",
  "พัฒนาตนเอง",
] as const;

export interface CategoryItem {
  id: string;
  name: string;
  companyCode?: string;
  isDefault?: boolean;
  createdAt?: string;
}

export const ROLE_LABELS: Record<PrimaryRole, string> = {
  admin: "ผู้ดูแลระบบ",
  manager: "ผู้จัดการเรียน",
  employee: "ผู้เข้าอบรม",
};

export function normalizeRole(role?: string | null): PrimaryRole {
  const normalized = String(role || "").trim().toLowerCase();
  if (
    normalized === "admin" ||
    normalized === "super_admin" ||
    normalized === "superadmin"
  ) {
    return "admin";
  }
  if (normalized === "manager" || normalized === "instructor") {
    return "manager";
  }
  return "employee";
}

export function getRoleLabel(role?: string | null): string {
  return ROLE_LABELS[normalizeRole(role)];
}

export function canManageCourses(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === "admin" || normalized === "manager";
}

export function canViewLearnerReports(role?: string | null): boolean {
  return canManageCourses(role);
}

export function isAdminRole(role?: string | null): boolean {
  return normalizeRole(role) === "admin";
}

export interface CompanyDocument {
  id: string;
  name: string;
  shortName?: string;
  badge?: string;
  desc?: string;
  logo?: string;
  logoUrl?: string;
  banner?: string;
  bannerUrl?: string;
  themeColor?: string;
  primaryColor?: string;
  borderActive?: string;
  bgActive?: string;
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
  usersCount?: number;
  coursesCount?: number;
  createdAt?: string | Date;
  updatedAt?: string | Date;
}

export type AvatarSource = "microsoft" | "custom" | "none";

export function normalizeAvatarSource(value?: unknown): AvatarSource {
  if (value === "microsoft" || value === "custom") return value;
  return "none";
}

export interface User {
  id: string;
  username?: string;
  empId?: string | null;
  employeeId?: string | null;
  name: string;
  email?: string;
  avatarUrl?: string;
  avatarSource?: AvatarSource;
  avatarSyncedAt?: Date | string | null;
  password?: string | null;
  hasPassword?: boolean;
  isPasswordSet?: boolean;
  isActive?: boolean;
  setupPasswordToken?: string | null;
  setupPasswordExpires?: Date | string | null;
  resetToken?: string | null;
  resetTokenExpiry?: Date | string | null;
  role: Role;
  company?: Company;
  companyId?: string;
  allowedCompanies?: Company[];
  assignedCourses?: string[];
  permissions?: string[];
  azureId?: string;
  displayName?: string;
  userPrincipalName?: string;
  jobTitle?: string | null;
  department?: string | null;
  phone?: string | null;
  branch?: string | null;
  managerEmail?: string | null;
  adminNote?: string | null;
  lastEmailSentAt?: Date | string | null;
  lastLoginAt?: Date | string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}
export type PublicUser = Omit<User, "password">;
export type LessonType = "video" | "pdf";

export function formatFileSize(bytes?: number): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) {
    return "";
  }
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export interface Lesson {
  id: string;
  title: string;
  content: string;
  minutes: number;
  type?: LessonType;
  videoUrl?: string;
  videoDurationSeconds?: number;
  pdfUrl?: string;
  fileName?: string;
  fileSize?: number;
  attachmentUrl?: string;
  thumbnail?: string;
}
export interface Quiz {
  question: string;
  options: string[];
  answer: number;
}
export type CourseColor = "mint" | "peach" | "lavender" | "blue";
export type CourseIcon = "spark" | "digital" | "shield" | "people";
export type CourseTargetRole =
  | "all"
  | "employee"
  | "manager"
  | "admin"
  | "learner";
export const DEFAULT_PASSING_SCORE = 70;

export function resolveCoursePassingScore(
  course?: { passingScore?: number | null } | null,
): number {
  const raw = course?.passingScore;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const rounded = Math.round(raw);
    if (rounded >= 1 && rounded <= 100) {
      return rounded;
    }
  }
  return DEFAULT_PASSING_SCORE;
}

export const DEFAULT_CERTIFICATE_SIGNATORY_NAME =
  "ผู้อำนวยการฝ่ายพัฒนาทรัพยากรบุคคล";
export const DEFAULT_CERTIFICATE_SIGNATORY_TITLE =
  "Director of People & Culture";

export interface CertificateSnapshot {
  includeCertificateSignatory?: boolean;
  signatoryName?: string;
  signatoryTitle?: string;
  signatureUrl?: string;
  issuedAt?: string;
}

export function resolveCertificateSignatory(input: {
  snapshot?: {
    includeCertificateSignatory?: boolean;
    signatoryName?: string | null;
    signatoryTitle?: string | null;
    signatureUrl?: string | null;
    certificateSnapshot?: CertificateSnapshot | null;
  } | null;
  course?: {
    includeCertificateSignatory?: boolean;
    certificateSignatoryName?: string | null;
    certificateSignatoryTitle?: string | null;
    certificateSignatureUrl?: string | null;
  } | null;
  company?: {
    certificateSignatoryName?: string | null;
    certificateSignatoryTitle?: string | null;
    certificateSignatureUrl?: string | null;
  } | null;
}): {
  includeSignatory: boolean;
  signatoryName: string;
  signatoryTitle: string;
  signatureUrl: string;
  hasCustomSignatory: boolean;
} {
  const clean = (v?: string | null) =>
    typeof v === "string" ? v.trim() : "";

  const snapObj = input.snapshot?.certificateSnapshot;
  const hasSnapshot = Boolean(
    snapObj ||
      typeof input.snapshot?.includeCertificateSignatory === "boolean" ||
      clean(input.snapshot?.signatoryName) ||
      clean(input.snapshot?.signatoryTitle) ||
      clean(input.snapshot?.signatureUrl),
  );

  // หากใบประกาศฯ มี Snapshot บันทึกไว้แล้ว ณ วันที่ออก ให้ยึดตาม Snapshot นั้นเสมอ (ไม่เปลี่ยนตามการแก้ไขภายหลัง)
  if (hasSnapshot) {
    const snapName =
      clean(snapObj?.signatoryName) || clean(input.snapshot?.signatoryName);
    const snapTitle =
      clean(snapObj?.signatoryTitle) || clean(input.snapshot?.signatoryTitle);
    const snapSig =
      clean(snapObj?.signatureUrl) || clean(input.snapshot?.signatureUrl);
    const hasAnySnapData = Boolean(snapName || snapTitle || snapSig);
    const snapEnabled =
      typeof snapObj?.includeCertificateSignatory === "boolean"
        ? snapObj.includeCertificateSignatory
        : typeof input.snapshot?.includeCertificateSignatory === "boolean"
          ? input.snapshot.includeCertificateSignatory
          : hasAnySnapData;

    if (!snapEnabled || !hasAnySnapData) {
      return {
        includeSignatory: false,
        signatoryName: "",
        signatoryTitle: "",
        signatureUrl: "",
        hasCustomSignatory: false,
      };
    }

    return {
      includeSignatory: true,
      signatoryName: snapName,
      signatoryTitle: snapTitle,
      signatureUrl: snapSig,
      hasCustomSignatory: true,
    };
  }

  // หากคอร์สไม่ได้เปิดใช้งานผู้รับรอง (false หรือไม่ได้ระบุและไม่มีข้อมูลผู้รับรอง) ให้ไม่แสดงผู้รับรองและลายเซ็น
  const courseName = clean(input.course?.certificateSignatoryName);
  const courseTitle = clean(input.course?.certificateSignatoryTitle);
  const courseSig = clean(input.course?.certificateSignatureUrl);
  const hasCourseData = Boolean(courseName || courseTitle || courseSig);

  if (input.course?.includeCertificateSignatory === false) {
    return {
      includeSignatory: false,
      signatoryName: "",
      signatoryTitle: "",
      signatureUrl: "",
      hasCustomSignatory: false,
    };
  }

  if (input.course?.includeCertificateSignatory !== true && !hasCourseData) {
    return {
      includeSignatory: false,
      signatoryName: "",
      signatoryTitle: "",
      signatureUrl: "",
      hasCustomSignatory: false,
    };
  }

  const companyName = clean(input.company?.certificateSignatoryName);
  const companyTitle = clean(input.company?.certificateSignatoryTitle);
  const companySig = clean(input.company?.certificateSignatureUrl);

  const finalName = courseName || companyName;
  const finalTitle = courseTitle || companyTitle;
  const finalSig = courseSig || companySig;
  const hasAnyData = Boolean(finalName || finalTitle || finalSig);

  if (!hasAnyData) {
    return {
      includeSignatory: false,
      signatoryName: "",
      signatoryTitle: "",
      signatureUrl: "",
      hasCustomSignatory: false,
    };
  }

  return {
    includeSignatory: true,
    signatoryName: finalName,
    signatoryTitle: finalTitle,
    signatureUrl: finalSig,
    hasCustomSignatory: true,
  };
}

export interface Course {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  company?: Company;
  companyId?: string;
  companyCode?: string;
  thumbnail?: string;
  description: string;
  instructor: string;
  duration: number;
  color: CourseColor;
  icon: CourseIcon;
  level: string;
  targetRole?: CourseTargetRole;
  passingScore?: number;
  includeCertificateSignatory?: boolean;
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
  lessons: Lesson[];
  quiz: Quiz;
  quizzes?: Quiz[];
  createdAt?: string;
  updatedAt?: string;
}
export type PublicCourse = Omit<Course, "quiz" | "quizzes"> & {
  quiz: Omit<Quiz, "answer">;
  quizzes?: Omit<Quiz, "answer">[];
  createdAt?: string;
  updatedAt?: string;
};
export type CourseData = Omit<Course, "id">;
export type CourseDraft = Pick<
  Course,
  "title" | "description" | "category" | "instructor" | "color" | "quiz"
> & {
  id?: string;
  company?: Company;
  companyId?: string;
  companyCode?: string;
  thumbnail?: string;
  targetRole?: CourseTargetRole;
  passingScore?: number;
  includeCertificateSignatory?: boolean;
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
  quizzes?: Quiz[];
  createdAt?: string;
  updatedAt?: string;
  lessons: (Omit<Lesson, "id"> & { id?: string })[];
};
export interface Progress {
  userId: string;
  courseId: string;
  completed: string[];
  videoProgress?: VideoProgress[];
  pdfProgress?: PdfProgress[];
  passed?: boolean;
  preTestScore?: number;
  preTestTotal?: number;
  quizScore?: number;
  quizTotal?: number;
  includeCertificateSignatory?: boolean;
  signatoryName?: string;
  signatoryTitle?: string;
  signatureUrl?: string;
  certificateSnapshot?: CertificateSnapshot;
  completedAt?: string;
  updatedAt?: string;
}

export type LearnerTestStatus = "ผ่าน" | "ไม่ผ่าน" | "ยังไม่สอบ";
export type LearnerReportStatusFilter =
  | "all"
  | "passed"
  | "failed"
  | "in_progress";
export type LearnerEmployeeOverallStatus =
  | "ครบทั้งหมด"
  | "กำลังเรียน"
  | "ยังไม่เริ่ม";

export interface LearnerReportRow {
  id: string;
  userId: string;
  empId: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  avatarSource?: AvatarSource;
  avatarSyncedAt?: Date | string | null;
  department: string;
  company: string;
  courseId: string;
  courseTitle: string;
  courseCategory: string;
  progressPercent: number;
  preTestScore: string | null;
  postTestScore: string;
  quizScore: number;
  quizTotal: number;
  quizPercent: number;
  hasQuizAttempt: boolean;
  testStatus: LearnerTestStatus;
  statusKey: Exclude<LearnerReportStatusFilter, "all">;
  completedAt: string | null;
  updatedAt: string | null;
}

export interface LearnerEmployeeReport {
  userId: string;
  empId: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  avatarSource?: AvatarSource;
  avatarSyncedAt?: Date | string | null;
  department: string;
  company: string;
  totalCourses: number;
  completedCourses: number;
  passedCourses: number;
  failedCourses: number;
  averageProgress: number;
  overallStatus: LearnerEmployeeOverallStatus;
  overallStatusKey: "completed_all" | "in_progress" | "not_started";
  lastUpdatedAt: string | null;
  courses: LearnerReportRow[];
}

export interface LearnerReportSummary {
  totalLearners: number;
  uniqueLearners: number;
  completedCount: number;
  passedCount: number;
  failedCount: number;
  inProgressCount: number;
  passRate: number;
}

export interface LearnerReportCourseOption {
  id: string;
  title: string;
  category: string;
  company: string;
}

export interface LearnerReportResponse {
  ok: boolean;
  company: string;
  rows: LearnerReportRow[];
  employees: LearnerEmployeeReport[];
  courses: LearnerReportCourseOption[];
  summary: LearnerReportSummary;
}
export interface VideoProgress {
  userId: string;
  courseId: string;
  lessonId: string;
  currentTime: number;
  maxWatchedTime: number;
  durationSeconds?: number;
  watchedSeconds?: number;
  percent?: number;
  completed: boolean;
  updatedAt: string;
  revision: number;
}
export interface PdfProgress {
  userId: string;
  courseId: string;
  lessonId: string;
  completedPages: number[];
  lastPage: number;
  totalPages: number;
  progressPercent: number;
  completed: boolean;
  updatedAt: string;
  revision: number;
}
export interface ProgressUpdate {
  lessonId?: string;
  passed?: boolean;
  quizScore?: number;
  quizTotal?: number;
  includeCertificateSignatory?: boolean;
  signatoryName?: string;
  signatoryTitle?: string;
  signatureUrl?: string;
  certificateSnapshot?: CertificateSnapshot;
}
export interface QuizSubmitResult {
  passed: boolean;
  score: number;
  total: number;
  percent: number;
  passingScore: number;
  passThreshold: number;
}
export type UserReport = PublicUser & {
  progress: Progress[];
  hasLearningHistory?: boolean;
  canDelete?: boolean;
  deleteBlockReason?: string;
};
export interface Attempt {
  key: string;
  at: Date;
}
export interface OtpRecord {
  email: string;
  otp: string;
  expiresAt: Date;
  createdAt: Date;
}
export type NotificationType = "permission" | "course" | "content" | "system";
export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  link: string;
  isRead: boolean;
  createdAt: string;
}
export interface DemoStore {
  courses: Course[];
  users: User[];
  progress: Progress[];
  videoProgress: VideoProgress[];
  pdfProgress?: PdfProgress[];
  attempts: Attempt[];
  otps?: OtpRecord[];
  notifications?: NotificationRecord[];
}
export interface ApiResponses {
  "auth/session": {
    user: PublicUser | null;
    demo: boolean;
    fallback: boolean;
    dbError?: string | null;
  };
  "auth/login": { user: PublicUser };
  "auth/register": { user: PublicUser };
  "auth/send-otp": {
    ok: boolean;
    message: string;
    email: string;
    expiresInSeconds: number;
    expiresAt: string;
    devOtp?: string;
    mailWarning?: string;
  };
  "auth/verify-otp": {
    ok: boolean;
    token: string;
    user: PublicUser;
  };
  "auth/logout": { ok: boolean };
  courses: { courses: PublicCourse[] };
  [key: `courses?${string}`]: { courses: PublicCourse[] };
  progress: { progress: Progress[] };
  quiz: QuizSubmitResult;
  "admin/courses": { courses: Course[] };
  [key: `admin/courses?${string}`]: { courses: Course[] };
  "admin/report": { users: UserReport[] };
  "admin/upload": { ok: boolean; url: string; filename: string };
}
