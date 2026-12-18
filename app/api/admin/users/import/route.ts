import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import {
  hashPasswordBcrypt,
  readSessionPayload,
} from "../../../../../lib/security.ts";
import {
  addUser,
  findUserForLogin,
  sanitizeCompanyCodes,
  userBy,
} from "../../../../../lib/store.ts";
import {
  getUserPrimaryCompany,
  isAdminRole,
  normalizeCompanyCode,
  type User,
} from "../../../../../lib/types.ts";
import {
  getDefaultPermissionsForRole,
  hasPermission,
  isSuperAdminRole,
} from "../../../../../lib/permissions.ts";
import {
  MAX_BULK_IMPORT_ROWS,
  validateBulkImportRows,
  type BulkImportFailedRow,
  type BulkImportRowInput,
} from "../../../../../lib/bulk-user-import.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function getSessionFromRequest(req: NextRequest) {
  const cookieToken = req.cookies.get("aag_session")?.value;
  if (cookieToken) {
    const payload = readSessionPayload(cookieToken);
    if (payload?.id) return payload;
  }
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const bearer = auth.slice(7).trim();
    const payload = readSessionPayload(bearer);
    if (payload?.id) return payload;
  }
  return null;
}

async function requireUsersAdmin(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session?.id) {
    return {
      error: NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนดำเนินการ" },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const currentUser = await userBy("id", session.id);
  if (currentUser && currentUser.isActive === false) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const effectiveUser = currentUser ?? {
    id: session.id,
    role: session.role ?? "employee",
    company: session.company,
  };

  const canImport =
    isSuperAdminRole(effectiveUser.role) ||
    isAdminRole(effectiveUser.role) ||
    hasPermission(effectiveUser, "manage_users");

  if (!canImport) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถนำเข้าผู้ใช้งานจำนวนมากได้",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return { currentUser: effectiveUser };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUsersAdmin(req);
    if ("error" in auth && auth.error) {
      return auth.error;
    }

    const body = (await req.json().catch(() => null)) as {
      users?: unknown;
      company?: unknown;
      companyIds?: unknown;
    } | null;

    if (!body || !Array.isArray(body.users)) {
      return NextResponse.json(
        { ok: false, error: "รูปแบบข้อมูลไม่ถูกต้อง กรุณาส่งรายการผู้ใช้งาน (users)" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (body.users.length === 0) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบรายการผู้ใช้งานสำหรับนำเข้า" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (body.users.length > MAX_BULK_IMPORT_ROWS) {
      return NextResponse.json(
        {
          ok: false,
          error: `นำเข้าได้สูงสุดไม่เกิน ${MAX_BULK_IMPORT_ROWS} รายการต่อครั้ง`,
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    // กำหนดสังกัดบริษัทให้ตรงกับบริษัทปัจจุบันที่ Admin ใช้งานอยู่ (หรือ fallback จากโปรไฟล์ Admin)
    const requestedCompanyIds = sanitizeCompanyCodes(body.companyIds);
    const requestedSingleCompany = normalizeCompanyCode(
      typeof body.company === "string" ? body.company : "",
    );
    const adminCompany = getUserPrimaryCompany(auth.currentUser);

    const effectiveCompanies =
      requestedCompanyIds.length > 0
        ? requestedCompanyIds
        : requestedSingleCompany && requestedSingleCompany !== "ALL"
          ? [requestedSingleCompany]
          : adminCompany
            ? [adminCompany]
            : ["AGE"];

    const primaryCompany = effectiveCompanies[0];

    const validatedRows = validateBulkImportRows(
      body.users as BulkImportRowInput[],
    );

    const createdUsers: Array<{
      id: string;
      username: string;
      name: string;
      email: string;
      role: User["role"];
      company: string;
    }> = [];
    const failedRows: BulkImportFailedRow[] = [];

    for (const row of validatedRows) {
      if (!row.isValid) {
        failedRows.push({
          rowNumber: row.rowNumber,
          userId: row.rawUserId || "-",
          name: row.name || "-",
          email: row.email || "",
          reason: row.errors.join(", "),
        });
        continue;
      }

      try {
        // ตรวจสอบ userId ซ้ำกับในฐานข้อมูล (เช็กทั้ง username และ email/UPN แบบ case-insensitive)
        const existingByUserId = await findUserForLogin(row.userId);
        if (existingByUserId) {
          failedRows.push({
            rowNumber: row.rowNumber,
            userId: row.userId,
            name: row.name,
            email: row.email || "",
            reason: "userId ซ้ำกับในระบบแล้ว",
          });
          continue;
        }

        // ตรวจสอบ email ซ้ำ (เฉพาะกรณีที่มีการกรอกอีเมล)
        if (row.email) {
          const existingByEmail =
            (await userBy("email", row.email)) ||
            (await findUserForLogin(row.email));
          if (existingByEmail) {
            failedRows.push({
              rowNumber: row.rowNumber,
              userId: row.userId,
              name: row.name,
              email: row.email,
              reason: "อีเมลซ้ำกับในระบบแล้ว",
            });
            continue;
          }
        }

        const hashedPassword = await hashPasswordBcrypt(row.password);
        const now = new Date();
        const newUser: User = {
          id: randomUUID(),
          username: row.userId,
          name: row.name,
          ...(row.email ? { email: row.email } : {}),
          password: hashedPassword,
          isPasswordSet: true,
          isActive: true,
          role: row.role,
          company: primaryCompany,
          companyId: primaryCompany,
          allowedCompanies: [...effectiveCompanies],
          permissions: getDefaultPermissionsForRole(row.role),
          createdAt: now,
          updatedAt: now,
        };

        await addUser(newUser);
        createdUsers.push({
          id: newUser.id,
          username: row.userId,
          name: row.name,
          email: row.email || "",
          role: row.role,
          company: primaryCompany,
        });
      } catch (err: unknown) {
        let reason = "ไม่สามารถสร้างบัญชีได้";
        if (err instanceof Error) {
          const keyPattern = (
            err as Error & { keyPattern?: Record<string, unknown> }
          ).keyPattern;
          if (
            err.message === "DuplicateUsername" ||
            (keyPattern && "username" in keyPattern)
          ) {
            reason = "userId ซ้ำกับในระบบแล้ว";
          } else if (
            err.message === "DuplicateEmail" ||
            err.message === "Duplicate" ||
            (keyPattern && "email" in keyPattern) ||
            ("code" in err && (err as { code?: unknown }).code === 11000)
          ) {
            reason = "userId หรืออีเมลซ้ำกับในระบบแล้ว";
          } else {
            reason = err.message || reason;
          }
        }
        failedRows.push({
          rowNumber: row.rowNumber,
          userId: row.userId || row.rawUserId || "-",
          name: row.name || "-",
          email: row.email || "",
          reason,
        });
      }
    }

    return NextResponse.json(
      {
        ok: true,
        totalCount: validatedRows.length,
        successCount: createdUsers.length,
        failedCount: failedRows.length,
        company: primaryCompany,
        createdUsers,
        failedRows,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err: unknown) {
    console.error("[BulkUserImport] Error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดระหว่างการนำเข้าผู้ใช้งาน",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
