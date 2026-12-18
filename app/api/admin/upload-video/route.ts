import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { readSessionPayload } from "../../../../lib/security.ts";
import { userBy } from "../../../../lib/store.ts";
import { isAdminRole } from "../../../../lib/types.ts";
import { hasPermission, isSuperAdminRole } from "../../../../lib/permissions.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const UPLOAD_ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;
const STALE_CHUNK_TTL_MS = 24 * 60 * 60 * 1000;

interface ChunkMeta {
  lastChunkIndex: number;
  totalChunks: number;
  ext: string;
  prefix: string;
  updatedAt: number;
}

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

async function requireCourseUploader(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session?.id) {
    return {
      error: NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนอัปโหลดวิดีโอ" },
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

  const canUpload =
    isSuperAdminRole(effectiveUser.role) ||
    isAdminRole(effectiveUser.role) ||
    hasPermission(effectiveUser, "manage_courses") ||
    hasPermission(effectiveUser, "manage_users");

  if (!canUpload) {
    return {
      error: NextResponse.json(
        { ok: false, error: "เฉพาะผู้ดูแลระบบหรือผู้จัดการเรียนเท่านั้น" },
        { status: 403, headers: NO_STORE_HEADERS },
      ),
    };
  }

  return { currentUser: effectiveUser };
}

function resolveVideoExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".mp4")) return "mp4";
  if (lower.endsWith(".webm")) return "webm";
  if (lower.endsWith(".mov")) return "mov";
  return "";
}

async function cleanupStaleChunks(chunksDir: string) {
  try {
    const entries = await readdir(chunksDir);
    const now = Date.now();
    await Promise.all(
      entries.map(async (name) => {
        try {
          const full = join(chunksDir, name);
          const info = await stat(full);
          if (now - info.mtimeMs > STALE_CHUNK_TTL_MS) {
            await unlink(full);
          }
        } catch {
          // ignore per-file cleanup error
        }
      }),
    );
  } catch {
    // ignore cleanup errors
  }
}

