import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../../../lib/security.ts";
import { updateUserAvatar, userBy } from "../../../../../../lib/store.ts";
import { isAdminRole } from "../../../../../../lib/types.ts";
import { hasPermission, isSuperAdminRole } from "../../../../../../lib/permissions.ts";
import {
  fetchMicrosoftUserPhotoById,
  getGraphAppAccessToken,
} from "../../../../../../lib/microsoftGraph.ts";
import { saveMicrosoftUserAvatar } from "../../../../../../lib/avatar.ts";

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
  };

  const canAdminUsers =
    isSuperAdminRole(effectiveUser.role) ||
    isAdminRole(effectiveUser.role) ||
    hasPermission(effectiveUser, "manage_users");

  if (!canAdminUsers) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          error: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดึงรูปโปรไฟล์จาก Microsoft ได้",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return { currentUser: effectiveUser };
}

/**
 * POST /api/admin/users/[id]/sync-avatar
 * ให้แอดมินกดดึงรูปโปรไฟล์รายบุคคลจาก Microsoft Entra ID ทันทีผ่าน App-only Token
 * พร้อมแจ้งสาเหตุชัดเจนหากไม่พบรูป (404) หรือขาดสิทธิ์ User.Read.All (403)
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireUsersAdmin(req);
    if (auth.error) return auth.error;

    const { id } = await context.params;
    const targetId = decodeURIComponent(id || "").trim();
    if (!targetId) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบรหัสผู้ใช้งาน" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const targetUser = await userBy("id", targetId);
    if (!targetUser) {
      return NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลผู้ใช้งานในระบบ" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const graphTarget = (
      targetUser.azureId ||
      targetUser.userPrincipalName ||
      targetUser.email ||
      ""
    ).trim();

    if (!graphTarget) {
      return NextResponse.json(
        {
          ok: false,
          code: "NO_AZURE_IDENTITY",
          error: "บัญชีนี้ไม่มี Azure ID หรืออีเมลสำหรับดึงรูปจาก Microsoft",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    let appAccessToken: string;
    try {
      appAccessToken = await getGraphAppAccessToken();
    } catch (tokenErr) {
      const msg =
        tokenErr instanceof Error
          ? tokenErr.message
          : "ไม่สามารถขอ Access Token จาก Microsoft Entra ID ได้";
      console.error("[Admin Sync Avatar] Token error:", msg);
      return NextResponse.json(
        {
          ok: false,
          code: "TOKEN_ERROR",
          error: `เชื่อมต่อ Microsoft Entra ID ไม่สำเร็จ: ${msg}`,
        },
        { status: 500, headers: NO_STORE_HEADERS },
      );
    }

    const label = targetUser.email || targetUser.userPrincipalName || graphTarget;
    const photoRes = await fetchMicrosoftUserPhotoById(
      graphTarget,
      appAccessToken,
    );

    if (!photoRes.ok) {
      console.log(
        `[Admin Sync Avatar] Failed for ${label} (${photoRes.status}): ${photoRes.message}`,
      );
      const httpStatus =
        photoRes.code === "NOT_FOUND"
          ? 404
          : photoRes.code === "FORBIDDEN"
            ? 403
            : photoRes.code === "UNAUTHORIZED"
              ? 401
              : 502;
      return NextResponse.json(
        {
          ok: false,
          code: photoRes.code,
          error: photoRes.message,
        },
        { status: httpStatus, headers: NO_STORE_HEADERS },
      );
    }

    const saved = await saveMicrosoftUserAvatar(
      targetUser.id,
      photoRes.buffer,
      Date.now(),
      true,
    );
    await updateUserAvatar(
      targetUser.id,
      saved.avatarUrl,
      "microsoft",
      new Date(),
    );

    console.log(
      `[Admin Sync Avatar] Synced Microsoft photo for ${label} -> ${saved.avatarUrl}`,
    );

    return NextResponse.json(
      {
        ok: true,
        avatarUrl: saved.avatarUrl,
        avatarSource: "microsoft" as const,
        message: "ดึงรูปโปรไฟล์จาก Microsoft เรียบร้อยแล้ว",
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("POST /api/admin/users/[id]/sync-avatar error:", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "เกิดข้อผิดพลาดในการดึงรูปโปรไฟล์จาก Microsoft",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
