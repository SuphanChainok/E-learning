/**
 * ตรวจสอบและแปลงลิงก์วิดีโอจาก Google Drive เป็น Embed URL (/preview)
 * รองรับรูปแบบ:
 * - https://drive.google.com/file/d/{FILE_ID}/view?...
 * - https://drive.google.com/file/d/{FILE_ID}/preview
 * - https://drive.google.com/file/u/0/d/{FILE_ID}/view
 * - https://drive.google.com/open?id={FILE_ID}
 * - https://drive.google.com/uc?id={FILE_ID}&export=download
 * - https://docs.google.com/file/d/{FILE_ID}/edit
 */

const GOOGLE_DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);
const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,}$/;
const PATH_FILE_ID_REGEX = /^\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,})(?:\/|$)/;

export function extractGoogleDriveFileId(rawUrl?: string | null): string | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!GOOGLE_DRIVE_HOSTS.has(host)) {
    return null;
  }

  const pathMatch = PATH_FILE_ID_REGEX.exec(parsed.pathname);
  if (pathMatch?.[1] && FILE_ID_PATTERN.test(pathMatch[1])) {
    return pathMatch[1];
  }

  const queryId = (parsed.searchParams.get("id") || "").trim();
  if (
    queryId &&
    FILE_ID_PATTERN.test(queryId) &&
    (parsed.pathname === "/open" ||
      parsed.pathname === "/uc" ||
      parsed.pathname.startsWith("/file/"))
  ) {
    return queryId;
  }

  return null;
}

export function getGoogleDriveEmbedUrl(rawUrl?: string | null): string | null {
  const fileId = extractGoogleDriveFileId(rawUrl);
  if (!fileId) return null;
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

export function isGoogleDriveVideoUrl(rawUrl?: string | null): boolean {
  return Boolean(extractGoogleDriveFileId(rawUrl));
}
