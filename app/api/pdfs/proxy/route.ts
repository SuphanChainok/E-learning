import { NextResponse, type NextRequest } from "next/server";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { readSessionPayload } from "../../../../lib/security.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAFE_LOCAL_PDF_RE = /^\/(pdfs|uploads\/pdfs)\/([a-zA-Z0-9._-]+\.pdf)$/i;
const MAX_EXTERNAL_PDF_BYTES = 100 * 1024 * 1024; // 100MB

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

function isBlockedPrivateHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  // บล็อก IPv4 ส่วนตัว / Link-local / Loopback เพื่อป้องกัน SSRF
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * GET /api/pdfs/proxy?url=...
 * เสิร์ฟไฟล์ PDF จากทั้ง Local/Uploads (/pdfs/..., /uploads/pdfs/...) และลิงก์ HTTPS ภายนอก
 * - แก้ปัญหา Next.js Production (npm start) ที่ไม่โหลดไฟล์ PDF ที่เพิ่งอัปโหลดใหม่จาก public/
 * - แก้ปัญหา CORS เมื่อโหลดเอกสาร PDF จาก URL ภายนอกด้วย pdfjs-dist
 */
export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session?.id) {
    return NextResponse.json(
      { error: "กรุณาเข้าสู่ระบบก่อนเปิดอ่านเอกสาร PDF" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawUrl = (req.nextUrl.searchParams.get("url") || "").trim();
  if (!rawUrl) {
    return NextResponse.json(
      { error: "ไม่พบลิงก์เอกสาร PDF" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  // 1. ไฟล์ PDF ภายในเครื่อง (/pdfs/... หรือ /uploads/pdfs/...)
  const cleanLocalPath = rawUrl.split("?")[0]?.split("#")[0] || "";
  const localMatch = SAFE_LOCAL_PDF_RE.exec(cleanLocalPath);
  if (localMatch) {
    const folder = localMatch[1].toLowerCase();
    const filename = localMatch[2];
    if (
      filename.includes("..") ||
      filename.includes("/") ||
      filename.includes("\\")
    ) {
      return NextResponse.json(
        { error: "ชื่อไฟล์เอกสาร PDF ไม่ถูกต้อง" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const candidates =
      folder === "uploads/pdfs"
        ? [
            join(process.cwd(), "public", "uploads", "pdfs", filename),
            join(process.cwd(), "uploads", "pdfs", filename),
          ]
        : [join(process.cwd(), "public", "pdfs", filename)];

    for (const filePath of candidates) {
      try {
        const fileStat = await stat(filePath);
        if (!fileStat.isFile()) continue;
        const buffer = await readFile(filePath);
        return new NextResponse(buffer, {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Length": String(buffer.length),
            "Content-Disposition": "inline",
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch {
        // ลอง path ถัดไป
      }
    }

    return NextResponse.json(
      { error: "ไม่พบไฟล์เอกสาร PDF ในระบบ" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  // 2. ลิงก์เอกสาร PDF ภายนอก (HTTPS เท่านั้น) — ดึงผ่านฝั่ง Server เพื่อเลี่ยง CORS
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return NextResponse.json(
      { error: "รูปแบบลิงก์เอกสาร PDF ไม่ถูกต้อง" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (parsedUrl.protocol !== "https:") {
    return NextResponse.json(
      { error: "รองรับเฉพาะลิงก์เอกสาร PDF แบบ HTTPS หรือไฟล์ในระบบเท่านั้น" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (isBlockedPrivateHostname(parsedUrl.hostname)) {
    return NextResponse.json(
      { error: "ไม่อนุญาตให้ดึงไฟล์จากที่อยู่เครือข่ายภายใน" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const upstream = await fetch(parsedUrl.toString(), {
      method: "GET",
      redirect: "follow",
      headers: {
        Accept: "application/pdf,application/octet-stream,*/*",
      },
      signal:
        typeof AbortSignal !== "undefined" &&
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(25000)
          : undefined,
    });

    if (!upstream.ok) {
      return NextResponse.json(
        {
          error: `ไม่สามารถดึงไฟล์ PDF จากลิงก์ภายนอกได้ (HTTP ${upstream.status})`,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    const declaredLength = Number(upstream.headers.get("content-length") || 0);
    if (declaredLength > MAX_EXTERNAL_PDF_BYTES) {
      return NextResponse.json(
        { error: "ไฟล์เอกสาร PDF ภายนอกมีขนาดใหญ่เกินกำหนด (สูงสุด 100MB)" },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (buffer.length > MAX_EXTERNAL_PDF_BYTES) {
      return NextResponse.json(
        { error: "ไฟล์เอกสาร PDF ภายนอกมีขนาดใหญ่เกินกำหนด (สูงสุด 100MB)" },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (buffer.length === 0) {
      return NextResponse.json(
        { error: "ไฟล์เอกสาร PDF ว่างเปล่า" },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(buffer.length),
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("GET /api/pdfs/proxy error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `ไม่สามารถเชื่อมต่อลิงก์เอกสาร PDF ได้: ${err.message}`
            : "ไม่สามารถเชื่อมต่อลิงก์เอกสาร PDF ได้",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
