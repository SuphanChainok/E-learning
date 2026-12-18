import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../lib/security.ts";
import { updateUserAvatar, userBy } from "../../../../lib/store.ts";
import {
  MAX_AVATAR_FILE_BYTES,
  removeUserAvatarFiles,
  saveCustomUserAvatar,
  validateAvatarImageUpload,
} from "../../../../lib/avatar.ts";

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

async function resolveAuthenticatedUser(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session?.id) {
    return {
      error: NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนดำเนินการ" },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const user = await userBy("id", session.id);
  if (!user) {
    return {
      error: NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลบัญชีผู้ใช้งาน" },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }
  if (user.isActive === false) {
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

  return { user };
}

/**
 * POST /api/user/avatar
 * รับไฟล์รูปภาพ (multipart/form-data: field "avatar" หรือ "file")
 * รองรับ .jpg, .jpeg, .png, .webp ขนาดไม่เกิน 5MB
 * ลบรูปเดิมของ user ออก แล้วบันทึกเป็น public/uploads/avatars/{userId}-custom.{ext}
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await resolveAuthenticatedUser(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { ok: false, error: "รูปแบบข้อมูลไม่ถูกต้อง กรุณาส่งไฟล์แบบ multipart/form-data" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const entry = formData.get("avatar") ?? formData.get("file");
    if (!entry || typeof entry === "string" || typeof entry.arrayBuffer !== "function") {
      return NextResponse.json(
        { ok: false, error: "กรุณาเลือกไฟล์รูปภาพที่ต้องการอัปโหลด" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (typeof entry.size === "number" && entry.size > MAX_AVATAR_FILE_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: "ขนาดไฟล์รูปภาพต้องไม่เกิน 5MB กรุณาเลือกไฟล์ที่มีขนาดเล็กลง",
        },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const buffer = Buffer.from(await entry.arrayBuffer());
    const validation = validateAvatarImageUpload({
      fileName: "name" in entry && typeof entry.name === "string" ? entry.name : "",
      mimeType: "type" in entry && typeof entry.type === "string" ? entry.type : "",
      buffer,
    });

    if (!validation.ok) {
      const status = buffer.length > MAX_AVATAR_FILE_BYTES ? 413 : 400;
      return NextResponse.json(
        { ok: false, error: validation.error },
        { status, headers: NO_STORE_HEADERS },
      );
    }

    const saved = await saveCustomUserAvatar(user.id, buffer, validation.ext);
    await updateUserAvatar(user.id, saved.avatarUrl, "custom");

    return NextResponse.json(
      {
        ok: true,
        avatarUrl: saved.avatarUrl,
        avatarSource: "custom" as const,
        message: "อัปโหลดรูปโปรไฟล์เรียบร้อยแล้ว",
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error("POST /api/user/avatar error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการอัปโหลดรูปโปรไฟล์",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

/**
 * DELETE /api/user/avatar
 * ลบไฟล์รูปโปรไฟล์ของ user ออกจากดิสก์ และรีเซ็ต avatarUrl = "" และ avatarSource = "none"
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await resolveAuthenticatedUser(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    await removeUserAvatarFiles(user.id, "all");
    await updateUserAvatar(user.id, "", "none", new Date());

    return NextResponse.json(
      {
        ok: true,
        avatarUrl: "",
        avatarSource: "none" as const,
        message: "ลบรูปโปรไฟล์เรียบร้อยแล้ว",
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error("DELETE /api/user/avatar error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการลบรูปโปรไฟล์",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
