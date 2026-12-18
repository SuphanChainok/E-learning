import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../lib/security.ts";
import { database, demo, memory, userBy } from "../../../../lib/store.ts";
import { hasPermission } from "../../../../lib/permissions.ts";
import { canManageCourses } from "../../../../lib/types.ts";
import {
  deleteSignatureFileByUrl,
  extractSignatureFilenameFromUrl,
  saveSignatureImage,
  validateSignatureImageUpload,
} from "../../../../lib/signature.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

async function authenticateManager(req: NextRequest) {
  const cookieToken = req.cookies.get("aag_session")?.value || "";
  const authHeader = req.headers.get("authorization") || "";
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const session = readSessionPayload(cookieToken || bearerToken);
  if (!session?.id) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อน" },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const user = await userBy("id", session.id);
  if (!user) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลผู้ใช้งาน" },
        { status: 401, headers: NO_STORE_HEADERS },
      ),
    };
  }
  if (user.isActive === false) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          ok: false,
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  const allowed =
    hasPermission(user, "manage_courses") ||
    hasPermission(user, "manage_companies") ||
    canManageCourses(user.role);
  if (!allowed) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "เฉพาะผู้ดูแลระบบหรือผู้ดูแลเนื้อหาเท่านั้น" },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return { ok: true as const, user };
}

/**
 * ตรวจสอบว่าไฟล์ลายเซ็นนี้ยังถูกใช้อ้างอิงใน Snapshot ใบประกาศนียบัตรที่ออกไปแล้วหรือไม่
 * เพื่อไม่ให้ใบประกาศฯ เก่าของพนักงานสูญเสียรูปลายเซ็นเมื่อแอดมินเปลี่ยนลายเซ็นใหม่
 */
async function isReferencedByIssuedCertificate(url: string): Promise<boolean> {
  const filename = extractSignatureFilenameFromUrl(url);
  if (!filename) return false;
  const escaped = filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`/api/signatures/${escaped}(?:\\?|$)`, "i");

  if (demo) {
    return memory().progress.some(
      (p) =>
        (typeof p.signatureUrl === "string" && pattern.test(p.signatureUrl)) ||
        (typeof p.certificateSnapshot?.signatureUrl === "string" &&
          pattern.test(p.certificateSnapshot.signatureUrl)),
    );
  }

  try {
    const db = await database();
    const existing = await db.collection("progress").findOne(
      {
        $or: [
          { signatureUrl: { $regex: pattern } },
          { "certificateSnapshot.signatureUrl": { $regex: pattern } },
        ],
      },
      { projection: { _id: 1 } },
    );
    return Boolean(existing);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateManager(req);
    if (!auth.ok) return auth.response;

    const formData = await req.formData();
    const fileEntry = formData.get("signature") || formData.get("file");
    if (!fileEntry || typeof (fileEntry as Blob).arrayBuffer !== "function") {
      return NextResponse.json(
        { ok: false, error: "กรุณาเลือกไฟล์รูปลายเซ็นที่ต้องการอัปโหลด" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const blob = fileEntry as File;
    const buffer = Buffer.from(await blob.arrayBuffer());
    const validated = validateSignatureImageUpload({
      fileName: typeof blob.name === "string" ? blob.name : "",
      mimeType: typeof blob.type === "string" ? blob.type : "",
      buffer,
    });
    if (!validated.ok) {
      return NextResponse.json(
        { ok: false, error: validated.error },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const saved = await saveSignatureImage(buffer, validated.ext);

    // ลบไฟล์ลายเซ็นเก่าออก (หากไม่ได้ถูกผูกไว้กับ Snapshot ใบประกาศฯ ที่ออกไปแล้ว)
    const previousUrlRaw = formData.get("previousUrl");
    const previousUrl =
      typeof previousUrlRaw === "string" ? previousUrlRaw.trim() : "";
    if (previousUrl && previousUrl !== saved.url) {
      const keepForSnapshot = await isReferencedByIssuedCertificate(previousUrl);
      if (!keepForSnapshot) {
        await deleteSignatureFileByUrl(previousUrl);
      }
    }

    return NextResponse.json(
      {
        ok: true,
        url: saved.url,
        filename: saved.filename,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error("[SignatureUpload POST] Error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการอัปโหลดรูปลายเซ็น",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authenticateManager(req);
    if (!auth.ok) return auth.response;

    let targetUrl = req.nextUrl.searchParams.get("url") || "";
    if (!targetUrl) {
      const body = await req.json().catch(() => null);
      if (body && typeof body.url === "string") {
        targetUrl = body.url;
      }
    }
    targetUrl = targetUrl.trim();
    if (!targetUrl) {
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุ URL รูปลายเซ็นที่ต้องการลบ" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const filename = extractSignatureFilenameFromUrl(targetUrl);
    if (!filename) {
      return NextResponse.json(
        { ok: false, error: "URL รูปลายเซ็นไม่ถูกต้อง" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const keepForSnapshot = await isReferencedByIssuedCertificate(targetUrl);
    let deletedFromDisk = false;
    if (!keepForSnapshot) {
      deletedFromDisk = await deleteSignatureFileByUrl(targetUrl);
    }

    return NextResponse.json(
      {
        ok: true,
        deleted: deletedFromDisk,
        preservedForSnapshot: keepForSnapshot,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error("[SignatureUpload DELETE] Error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการลบรูปลายเซ็น",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
