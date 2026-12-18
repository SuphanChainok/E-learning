import {
  type CourseData,
  type CourseColor,
  type CourseTargetRole,
  type Company,
  type Role,
  type PrimaryRole,
  type LessonType,
  normalizeCompanyCode,
  normalizeRole,
} from "./types.ts";
import { isGoogleDriveVideoUrl } from "./video-url.ts";
import { isValidSignatureUrl } from "./signature.ts";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import bcrypt from "bcryptjs";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}

export function hashPasswordBcrypt(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (stored.startsWith("$2a$") || stored.startsWith("$2b$") || stored.startsWith("$2y$")) {
      return bcrypt.compareSync(password, stored);
    }
    const [salt, hash] = stored.split(":");
    const actual = scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}
const DEFAULT_PERSISTENT_SECRET =
  "aag-group-enterprise-learning-persistent-session-secret-key-2026";
function secret() {
  const value = process.env.SESSION_SECRET || process.env.NEXTAUTH_SECRET;
  if (
    process.env.NODE_ENV === "production" &&
    (!value || value.length < 32 || value.startsWith("replace-"))
  )
    throw new Error("Configure SESSION_SECRET");
  return value && !value.startsWith("replace-")
    ? value
    : DEFAULT_PERSISTENT_SECRET;
}
export interface SessionPayload {
  id: string;
  role?: PrimaryRole;
  company?: string;
  hasCompany?: boolean;
}

