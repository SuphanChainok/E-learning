import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { extname, join } from "node:path";

export const MAX_SIGNATURE_FILE_BYTES = 2 * 1024 * 1024; // 2MB

export type SignatureFileExt = "png" | "jpg" | "jpeg" | "webp";

const ALLOWED_EXT_SET = new Set<SignatureFileExt>([
  "png",
  "jpg",
  "jpeg",
  "webp",
]);

const MIME_TO_EXT: Record<string, SignatureFileExt> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/pjpeg": "jpg",
  "image/webp": "webp",
};

const EXT_TO_CONTENT_TYPE: Record<SignatureFileExt, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const SAFE_SIGNATURE_FILENAME_RE =
  /^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i;

export function getSignaturesDir(): string {
  return join(process.cwd(), "uploads", "signatures");
}

export function getPublicSignaturesDir(): string {
  return join(process.cwd(), "public", "uploads", "signatures");
}

export function detectSignatureImageExt(
  buffer: Buffer,
): SignatureFileExt | null {
  if (!buffer || buffer.length < 12) return null;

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

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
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

export function validateSignatureImageUpload(input: {
  fileName?: string;
  mimeType?: string;
  buffer: Buffer;
}): { ok: true; ext: SignatureFileExt } | { ok: false; error: string } {
  const { fileName = "", mimeType = "", buffer } = input;

  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "ไม่พบข้อมูลไฟล์รูปลายเซ็น" };
  }

  if (buffer.length > MAX_SIGNATURE_FILE_BYTES) {
    return {
      ok: false,
      error: "ขนาดไฟล์รูปลายเซ็นต้องไม่เกิน 2MB กรุณาเลือกไฟล์ที่มีขนาดเล็กลง",
    };
  }

  const rawExt = extname(fileName).replace(/^\./, "").toLowerCase();
  const normalizedMime = mimeType.trim().toLowerCase();
  const mimeExt = MIME_TO_EXT[normalizedMime];
  const magicExt = detectSignatureImageExt(buffer);

  if (rawExt && !ALLOWED_EXT_SET.has(rawExt as SignatureFileExt)) {
    return {
      ok: false,
      error:
        "รองรับเฉพาะไฟล์รูปภาพนามสกุล .png, .jpg, .jpeg และ .webp เท่านั้น",
    };
  }

  if (
    normalizedMime &&
    !mimeExt &&
    normalizedMime !== "application/octet-stream"
  ) {
    return {
      ok: false,
      error: "ประเภทไฟล์ไม่รองรับ กรุณาอัปโหลดไฟล์ .png, .jpg, .jpeg หรือ .webp",
    };
  }

  if (!magicExt) {
    return {
      ok: false,
      error: "ไฟล์นี้ไม่ใช่รูปภาพที่ถูกต้อง (รองรับเฉพาะ PNG, JPG และ WebP)",
    };
  }

  const finalExt: SignatureFileExt =
    magicExt === "jpg" && rawExt === "jpeg" ? "jpeg" : magicExt;

  return { ok: true, ext: finalExt };
}

export function getSignatureContentType(filename: string): string {
  const rawExt = extname(filename)
    .replace(/^\./, "")
    .toLowerCase() as SignatureFileExt;
  return EXT_TO_CONTENT_TYPE[rawExt] || "application/octet-stream";
}

export function resolveSafeSignatureFilePath(rawFilename: string): {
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
    !SAFE_SIGNATURE_FILENAME_RE.test(filename)
  ) {
    return null;
  }

  return {
    filename,
    filePath: join(getSignaturesDir(), filename),
    fallbackFilePath: join(getPublicSignaturesDir(), filename),
  };
}

export function extractSignatureFilenameFromUrl(url?: string | null): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const cleanPath = trimmed.split("?")[0].split("#")[0];
  const match = cleanPath.match(/^\/api\/signatures\/([^/]+)$/i);
  if (!match) return null;
  const resolved = resolveSafeSignatureFilePath(match[1]);
  return resolved ? resolved.filename : null;
}

export function isValidSignatureUrl(url?: string | null): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return true;
  return extractSignatureFilenameFromUrl(trimmed) !== null;
}

export function buildSignatureUrl(
  filename: string,
  timestamp = Date.now(),
): string {
  return `/api/signatures/${encodeURIComponent(filename)}?t=${timestamp}`;
}

export async function saveSignatureImage(
  buffer: Buffer,
  ext: SignatureFileExt,
  timestamp = Date.now(),
): Promise<{ filename: string; filePath: string; url: string }> {
  const dir = getSignaturesDir();
  await mkdir(dir, { recursive: true });

  const suffix = randomBytes(6).toString("hex");
  const filename = `sig-${timestamp}-${suffix}.${ext}`;
  const filePath = join(dir, filename);
  await writeFile(filePath, buffer);

  return {
    filename,
    filePath,
    url: buildSignatureUrl(filename, timestamp),
  };
}

export async function deleteSignatureFileByUrl(
  url?: string | null,
): Promise<boolean> {
  const filename = extractSignatureFilenameFromUrl(url);
  if (!filename) return false;
  const resolved = resolveSafeSignatureFilePath(filename);
  if (!resolved) return false;

  let removed = false;
  for (const candidate of [resolved.filePath, resolved.fallbackFilePath]) {
    try {
      const st = await stat(candidate);
      if (st.isFile()) {
        await unlink(candidate);
        removed = true;
      }
    } catch {
      // ignore ENOENT
    }
  }
  return removed;
}
