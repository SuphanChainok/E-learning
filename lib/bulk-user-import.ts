import type { PrimaryRole } from "./types.ts";

export const MIN_IMPORT_PASSWORD_LENGTH = 10;
export const MAX_IMPORT_PASSWORD_LENGTH = 128;
export const MAX_BULK_IMPORT_ROWS = 500;

export interface BulkImportRowInput {
  rowNumber?: number;
  userId?: string | number | null;
  username?: string | number | null;
  password?: string | number | null;
  name?: string | number | null;
  email?: string | number | null;
  role?: string | number | null;
}

export interface BulkImportPreviewRow {
  rowNumber: number;
  rawUserId: string;
  userId: string;
  password: string;
  name: string;
  email: string;
  rawRole: string;
  role: PrimaryRole;
  errors: string[];
  isValid: boolean;
}

export interface BulkImportFailedRow {
  rowNumber: number;
  userId: string;
  name: string;
  email: string;
  reason: string;
}

export interface BulkImportResponse {
  ok: boolean;
  totalCount: number;
  successCount: number;
  failedCount: number;
  company: string;
  createdUsers: Array<{
    id: string;
    username: string;
    name: string;
    email: string;
    role: PrimaryRole;
    company: string;
  }>;
  failedRows: BulkImportFailedRow[];
  error?: string;
}

export function parseImportRole(raw?: string | null): {
  role: PrimaryRole | null;
  error?: string;
} {
  const cleaned = String(raw ?? "").trim().toLowerCase();
  if (!cleaned) {
    return { role: "employee" };
  }
  if (
    cleaned === "employee" ||
    cleaned === "learner" ||
    cleaned === "student" ||
    cleaned === "staff" ||
    cleaned === "user" ||
    cleaned === "ผู้เข้าอบรม" ||
    cleaned === "พนักงาน"
  ) {
    return { role: "employee" };
  }
  if (
    cleaned === "manager" ||
    cleaned === "instructor" ||
    cleaned === "ผู้จัดการเรียน" ||
    cleaned === "ผู้จัดการ"
  ) {
    return { role: "manager" };
  }
  if (
    cleaned === "admin" ||
    cleaned === "super_admin" ||
    cleaned === "superadmin" ||
    cleaned === "ผู้ดูแลระบบ" ||
    cleaned === "แอดมิน"
  ) {
    return { role: "admin" };
  }
  return {
    role: null,
    error: `สิทธิ์ "${String(raw).trim()}" ไม่ถูกต้อง (รองรับ EMPLOYEE, MANAGER, ADMIN)`,
  };
}

export function validateBulkImportRows(
  rawRows: BulkImportRowInput[],
): BulkImportPreviewRow[] {
  const seenUserIds = new Set<string>();
  const seenEmails = new Set<string>();

  return rawRows.map((row, idx) => {
    const rowNumber =
      typeof row.rowNumber === "number" && Number.isFinite(row.rowNumber)
        ? row.rowNumber
        : idx + 2;

    const rawUserId = String(row.userId ?? row.username ?? "").trim();
    const userId = rawUserId.toLowerCase();
    const password = String(row.password ?? "");
    const rawName = String(row.name ?? "").trim();
    const name = (rawName || userId || rawUserId).slice(0, 100);
    const email = String(row.email ?? "")
      .trim()
      .toLowerCase();
    const rawRole = String(row.role ?? "").trim();

    const errors: string[] = [];

    if (!userId) {
      errors.push("กรุณาระบุ userId");
    } else {
      if (/\s/.test(userId)) {
        errors.push("userId ห้ามมีช่องว่าง");
      }
      if (userId.length < 2 || userId.length > 60) {
        errors.push("userId ต้องยาว 2–60 ตัวอักษร");
      }
      if (seenUserIds.has(userId)) {
        errors.push("userId ซ้ำกันในไฟล์");
      }
    }

    if (!password) {
      errors.push("กรุณาระบุ password");
    } else if (password.length < MIN_IMPORT_PASSWORD_LENGTH) {
      errors.push(
        `รหัสผ่านต้องมีอย่างน้อย ${MIN_IMPORT_PASSWORD_LENGTH} ตัวอักษร`,
      );
    } else if (password.length > MAX_IMPORT_PASSWORD_LENGTH) {
      errors.push(
        `รหัสผ่านต้องไม่เกิน ${MAX_IMPORT_PASSWORD_LENGTH} ตัวอักษร`,
      );
    }

    if (email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push("รูปแบบอีเมลไม่ถูกต้อง");
      } else if (seenEmails.has(email)) {
        errors.push("อีเมลซ้ำกันในไฟล์");
      }
    }

    const parsedRole = parseImportRole(rawRole);
    if (!parsedRole.role && parsedRole.error) {
      errors.push(parsedRole.error);
    }

    if (userId && !/\s/.test(userId)) {
      seenUserIds.add(userId);
    }
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      seenEmails.add(email);
    }

    return {
      rowNumber,
      rawUserId,
      userId,
      password,
      name,
      email,
      rawRole,
      role: parsedRole.role ?? "employee",
      errors,
      isValid: errors.length === 0,
    };
  });
}

/**
 * แปลงแถว Object ดิบที่อ่านจาก SheetJS (Excel/CSV) ให้รองรับชื่อหัวคอลัมน์ได้หลายรูปแบบ (case-insensitive)
 */
export function normalizeSpreadsheetRow(
  rawObj: Record<string, unknown>,
  rowNumber: number,
): BulkImportRowInput {
  const byKey = new Map<string, unknown>();
  for (const [key, value] of Object.entries(rawObj)) {
    const normalizedKey = key
      .replace(/^\uFEFF/, "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    if (!byKey.has(normalizedKey)) {
      byKey.set(normalizedKey, value);
    }
  }

  const pick = (...aliases: string[]): string => {
    for (const alias of aliases) {
      const val = byKey.get(alias);
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        return String(val);
      }
    }
    return "";
  };

  return {
    rowNumber,
    userId: pick("userid", "username", "loginid", "รหัสผู้ใช้", "ชื่อผู้ใช้"),
    password: pick("password", "pass", "รหัสผ่าน", "รหัสผ่านเริ่มต้น"),
    name: pick("name", "fullname", "displayname", "ชื่อ", "ชื่อนามสกุล"),
    email: pick("email", "mail", "อีเมล"),
    role: pick("role", "สิทธิ์", "สิทธิ์การใช้งาน", "บทบาท"),
  };
}
