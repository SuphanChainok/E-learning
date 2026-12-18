import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024; // 5MB

export type AvatarFileExt = "jpg" | "jpeg" | "png" | "webp";

const ALLOWED_EXT_SET = new Set<AvatarFileExt>(["jpg", "jpeg", "png", "webp"]);

const MIME_TO_EXT: Record<string, AvatarFileExt> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/pjpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const EXT_TO_CONTENT_TYPE: Record<AvatarFileExt, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const SAFE_AVATAR_FILENAME_RE = /^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i;

export function getAvatarsDir(): string {
  return join(process.cwd(), "public", "uploads", "avatars");
}

export function getLegacyAvatarsDir(): string {
  return join(process.cwd(), "uploads", "avatars");
}

/**
 * แปลง userId ให้ปลอดภัยสำหรับใช้ตั้งชื่อไฟล์บน Windows/Linux
 * โดยคงโครงสร้าง UUID / alphanumeric ไว้เหมือนเดิม
 */
export function sanitizeAvatarUserId(userId: string): string {
  const cleaned = String(userId || "")
    .trim()
    .replace(/\.\.+/g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
  return cleaned || "user";
}

/**
 * ตรวจจับชนิดไฟล์รูปภาพจาก Magic Bytes เพื่อป้องกันการปลอมแปลงนามสกุลไฟล์
 */
export function detectAvatarImageExt(buffer: Buffer): AvatarFileExt | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }

  return null;
}

/**
 * ตรวจสอบความถูกต้องของไฟล์รูปโปรไฟล์ (ขนาด <= 5MB และนามสกุล/MIME/Magic Bytes รองรับ .jpg, .jpeg, .png, .webp)
 */
export function validateAvatarImageUpload(input: {
  fileName?: string;
  mimeType?: string;
  buffer: Buffer;
}): { ok: true; ext: AvatarFileExt } | { ok: false; error: string } {
  const { fileName = "", mimeType = "", buffer } = input;

  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "ไม่พบข้อมูลไฟล์รูปภาพ" };
  }

  if (buffer.length > MAX_AVATAR_FILE_BYTES) {
    return {
      ok: false,
      error: "ขนาดไฟล์รูปภาพต้องไม่เกิน 5MB กรุณาเลือกไฟล์ที่มีขนาดเล็กลง",
    };
  }

  const rawExt = extname(fileName).replace(/^\./, "").toLowerCase();
  const normalizedMime = mimeType.trim().toLowerCase();
  const mimeExt = MIME_TO_EXT[normalizedMime];
  const magicExt = detectAvatarImageExt(buffer);

  if (rawExt && !ALLOWED_EXT_SET.has(rawExt as AvatarFileExt)) {
    return {
      ok: false,
      error: "รองรับเฉพาะไฟล์รูปภาพนามสกุล .jpg, .jpeg, .png และ .webp เท่านั้น",
    };
  }

  if (normalizedMime && !mimeExt && normalizedMime !== "application/octet-stream") {
    return {
      ok: false,
      error: "ประเภทไฟล์ไม่รองรับ กรุณาอัปโหลดไฟล์ .jpg, .jpeg, .png หรือ .webp",
    };
  }

  if (!magicExt) {
    return {
      ok: false,
      error: "ไฟล์นี้ไม่ใช่รูปภาพที่ถูกต้อง (รองรับเฉพาะ JPG, PNG และ WebP)",
    };
  }

  // คง .jpeg หากผู้ใช้เลือกไฟล์ .jpeg ที่เป็น JPEG จริง มิฉะนั้นใช้นามสกุลที่ตรวจพบจริง
  const finalExt: AvatarFileExt =
    magicExt === "jpg" && rawExt === "jpeg" ? "jpeg" : magicExt;

  return { ok: true, ext: finalExt };
}

export function getAvatarContentType(filename: string): string {
  const rawExt = extname(filename).replace(/^\./, "").toLowerCase() as AvatarFileExt;
  return EXT_TO_CONTENT_TYPE[rawExt] || "application/octet-stream";
}

export function resolveSafeAvatarFilePath(rawFilename: string): {
  filename: string;
  filePath: string;
  fallbackFilePath: string;
} | null {
  let filename = "";
  try {
    filename = decodeURIComponent(rawFilename || "").trim();
  } catch {
    return null;
  }
  if (
    !filename ||
    filename.includes("..") ||
    filename.includes("/") ||
    filename.includes("\\") ||
    !SAFE_AVATAR_FILENAME_RE.test(filename)
  ) {
    return null;
  }
  return {
    filename,
    filePath: join(getAvatarsDir(), filename),
    fallbackFilePath: join(getLegacyAvatarsDir(), filename),
  };
}

