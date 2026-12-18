import { courseProgress, normalizeProgress } from "./course-progress.ts";
import {
  normalizeAvatarSource,
  normalizeCompanyCode,
  normalizeRole,
  resolveCourseCompany,
  type Course,
  type LearnerEmployeeOverallStatus,
  type LearnerEmployeeReport,
  type LearnerReportCourseOption,
  type LearnerReportResponse,
  type LearnerReportRow,
  type LearnerReportStatusFilter,
  type LearnerReportSummary,
  type LearnerTestStatus,
  type PdfProgress,
  type Progress,
  type PublicCourse,
  type User,
  type VideoProgress,
} from "./types.ts";

export interface LearnerReportFilters {
  company: string;
  courseId?: string;
  status?: string;
  search?: string;
}

export interface LearnerReportDataset {
  users: User[];
  courses: Course[];
  progress: Progress[];
  videoProgress: VideoProgress[];
  pdfProgress: PdfProgress[];
}

export function resolveEmpId(
  user: Partial<User> & { employeeCode?: string },
): string {
  const explicit = user.empId || user.employeeId || user.employeeCode;
  if (typeof explicit === "string" && explicit.trim()) {
    return explicit.trim();
  }
  const rawId = String(user.id || user.azureId || "").trim();
  if (rawId) {
    if (rawId.length <= 16) return rawId.toUpperCase();
    return `EMP-${rawId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase()}`;
  }
  const emailPrefix = String(user.email || "").split("@")[0]?.trim();
  return emailPrefix ? emailPrefix.toUpperCase() : "-";
}

export function normalizeStatusFilter(
  raw?: string | null,
): LearnerReportStatusFilter {
  const val = String(raw || "all").trim().toLowerCase();
  if (val === "passed" || val === "pass" || val === "ผ่าน" || val === "สอบผ่าน") {
    return "passed";
  }
  if (val === "failed" || val === "fail" || val === "ไม่ผ่าน") {
    return "failed";
  }
  if (
    val === "in_progress" ||
    val === "in-progress" ||
    val === "not_tested" ||
    val === "ยังไม่สอบ" ||
    val === "กำลังเรียน"
  ) {
    return "in_progress";
  }
  return "all";
}

function getLatestIsoTimestamp(
  ...candidates: (string | undefined | null)[]
): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const raw of candidates) {
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString();
    }
  }
  return latestIso;
}

function getCourseStrictCompany(course: Course): string {
  return normalizeCompanyCode(
    course.companyCode ||
      course.companyId ||
      course.company ||
      resolveCourseCompany(course),
  );
}

function getUserStrictCompany(user: User): string {
  return normalizeCompanyCode(user.companyId || user.company || "");
}

function getCourseQuizCount(course: Course): number {
  if (Array.isArray(course.quizzes) && course.quizzes.length > 0) {
    return course.quizzes.length;
  }
  return course.quiz?.question ? 1 : 0;
}

export function formatPostTestScore(
  passed: boolean,
  quizScore: number | null,
  quizTotal: number | null,
  courseQuizCount: number,
): {
  text: string;
  score: number;
  total: number;
  percent: number;
  hasAttempt: boolean;
} {
  if (
    typeof quizScore === "number" &&
    typeof quizTotal === "number" &&
    quizTotal > 0
  ) {
    const pct = Math.round((quizScore / quizTotal) * 100);
    return {
      text: `${quizScore}/${quizTotal} (${pct}%)`,
      score: quizScore,
      total: quizTotal,
      percent: pct,
      hasAttempt: true,
    };
  }
  if (passed) {
    const total = courseQuizCount > 0 ? courseQuizCount : 1;
    return {
      text: `${total}/${total} (100%)`,
      score: total,
      total,
      percent: 100,
      hasAttempt: true,
    };
  }
  return {
    text: "-",
    score: 0,
    total: courseQuizCount,
    percent: 0,
    hasAttempt: false,
  };
}

function isCourseApplicableToUser(user: User, course: Course): boolean {
  const normRole = normalizeRole(user.role);
  if (
    course.targetRole &&
    course.targetRole !== "all" &&
    normRole === "employee"
  ) {
    if (course.targetRole !== "employee" && course.targetRole !== "learner") {
      return false;
    }
  }
  if (
    Array.isArray(user.assignedCourses) &&
    user.assignedCourses.length > 0 &&
    !user.assignedCourses.includes("all")
  ) {
    return user.assignedCourses.includes(course.id);
  }
  return true;
}