async function moveFileSafely(src: string, dest: string) {
  try {
    await rename(src, dest);
  } catch {
    // fallback สำหรับกรณี Windows file handle / cross-volume
    await copyFile(src, dest);
    await unlink(src).catch(() => {});
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCourseUploader(req);
    if ("error" in auth && auth.error) {
      return auth.error;
    }

    const formData = await req.formData();
    const uploadId = String(formData.get("uploadId") || "").trim();
    const chunkIndex = Number(formData.get("chunkIndex"));
    const totalChunks = Number(formData.get("totalChunks"));
    const filename = String(formData.get("filename") || "").trim();
    const rawPrefix = String(formData.get("prefix") || "upload")
      .trim()
      .toLowerCase();
    const prefix = rawPrefix === "cover" ? "cover" : "upload";
    const chunk = formData.get("chunk");

    if (!UPLOAD_ID_RE.test(uploadId)) {
      return NextResponse.json(
        { ok: false, error: "รหัสการอัปโหลด (uploadId) ไม่ถูกต้อง" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (
      !Number.isInteger(totalChunks) ||
      totalChunks < 1 ||
      totalChunks > 50000 ||
      !Number.isInteger(chunkIndex) ||
      chunkIndex < 0 ||
      chunkIndex >= totalChunks
    ) {
      return NextResponse.json(
        { ok: false, error: "ข้อมูลลำดับชิ้นส่วนวิดีโอไม่ถูกต้อง" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const ext = resolveVideoExtension(filename);
    if (!ext) {
      return NextResponse.json(
        { ok: false, error: "รองรับเฉพาะไฟล์วิดีโอ .mp4, .webm หรือ .mov เท่านั้น" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (!chunk || typeof chunk === "string" || typeof chunk.stream !== "function") {
      return NextResponse.json(
        { ok: false, error: "ไม่พบข้อมูลชิ้นส่วนวิดีโอ (chunk)" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const videosDir = join(process.cwd(), "public", "videos");
    const chunksDir = join(videosDir, ".chunks");
    await mkdir(chunksDir, { recursive: true });

    const tempFilePath = join(chunksDir, `${uploadId}.part`);
    const metaFilePath = join(chunksDir, `${uploadId}.meta.json`);

    if (chunkIndex === 0) {
      // ล้างไฟล์ชั่วคราวเก่าที่ค้างเกิน 24 ชั่วโมงแบบไม่บล็อกการอัปโหลด
      void cleanupStaleChunks(chunksDir);

      // เขียนชิ้นส่วนแรกลงดิสก์โดยตรง (ไม่เก็บทั้งไฟล์ไว้ใน RAM)
      await pipeline(
        Readable.fromWeb(chunk.stream() as unknown as WebReadableStream),
        createWriteStream(tempFilePath, { flags: "w" }),
      );

      const meta: ChunkMeta = {
        lastChunkIndex: 0,
        totalChunks,
        ext,
        prefix,
        updatedAt: Date.now(),
      };
      await writeFile(metaFilePath, JSON.stringify(meta), "utf8");
    } else {
      let meta: ChunkMeta;
      try {
        const rawMeta = await readFile(metaFilePath, "utf8");
        meta = JSON.parse(rawMeta) as ChunkMeta;
      } catch {
        return NextResponse.json(
          {
            ok: false,
            error: "ไม่พบเซสชันการอัปโหลดชิ้นส่วนก่อนหน้า กรุณาอัปโหลดใหม่อีกครั้ง",
          },
          { status: 409, headers: NO_STORE_HEADERS },
        );
      }

      if (meta.ext !== ext || meta.totalChunks !== totalChunks) {
        return NextResponse.json(
          { ok: false, error: "ข้อมูลไฟล์ไม่ตรงกับชิ้นส่วนก่อนหน้า" },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      // ป้องกันการเขียนซ้ำหาก client retry ชิ้นส่วนเดิมที่เขียนลงดิสก์ไปแล้ว
      if (chunkIndex === meta.lastChunkIndex) {
        if (chunkIndex < totalChunks - 1) {
          return NextResponse.json(
            { ok: true, completed: false, chunkIndex, totalChunks },
            { status: 200, headers: NO_STORE_HEADERS },
          );
        }
      } else if (chunkIndex !== meta.lastChunkIndex + 1) {
        return NextResponse.json(
          {
            ok: false,
            error: "ลำดับชิ้นส่วนวิดีโอไม่ต่อเนื่อง กรุณาเริ่มอัปโหลดใหม่อีกครั้ง",
          },
          { status: 409, headers: NO_STORE_HEADERS },
        );
      } else {
        // เขียนต่อท้ายไฟล์ปลายทางบนดิสก์ทีละ Chunk โดยไม่โหลดทั้งไฟล์เข้า RAM
        await pipeline(
          Readable.fromWeb(chunk.stream() as unknown as WebReadableStream),
          createWriteStream(tempFilePath, { flags: "a" }),
        );

        meta.lastChunkIndex = chunkIndex;
        meta.updatedAt = Date.now();
        await writeFile(metaFilePath, JSON.stringify(meta), "utf8");
      }
    }

    // เมื่อรับครบชิ้นส่วนสุดท้าย ให้ย้ายไฟล์ไปยังโฟลเดอร์วิดีโอหลักและส่ง URL Streaming กลับไป
    if (chunkIndex === totalChunks - 1) {
      const safeBase = `${prefix}-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
      const finalFilePath = join(videosDir, safeBase);
      await moveFileSafely(tempFilePath, finalFilePath);
      await unlink(metaFilePath).catch(() => {});

      const finalStat = await stat(finalFilePath);
      return NextResponse.json(
        {
          ok: true,
          completed: true,
          url: `/api/videos/${safeBase}`,
          filename: safeBase,
          size: finalStat.size,
        },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        completed: false,
        chunkIndex,
        totalChunks,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (err: unknown) {
    console.error("[ChunkedVideoUpload] Error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "เกิดข้อผิดพลาดในการอัปโหลดวิดีโอ",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireCourseUploader(req);
    if ("error" in auth && auth.error) {
      return auth.error;
    }

    const uploadId = String(
      req.nextUrl.searchParams.get("uploadId") || "",
    ).trim();
    if (!UPLOAD_ID_RE.test(uploadId)) {
      return NextResponse.json(
        { ok: false, error: "รหัสการอัปโหลดไม่ถูกต้อง" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const chunksDir = join(process.cwd(), "public", "videos", ".chunks");
    await unlink(join(chunksDir, `${uploadId}.part`)).catch(() => {});
    await unlink(join(chunksDir, `${uploadId}.meta.json`)).catch(() => {});

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }
}