/**
 * สร้าง URL สำหรับดึงรูปโปรไฟล์ผ่าน /api/avatars/[filename]
 * เพื่อให้ใช้งานได้ทันทีทั้งโหมด dev และ production (npm start) โดยไม่ต้อง restart เซิร์ฟเวอร์
 * พร้อมแนบ ?t=timestamp กันเบราว์เซอร์จำ Cache เก่า
 */
export function buildAvatarUrl(
  filename: string,
  timestamp = Date.now(),
): string {
  return `/api/avatars/${encodeURIComponent(filename)}?t=${timestamp}`;
}

/**
 * ลบไฟล์รูปโปรไฟล์เดิมของ user ออกจาก public/uploads/avatars เพื่อไม่ให้เปลืองพื้นที่ดิสก์
 */
export async function removeUserAvatarFiles(
  userId: string,
  scope: "all" | "custom" | "microsoft" = "all",
  avatarUrl?: string | null,
): Promise<string[]> {
  const safeId = sanitizeAvatarUserId(userId);
  const dirs = [getAvatarsDir(), getLegacyAvatarsDir()];
  const removed: string[] = [];

  for (const dir of dirs) {
    try {
      const files = await readdir(dir);
      for (const file of files) {
        const lower = file.toLowerCase();
        const isCustom = lower.startsWith(`${safeId.toLowerCase()}-custom.`);
        const isMs = lower.startsWith(`${safeId.toLowerCase()}-ms.`);
        const shouldDelete =
          (scope === "all" && (isCustom || isMs)) ||
          (scope === "custom" && isCustom) ||
          (scope === "microsoft" && isMs);
        if (!shouldDelete) continue;

        try {
          await unlink(join(dir, file));
          removed.push(file);
        } catch {
          // ไฟล์อาจถูกลบไปแล้ว
        }
      }
    } catch {
      // โฟลเดอร์อาจยังไม่ถูกสร้าง
    }
  }

  // ลบไฟล์เฉพาะที่อ้างอิงใน avatarUrl ด้วย (หากเป็นไฟล์ภายใต้ /api/avatars/)
  if (typeof avatarUrl === "string" && avatarUrl.trim()) {
    const cleanPath = avatarUrl.trim().split("?")[0].split("#")[0];
    const match = cleanPath.match(/^\/api\/avatars\/([^/]+)$/i);
    if (match) {
      const resolved = resolveSafeAvatarFilePath(match[1]);
      if (resolved) {
        for (const candidate of [resolved.filePath, resolved.fallbackFilePath]) {
          try {
            await unlink(candidate);
            if (!removed.includes(resolved.filename)) {
              removed.push(resolved.filename);
            }
          } catch {
            // ignore ENOENT
          }
        }
      }
    }
  }

  return removed;
}

/**
 * บันทึกรูปโปรไฟล์ที่ผู้ใช้เลือกอัปโหลดเองลง public/uploads/avatars/{userId}-custom.{ext}
 */
export async function saveCustomUserAvatar(
  userId: string,
  buffer: Buffer,
  ext: AvatarFileExt,
  timestamp = Date.now(),
): Promise<{ filename: string; filePath: string; avatarUrl: string }> {
  const dir = getAvatarsDir();
  await mkdir(dir, { recursive: true });
  await removeUserAvatarFiles(userId, "all");

  const safeId = sanitizeAvatarUserId(userId);
  const filename = `${safeId}-custom.${ext}`;
  const filePath = join(dir, filename);
  await writeFile(filePath, buffer);

  return {
    filename,
    filePath,
    avatarUrl: buildAvatarUrl(filename, timestamp),
  };
}

/**
 * บันทึกรูปโปรไฟล์จาก Microsoft Entra ID ลง public/uploads/avatars/{userId}-ms.jpg
 * (หาก clearCustom=true จะลบรูปที่อัปโหลดเองของ user คนนี้ด้วย เช่นกรณีแอดมินสั่งดึงรูปจาก Microsoft ใหม่)
 */
export async function saveMicrosoftUserAvatar(
  userId: string,
  buffer: Buffer,
  timestamp = Date.now(),
  clearCustom = false,
): Promise<{ filename: string; filePath: string; avatarUrl: string }> {
  const dir = getAvatarsDir();
  await mkdir(dir, { recursive: true });
  await removeUserAvatarFiles(userId, clearCustom ? "all" : "microsoft");

  const safeId = sanitizeAvatarUserId(userId);
  const filename = `${safeId}-ms.jpg`;
  const filePath = join(dir, filename);
  await writeFile(filePath, buffer);

  return {
    filename,
    filePath,
    avatarUrl: buildAvatarUrl(filename, timestamp),
  };
}