export function buildLearnerReports(
  dataset: LearnerReportDataset,
  filters: LearnerReportFilters,
): LearnerReportResponse {
  const targetCompany = normalizeCompanyCode(filters.company);
  if (!targetCompany || targetCompany === "ALL") {
    return {
      ok: true,
      company: targetCompany || "",
      rows: [],
      employees: [],
      courses: [],
      summary: {
        totalLearners: 0,
        uniqueLearners: 0,
        completedCount: 0,
        passedCount: 0,
        failedCount: 0,
        inProgressCount: 0,
        passRate: 0,
      },
    };
  }

  const courseIdFilter = String(filters.courseId || "all").trim();
  const statusFilter = normalizeStatusFilter(filters.status);
  const searchTerm = String(filters.search || "").trim().toLocaleLowerCase();

  // 1. Strict Company Isolation ฝั่งคอร์ส: เอาเฉพาะคอร์สที่ companyCode === targetCompany 100%
  const companyCourses = dataset.courses.filter(
    (c) => getCourseStrictCompany(c) === targetCompany,
  );
  const companyCourseIds = new Set(companyCourses.map((c) => c.id));
  const courseMap = new Map<string, Course>();
  for (const c of companyCourses) {
    courseMap.set(c.id, c);
  }

  const courseOptions: LearnerReportCourseOption[] = companyCourses.map((c) => ({
    id: c.id,
    title: c.title,
    category: c.category || "ทั่วไป",
    company: targetCompany,
  }));

  // 2. Strict Company Isolation ฝั่งผู้เรียนและประวัติการเรียน:
  //    - ห้ามดึงพนักงานที่สังกัดบริษัทอื่น (userComp !== "" && userComp !== targetCompany) เข้ามาเด็ดขาด
  //    - ผู้ใช้ที่สังกัดบริษัทนี้ (userComp === targetCompany) จะถูกรวมทั้งหมด
  //    - ผู้ใช้รุ่นเก่าที่ยังไม่มีฟิลด์ company (userComp === "") จะรวมเฉพาะกรณีมีประวัติเรียนในคอร์สของบริษัทนี้จริง
  const userIdsWithCompanyActivity = new Set<string>();
  for (const p of dataset.progress) {
    if (companyCourseIds.has(p.courseId)) userIdsWithCompanyActivity.add(p.userId);
  }
  for (const vp of dataset.videoProgress) {
    if (companyCourseIds.has(vp.courseId)) userIdsWithCompanyActivity.add(vp.userId);
  }
  for (const pp of dataset.pdfProgress) {
    if (companyCourseIds.has(pp.courseId)) userIdsWithCompanyActivity.add(pp.userId);
  }

  const eligibleUsers: User[] = [];
  const seenUserIds = new Set<string>();
  for (const u of dataset.users) {
    const uid = u.id || u.azureId || "";
    if (!uid || seenUserIds.has(uid)) continue;
    const userComp = getUserStrictCompany(u);

    // ล็อกแยกบริษัท 100%: หากระบุบริษัทไว้และไม่ตรงกับ targetCompany ห้ามรวมเด็ดขาด
    if (userComp && userComp !== targetCompany) {
      continue;
    }

    const hasActivityInCompany =
      userIdsWithCompanyActivity.has(uid) ||
      (Boolean(u.azureId) && userIdsWithCompanyActivity.has(u.azureId!));

    // หากสังกัดบริษัทนี้โดยตรง: รวมพนักงาน (employee) ทุกคน และรวม admin/manager ที่มีประวัติการเรียนในบริษัทนี้
    if (userComp === targetCompany) {
      const isLearner = normalizeRole(u.role) === "employee";
      if (isLearner || hasActivityInCompany) {
        seenUserIds.add(uid);
        eligibleUsers.push(u);
      }
      continue;
    }

    // กรณีผู้ใช้ที่ไม่มี company (เช่น demo/legacy): รวมเฉพาะเมื่อมีประวัติการเรียนในคอร์สของบริษัทนี้จริง
    if (!userComp && hasActivityInCompany) {
      seenUserIds.add(uid);
      eligibleUsers.push(u);
    }
  }

  // สร้างดัชนีค้นหา Progress / Video / PDF ของเฉพาะคอร์สในบริษัทนี้
  const progressByKey = new Map<string, Progress>();
  for (const p of dataset.progress) {
    if (!companyCourseIds.has(p.courseId)) continue;
    progressByKey.set(`${p.userId}::${p.courseId}`, p);
  }

  const videosByKey = new Map<string, VideoProgress[]>();
  for (const vp of dataset.videoProgress) {
    if (!companyCourseIds.has(vp.courseId)) continue;
    const k = `${vp.userId}::${vp.courseId}`;
    const list = videosByKey.get(k);
    if (list) list.push(vp);
    else videosByKey.set(k, [vp]);
  }

  const pdfsByKey = new Map<string, PdfProgress[]>();
  for (const pp of dataset.pdfProgress) {
    if (!companyCourseIds.has(pp.courseId)) continue;
    const k = `${pp.userId}::${pp.courseId}`;
    const list = pdfsByKey.get(k);
    if (list) list.push(pp);
    else pdfsByKey.set(k, [pp]);
  }

  // 3. สร้างข้อมูลรายบุคคล (1 Employee = 1 Group) และข้อมูลรายคอร์ส (Raw Rows)
  const employees: LearnerEmployeeReport[] = [];
  const allFilteredRows: LearnerReportRow[] = [];

  for (const user of eligibleUsers) {
    const uid = user.id || user.azureId || "";
    const altUid = user.azureId && user.azureId !== uid ? user.azureId : null;
    const empId = resolveEmpId(user as User & { employeeCode?: string });
    const fullName =
      user.name || user.displayName || user.userPrincipalName || "ผู้ใช้งาน";
    const email = user.email || user.userPrincipalName || "";
    const avatarUrl = typeof user.avatarUrl === "string" ? user.avatarUrl.trim() : "";
    const avatarSource = normalizeAvatarSource(user.avatarSource);
    const department = String(user.department || "").trim();
    const userComp = getUserStrictCompany(user);

    // หาชุดคอร์สในบริษัทนี้ที่เกี่ยวข้องกับผู้เรียนคนนี้
    const userCourses: Course[] = [];
    for (const course of companyCourses) {
      const hasProgress =
        progressByKey.has(`${uid}::${course.id}`) ||
        videosByKey.has(`${uid}::${course.id}`) ||
        pdfsByKey.has(`${uid}::${course.id}`) ||
        (altUid !== null &&
          (progressByKey.has(`${altUid}::${course.id}`) ||
            videosByKey.has(`${altUid}::${course.id}`) ||
            pdfsByKey.has(`${altUid}::${course.id}`)));

      if (hasProgress) {
        userCourses.push(course);
      } else if (
        userComp === targetCompany &&
        normalizeRole(user.role) === "employee" &&
        isCourseApplicableToUser(user, course)
      ) {
        userCourses.push(course);
      }
    }

    if (userCourses.length === 0) continue;

    // กรอง search ระดับพนักงาน + ระดับคอร์ส
    const employeeMatchesSearch =
      !searchTerm ||
      `${empId} ${fullName} ${email} ${department}`
        .toLocaleLowerCase()
        .includes(searchTerm);

    const employeeCourseRows: LearnerReportRow[] = [];

    for (const course of userCourses) {
      if (courseIdFilter && courseIdFilter !== "all" && course.id !== courseIdFilter) {
        continue;
      }

      if (
        searchTerm &&
        !employeeMatchesSearch &&
        !`${course.title} ${course.category || ""}`
          .toLocaleLowerCase()
          .includes(searchTerm)
      ) {
        continue;
      }

      const baseProgress =
        progressByKey.get(`${uid}::${course.id}`) ||
        (altUid ? progressByKey.get(`${altUid}::${course.id}`) : undefined);
      const userVideos = [
        ...(videosByKey.get(`${uid}::${course.id}`) || []),
        ...(altUid ? videosByKey.get(`${altUid}::${course.id}`) || [] : []),
      ];
      const userPdfs = [
        ...(pdfsByKey.get(`${uid}::${course.id}`) || []),
        ...(altUid ? pdfsByKey.get(`${altUid}::${course.id}`) || [] : []),
      ];

      const rawProgress: Progress = {
        userId: uid,
        courseId: course.id,
        completed: baseProgress?.completed ? [...baseProgress.completed] : [],
        passed: baseProgress?.passed === true,
        preTestScore: baseProgress?.preTestScore,
        preTestTotal: baseProgress?.preTestTotal,
        quizScore: baseProgress?.quizScore,
        quizTotal: baseProgress?.quizTotal,
        completedAt: baseProgress?.completedAt,
        updatedAt: baseProgress?.updatedAt,
        videoProgress: userVideos,
        pdfProgress: userPdfs,
      };

      const publicCourseObj = course as unknown as PublicCourse;
      const normalized = normalizeProgress(publicCourseObj, rawProgress);
      const computed = courseProgress(publicCourseObj, normalized);
      const progressPercent = computed.percent;

      const rawQuizScore =
        typeof rawProgress.quizScore === "number" ? rawProgress.quizScore : null;
      const rawQuizTotal =
        typeof rawProgress.quizTotal === "number" ? rawProgress.quizTotal : null;
      const courseQuizCount = getCourseQuizCount(course);

      const isPassed = normalized.passed === true;
      const hasAttemptedQuiz =
        typeof rawQuizScore === "number" &&
        typeof rawQuizTotal === "number" &&
        rawQuizTotal > 0;

      let testStatus: LearnerTestStatus;
      let statusKey: Exclude<LearnerReportStatusFilter, "all">;

      if (isPassed) {
        testStatus = "ผ่าน";
        statusKey = "passed";
      } else if (hasAttemptedQuiz) {
        testStatus = "ไม่ผ่าน";
        statusKey = "failed";
      } else {
        testStatus = "ยังไม่สอบ";
        statusKey = "in_progress";
      }

      if (statusFilter !== "all" && statusKey !== statusFilter) {
        continue;
      }

      const postTest = formatPostTestScore(
        isPassed,
        rawQuizScore,
        rawQuizTotal,
        courseQuizCount,
      );
      const preTestScore =
        typeof rawProgress.preTestScore === "number"
          ? typeof rawProgress.preTestTotal === "number" &&
            rawProgress.preTestTotal > 0
            ? `${rawProgress.preTestScore}/${rawProgress.preTestTotal}`
            : String(rawProgress.preTestScore)
          : null;

      const updatedAt = getLatestIsoTimestamp(
        rawProgress.updatedAt,
        rawProgress.completedAt,
        ...userVideos.map((v) => v.updatedAt),
        ...userPdfs.map((p) => p.updatedAt),
      );
      const completedAt =
        isPassed || progressPercent >= 100
          ? normalized.completedAt || rawProgress.completedAt || updatedAt
          : null;

      employeeCourseRows.push({
        id: `${uid}::${course.id}`,
        userId: uid,
        empId,
        fullName,
        email,
        avatarUrl,
        avatarSource,
        department,
        company: targetCompany,
        courseId: course.id,
        courseTitle: course.title,
        courseCategory: course.category || "ทั่วไป",
        progressPercent,
        preTestScore,
        postTestScore: postTest.text,
        quizScore: postTest.score,
        quizTotal: postTest.total,
        quizPercent: postTest.percent,
        hasQuizAttempt: postTest.hasAttempt,
        testStatus,
        statusKey,
        completedAt,
        updatedAt,
      });
    }

    if (employeeCourseRows.length === 0) continue;

    // เรียงคอร์สภายในคนเดียว: อัปเดตล่าสุดขึ้นก่อน แล้วเรียงตามชื่อคอร์ส
    employeeCourseRows.sort((a, b) => {
      const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      if (tA !== tB) return tB - tA;
      return a.courseTitle.localeCompare(b.courseTitle, "th");
    });

    const totalCourses = employeeCourseRows.length;
    const completedCourses = employeeCourseRows.filter(
      (r) => r.progressPercent >= 100,
    ).length;
    const passedCourses = employeeCourseRows.filter(
      (r) => r.statusKey === "passed",
    ).length;
    const failedCourses = employeeCourseRows.filter(
      (r) => r.statusKey === "failed",
    ).length;
    const averageProgress = Math.round(
      employeeCourseRows.reduce((sum, r) => sum + r.progressPercent, 0) /
        totalCourses,
    );
    const hasAnyProgress = employeeCourseRows.some(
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

    const lastUpdatedAt = getLatestIsoTimestamp(
      ...employeeCourseRows.map((r) => r.updatedAt || r.completedAt),
    );

    employees.push({
      userId: uid,
      empId,
      fullName,
      email,
      avatarUrl,
      avatarSource,
      department,
      company: targetCompany,
      totalCourses,
      completedCourses,
      passedCourses,
      failedCourses,
      averageProgress,
      overallStatus,
      overallStatusKey,
      lastUpdatedAt,
      courses: employeeCourseRows,
    });

    allFilteredRows.push(...employeeCourseRows);
  }

  // เรียงรายชื่อพนักงาน: อัปเดตล่าสุดขึ้นก่อน แล้วเรียงตาม ID EMP / ชื่อ
  employees.sort((a, b) => {
    const tA = a.lastUpdatedAt ? Date.parse(a.lastUpdatedAt) : 0;
    const tB = b.lastUpdatedAt ? Date.parse(b.lastUpdatedAt) : 0;
    if (tA !== tB) return tB - tA;
    return a.fullName.localeCompare(b.fullName, "th");
  });

  // เรียงข้อมูลดิบรายคอร์ส: อัปเดตล่าสุดขึ้นก่อน แล้วเรียงตามชื่อพนักงาน
  allFilteredRows.sort((a, b) => {
    const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    if (tA !== tB) return tB - tA;
    const byName = a.fullName.localeCompare(b.fullName, "th");
    if (byName !== 0) return byName;
    return a.courseTitle.localeCompare(b.courseTitle, "th");
  });

  // 4. สรุปสถิติ 4 การ์ดจากข้อมูลของบริษัทนี้เท่านั้น
  const completedCount = allFilteredRows.filter(
    (r) => r.progressPercent >= 100,
  ).length;
  const passedCount = allFilteredRows.filter(
    (r) => r.statusKey === "passed",
  ).length;
  const failedCount = allFilteredRows.filter(
    (r) => r.statusKey === "failed",
  ).length;
  const inProgressCount = allFilteredRows.filter(
    (r) => r.statusKey === "in_progress",
  ).length;
  const totalLearners = allFilteredRows.length;
  const passRate =
    totalLearners > 0 ? Math.round((passedCount / totalLearners) * 100) : 0;

  const summary: LearnerReportSummary = {
    totalLearners,
    uniqueLearners: employees.length,
    completedCount,
    passedCount,
    failedCount,
    inProgressCount,
    passRate,
  };

  return {
    ok: true,
    company: targetCompany,
    rows: allFilteredRows,
    employees,
    courses: courseOptions,
    summary,
  };
}

export function formatThaiDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// รูปแบบมาตรฐาน YYYY-MM-DD HH:mm เพื่อให้ Sort วันที่ใน Excel ได้ตรงลำดับ 100%
export function formatSortableDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

// ชีตที่ 1: สรุปรายบุคคล (1 คน = 1 แถว)
export function buildEmployeeSummaryExcelRows(
  employees: LearnerEmployeeReport[],
) {
  return employees.map((emp) => ({
    รหัสบริษัท: String(emp.company),
    "ID EMP": String(emp.empId),
    "ชื่อ-นามสกุล": emp.fullName,
    อีเมล: emp.email,
    จำนวนคอร์สทั้งหมด: Number(emp.totalCourses),
    "เรียนจบแล้ว (คอร์ส)": Number(emp.completedCourses),
    "สอบผ่านแล้ว (คอร์ส)": Number(emp.passedCourses),
    "ความคืบหน้าเฉลี่ย (%)": Number(emp.averageProgress),
  }));
}

// ชีตที่ 2: ข้อมูลดิบ_รายคอร์ส (Raw Data สำหรับทำ Pivot Table / VLOOKUP / INDEX-MATCH)
// แยกตัวเลขกับข้อความอย่างชัดเจน ไม่รวมข้อความและตัวเลขไว้ในช่องเดียวกัน
export function buildRawCourseExcelRows(rows: LearnerReportRow[]) {
  return rows.map((row) => ({
    รหัสบริษัท: String(row.company),
    "ID EMP": String(row.empId),
    "ชื่อ-นามสกุล": row.fullName,
    อีเมล: row.email,
    หมวดหมู่: row.courseCategory,
    ชื่อหลักสูตร: row.courseTitle,
    "ความคืบหน้า (%)": Number(row.progressPercent),
    คะแนนที่ได้: Number(row.quizScore),
    คะแนนเต็ม: Number(row.quizTotal),
    "เปอร์เซ็นต์คะแนนสอบ (%)": Number(row.quizPercent),
    สถานะการสอบ: row.testStatus,
    วันที่อัปเดตล่าสุด: formatSortableDateTime(
      row.updatedAt || row.completedAt,
    ),
  }));
}