export function signSession(
  id: string,
  role?: Role,
  company?: string | null,
): string {
  const hasExplicitCompanyArg = company !== undefined;
  const normalizedCompany = hasExplicitCompanyArg
    ? normalizeCompanyCode(company)
    : "";
  const hasCompany = normalizedCompany.length > 0 && normalizedCompany !== "ALL";
  const body = Buffer.from(
    JSON.stringify({
      id,
      ...(role ? { role: normalizeRole(role) } : {}),
      ...(hasExplicitCompanyArg
        ? {
            ...(hasCompany ? { company: normalizedCompany } : {}),
            hasCompany,
          }
        : {}),
      expires: Date.now() + 7 * 86400000,
    }),
  ).toString("base64url");
  return (
    body + "." + createHmac("sha256", secret()).update(body).digest("base64url")
  );
}
export function readSessionPayload(token: string): SessionPayload | null {
  try {
    const [body, signature] = token.split(".");
    const expected = createHmac("sha256", secret()).update(body).digest();
    const actual = Buffer.from(signature, "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
      return null;
    const data = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as {
      id: string;
      role?: string;
      company?: string;
      hasCompany?: boolean;
      expires: number;
    };
    if (data.expires <= Date.now() || !data.id) return null;
    const normalizedCompany = normalizeCompanyCode(data.company);
    return {
      id: data.id,
      ...(data.role ? { role: normalizeRole(data.role) } : {}),
      ...(normalizedCompany && normalizedCompany !== "ALL"
        ? { company: normalizedCompany }
        : {}),
      ...(typeof data.hasCompany === "boolean"
        ? { hasCompany: data.hasCompany }
        : {}),
    };
  } catch {
    return null;
  }
}
export function readSession(token: string): string | null {
  return readSessionPayload(token)?.id ?? null;
}
export function signOAuthState(redirectUri: string): string {
  const body = Buffer.from(
    JSON.stringify({
      nonce: randomBytes(12).toString("hex"),
      redirectUri,
      expires: Date.now() + 10 * 60 * 1000,
    }),
  ).toString("base64url");
  return (
    body + "." + createHmac("sha256", secret()).update(body).digest("base64url")
  );
}
export function readOAuthState(token: string): { redirectUri: string } | null {
  try {
    const [body, signature] = token.split(".");
    const expected = createHmac("sha256", secret()).update(body).digest();
    const actual = Buffer.from(signature, "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
      return null;
    const data = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as { redirectUri: string; expires: number };
    return data.expires > Date.now() && typeof data.redirectUri === "string"
      ? { redirectUri: data.redirectUri }
      : null;
  } catch {
    return null;
  }
}
export function validateCourse(value: unknown): CourseData {
  if (!value || typeof value !== "object")
    throw new Error("ข้อมูลคอร์สไม่ถูกต้อง");
  const input = value as Record<string, unknown>;
  if (
    !input ||
    typeof input.title !== "string" ||
    input.title.trim().length < 3 ||
    input.title.length > 150
  )
    throw new Error("ชื่อคอร์สต้องมี 3–150 ตัวอักษร");
  if (
    !Array.isArray(input.lessons) ||
    !input.lessons.length ||
    input.lessons.length > 50
  )
    throw new Error("ต้องมีบทเรียน 1–50 บท");
  const lessons = input.lessons.map((l, i) => {
    if (
      typeof l.title !== "string" ||
      !l.title.trim() ||
      typeof l.content !== "string" ||
      !l.content.trim() ||
      l.content.length > 30000
    )
      throw new Error("กรุณากรอกชื่อและเนื้อหาทุกบทเรียน");
    const minutes = Number(l.minutes);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600)
      throw new Error("ระยะเวลาบทเรียนต้องเป็น 1–600 นาที");

    const lessonType: LessonType = l.type === "pdf" ? "pdf" : "video";
    const pdfUrl = String(l.pdfUrl || "").trim();
    const fileName =
      typeof l.fileName === "string" && l.fileName.trim()
        ? l.fileName.trim().slice(0, 200)
        : undefined;
    const fileSize =
      typeof l.fileSize === "number" &&
      Number.isFinite(l.fileSize) &&
      l.fileSize >= 0
        ? Math.round(l.fileSize)
        : undefined;
    const attachmentUrl =
      typeof l.attachmentUrl === "string" && l.attachmentUrl.trim()
        ? l.attachmentUrl.trim()
        : undefined;

    if (
      attachmentUrl &&
      !/^https:\/\/[^\s]+$/i.test(attachmentUrl) &&
      !/^\/(pdfs|uploads\/pdfs)\/[a-zA-Z0-9._-]+\.pdf$/i.test(attachmentUrl)
    ) {
      throw new Error("ไฟล์แนบต้องเป็นลิงก์ HTTPS หรือไฟล์ PDF ในระบบเท่านั้น");
    }

    if (lessonType === "pdf") {
      if (!pdfUrl) {
        throw new Error(
          `กรุณาอัปโหลดไฟล์ PDF หรือระบุลิงก์เอกสารในบทเรียนที่ ${i + 1}`,
        );
      }
      if (
        !/^https:\/\/[^\s]+$/i.test(pdfUrl) &&
        !/^\/(pdfs|uploads\/pdfs)\/[a-zA-Z0-9._-]+\.pdf$/i.test(pdfUrl)
      ) {
        throw new Error(
          "ใช้ลิงก์ HTTPS หรือไฟล์ PDF ที่อัปโหลดใน /pdfs/ เท่านั้น",
        );
      }
      return {
        id:
          typeof l.id === "string" && l.id.trim()
            ? l.id.trim()
            : "lesson-" + (i + 1),
        title: l.title.trim().slice(0, 150),
        content: l.content,
        minutes,
        type: "pdf" as const,
        videoUrl: "",
        pdfUrl,
        ...(fileName ? { fileName } : {}),
        ...(fileSize !== undefined ? { fileSize } : {}),
        ...(attachmentUrl ? { attachmentUrl } : {}),
      };
    }

    const videoUrl = String(l.videoUrl || "").trim();
    if (videoUrl.toLowerCase().startsWith("data:video")) {
      throw new Error(
        "ห้ามส่งไฟล์วิดีโอแบบ Base64 ในข้อมูลคอร์ส กรุณาอัปโหลดไฟล์วิดีโอผ่านระบบก่อนบันทึก",
      );
    }
    if (
      videoUrl &&
      !/^https:\/\/[^\s]+$/i.test(videoUrl) &&
      !/^\/(?:api\/)?videos\/[a-zA-Z0-9._-]+\.(mp4|webm|mov)$/i.test(videoUrl)
    )
      throw new Error(
        "ใช้ลิงก์ HTTPS หรือไฟล์วิดีโอ MP4/WebM/MOV ที่อัปโหลดในระบบเท่านั้น",
      );
    const isGoogleDrive = isGoogleDriveVideoUrl(videoUrl);
    const rawDurationSeconds = Number(l.videoDurationSeconds);
    const videoDurationSeconds =
      isGoogleDrive &&
      (!Number.isInteger(rawDurationSeconds) ||
        rawDurationSeconds < 1 ||
        rawDurationSeconds > 86400)
        ? Math.min(86400, Math.max(1, Math.round(minutes * 60)))
        : rawDurationSeconds;
    if (
      videoUrl &&
      !isGoogleDrive &&
      (!Number.isInteger(videoDurationSeconds) ||
        videoDurationSeconds < 1 ||
        videoDurationSeconds > 86400)
    )
      throw new Error("กรุณาระบุความยาววิดีโอ 1–86,400 วินาที");
    return {
      id:
        typeof l.id === "string" && l.id.trim()
          ? l.id.trim()
          : "lesson-" + (i + 1),
      title: l.title.trim().slice(0, 150),
      content: l.content,
      minutes,
      ...(l.type === "video" ? { type: "video" as const } : {}),
      videoUrl,
      ...(videoUrl ? { videoDurationSeconds } : {}),
      ...(pdfUrl ? { pdfUrl } : {}),
      ...(fileName ? { fileName } : {}),
      ...(fileSize !== undefined ? { fileSize } : {}),
      ...(attachmentUrl ? { attachmentUrl } : {}),
    };
  });
  const validateSingleQuiz = (raw: unknown, index?: number) => {
    const qObj = raw as Record<string, unknown> | undefined;
    const rawAnswer =
      typeof qObj?.answer === "number"
        ? qObj.answer
        : typeof qObj?.correctAnswer === "number"
          ? qObj.correctAnswer
          : typeof qObj?.answerIndex === "number"
            ? qObj.answerIndex
            : undefined;
    const quizLabel =
      typeof index === "number" ? `ข้อสอบข้อที่ ${index + 1}` : "แบบทดสอบ";
    if (
      !qObj ||
      typeof qObj.question !== "string" ||
      !qObj.question.trim() ||
      qObj.question.length > 500 ||
      !Array.isArray(qObj.options) ||
      qObj.options.length < 2 ||
      qObj.options.length > 6 ||
      qObj.options.some(
        (x) => typeof x !== "string" || !x.trim() || x.length > 300,
      ) ||
      typeof rawAnswer !== "number" ||
      !Number.isInteger(rawAnswer) ||
      rawAnswer < 0 ||
      rawAnswer >= qObj.options.length
    ) {
      throw new Error(
        `กรุณากรอกคำถาม ตัวเลือก และคำตอบที่ถูกต้องของ${quizLabel}`,
      );
    }
    return {
      question: qObj.question.trim(),
      options: (qObj.options as string[]).map((opt) => opt.trim()),
      answer: rawAnswer,
    };
  };

  const validatedQuizzes =
    Array.isArray(input.quizzes) && input.quizzes.length > 0
      ? input.quizzes.slice(0, 100).map((item, idx) => validateSingleQuiz(item, idx))
      : undefined;
  const validatedQuiz = validatedQuizzes
    ? validatedQuizzes[0]
    : validateSingleQuiz(input.quiz);

  const rawCompanyInput =
    (typeof input.company === "string" && input.company.trim()
      ? input.company
      : "") ||
    (typeof input.companyCode === "string" && input.companyCode.trim()
      ? input.companyCode
      : "") ||
    (typeof input.companyId === "string" && input.companyId.trim()
      ? input.companyId
      : "");
  const normalizedCompany = normalizeCompanyCode(rawCompanyInput).slice(0, 50);
  const resolvedCompany: Company = (normalizedCompany || "AGE") as Company;

  const thumbnailRaw =
    typeof input.thumbnail === "string" && input.thumbnail.trim()
      ? input.thumbnail.trim()
      : undefined;
  if (thumbnailRaw && thumbnailRaw.toLowerCase().startsWith("data:video")) {
    throw new Error(
      "ห้ามส่งวิดีโอหน้าปกแบบ Base64 ในข้อมูลคอร์ส กรุณาอัปโหลดผ่านระบบก่อนบันทึก",
    );
  }

  const rawPassingScore = input.passingScore;
  let passingScore = 70;
  if (
    rawPassingScore !== undefined &&
    rawPassingScore !== null &&
    !(typeof rawPassingScore === "string" && rawPassingScore.trim() === "")
  ) {
    const parsedPassingScore = Number(rawPassingScore);
    if (
      !Number.isFinite(parsedPassingScore) ||
      parsedPassingScore < 1 ||
      parsedPassingScore > 100
    ) {
      throw new Error("เกณฑ์คะแนนสอบผ่านต้องอยู่ระหว่าง 1 ถึง 100%");
    }
    passingScore = Math.round(parsedPassingScore);
  }

  const certificateSignatoryName =
    typeof input.certificateSignatoryName === "string" &&
    input.certificateSignatoryName.trim()
      ? input.certificateSignatoryName.trim().slice(0, 150)
      : undefined;
  const certificateSignatoryTitle =
    typeof input.certificateSignatoryTitle === "string" &&
    input.certificateSignatoryTitle.trim()
      ? input.certificateSignatoryTitle.trim().slice(0, 150)
      : undefined;
  const rawSignatureUrl =
    typeof input.certificateSignatureUrl === "string"
      ? input.certificateSignatureUrl.trim()
      : "";
  if (rawSignatureUrl && !isValidSignatureUrl(rawSignatureUrl)) {
    throw new Error(
      "URL รูปลายเซ็นไม่ถูกต้อง กรุณาอัปโหลดผ่านระบบหรือใช้ลิงก์ HTTPS เท่านั้น",
    );
  }
  const certificateSignatureUrl = rawSignatureUrl || undefined;
  const includeCertificateSignatory =
    typeof input.includeCertificateSignatory === "boolean"
      ? input.includeCertificateSignatory
      : Boolean(
          certificateSignatoryName ||
            certificateSignatoryTitle ||
            certificateSignatureUrl,
        );

  return {
    title: input.title.trim(),
    description: String(input.description || "").slice(0, 1000),
    category: String(input.category || "พัฒนาตนเอง").slice(0, 60),
    company: resolvedCompany,
    companyId: resolvedCompany,
    companyCode: resolvedCompany,
    thumbnail: thumbnailRaw,
    instructor: String(input.instructor || "AAG+ Academy").slice(0, 100),
    subtitle: "Grow your potential",
    level: "ทุกระดับ",
    color: ["mint", "peach", "lavender", "blue"].includes(String(input.color))
      ? (input.color as CourseColor)
      : "mint",
    icon: "spark",
    targetRole: ["all", "employee", "manager", "learner", "admin"].includes(
      String(input.targetRole),
    )
      ? (input.targetRole as CourseTargetRole)
      : "all",
    passingScore,
    includeCertificateSignatory,
    ...(includeCertificateSignatory && certificateSignatoryName
      ? { certificateSignatoryName }
      : {}),
    ...(includeCertificateSignatory && certificateSignatoryTitle
      ? { certificateSignatoryTitle }
      : {}),
    ...(includeCertificateSignatory && certificateSignatureUrl
      ? { certificateSignatureUrl }
      : {}),
    duration: lessons.reduce((a, l) => a + l.minutes, 0),
    lessons,
    quiz: validatedQuiz,
    ...(validatedQuizzes ? { quizzes: validatedQuizzes } : {}),
    createdAt:
      typeof input.createdAt === "string" && input.createdAt.trim()
        ? input.createdAt.trim()
        : undefined,
    updatedAt:
      typeof input.updatedAt === "string" && input.updatedAt.trim()
        ? input.updatedAt.trim()
        : undefined,
  };
}
