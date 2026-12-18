import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../../lib/security.ts";
import { userBy } from "../../../../../lib/store.ts";
import { hasPermission } from "../../../../../lib/permissions.ts";
import { normalizeCompanyCode } from "../../../../../lib/types.ts";
import {
  BUILTIN_COMPANY_IDS,
  cascadeDeleteCompany,
} from "../../../../../lib/company-service.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const cookieToken = req.cookies.get("aag_session")?.value || "";
    const authHeader = req.headers.get("authorization") || "";
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const session = readSessionPayload(cookieToken || bearerToken);
    if (!session?.id) {
      return NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อน" },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    const currentUser = await userBy("id", session.id);
    if (currentUser && currentUser.isActive === false) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    if (
      !hasPermission(
        currentUser ?? { role: session.role ?? "employee" },
        "manage_companies",
      )
    ) {
      return NextResponse.json(
        { ok: false, error: "คุณยังไม่ได้รับสิทธิ์ในการลบบริษัท" },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    const { id: rawParamId } = await params;
    const id = normalizeCompanyCode(decodeURIComponent(rawParamId || ""));
    if (!id) {
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุรหัสบริษัทที่ต้องการลบ" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (BUILTIN_COMPANY_IDS.has(id)) {
      return NextResponse.json(
        { ok: false, error: "ไม่สามารถลบบริษัทหลักของระบบได้" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const summary = await cascadeDeleteCompany(id);
    return NextResponse.json(
      { ok: true, deletedId: summary.deletedId, summary },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err: unknown) {
    console.error("[DeleteCompany] Error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการลบบริษัท",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
