export const VIDEO_CHUNK_SIZE_BYTES = 5 * 1024 * 1024; // 5MB ต่อชิ้น
export const SUPPORTED_VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"] as const;

export interface VideoUploadProgress {
  percent: number;
  uploadedBytes: number;
  totalBytes: number;
  chunkIndex: number;
  totalChunks: number;
}

export interface VideoUploadResult {
  ok: boolean;
  url: string;
  filename: string;
  size?: number;
}

export function isSupportedVideoFile(file: Pick<File, "name" | "type">): boolean {
  const lowerName = (file.name || "").trim().toLowerCase();
  return SUPPORTED_VIDEO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

function generateUploadId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, "");
  }
  return `vid_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

async function parseJsonSafely(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { error: text.slice(0, 200) };
  }
}

export async function uploadVideoInChunks(
  file: File,
  options?: {
    endpoint?: string;
    prefix?: "upload" | "cover";
    chunkSizeBytes?: number;
    authHeaders?: Record<string, string>;
    maxRetriesPerChunk?: number;
    onProgress?: (progress: VideoUploadProgress) => void;
  },
): Promise<VideoUploadResult> {
  if (!isSupportedVideoFile(file)) {
    throw new Error("รองรับเฉพาะไฟล์วิดีโอ .mp4, .webm หรือ .mov เท่านั้น");
  }

  const endpoint = options?.endpoint || "/api/admin/upload-video";
  const prefix = options?.prefix || "upload";
  const chunkSize = options?.chunkSizeBytes || VIDEO_CHUNK_SIZE_BYTES;
  const maxRetries = options?.maxRetriesPerChunk ?? 3;
  const authHeaders = options?.authHeaders || {};
  const uploadId = generateUploadId();

  const totalBytes = file.size;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / chunkSize));

  options?.onProgress?.({
    percent: 0,
    uploadedBytes: 0,
    totalBytes,
    chunkIndex: 0,
    totalChunks,
  });

  try {
    let finalResult: VideoUploadResult | null = null;

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      const start = chunkIndex * chunkSize;
      const end = Math.min(totalBytes, start + chunkSize);
      const chunkBlob = file.slice(start, end);

      let attempt = 0;
      let chunkResponse: Record<string, unknown> | null = null;
      let lastError: Error | null = null;

      while (attempt < maxRetries) {
        attempt += 1;
        try {
          const formData = new FormData();
          formData.append("uploadId", uploadId);
          formData.append("chunkIndex", String(chunkIndex));
          formData.append("totalChunks", String(totalChunks));
          formData.append("filename", file.name);
          formData.append("prefix", prefix);
          formData.append("chunk", chunkBlob, file.name);

          const res = await fetch(endpoint, {
            method: "POST",
            credentials: "same-origin",
            headers: authHeaders,
            body: formData,
          });
          const data = await parseJsonSafely(res);

          if (!res.ok) {
            const errMsg =
              typeof data.error === "string" && data.error
                ? data.error
                : `อัปโหลดชิ้นส่วนที่ ${chunkIndex + 1}/${totalChunks} ไม่สำเร็จ (HTTP ${res.status})`;
            const err = new Error(errMsg) as Error & { nonRetryable?: boolean };
            if (res.status >= 400 && res.status < 500) {
              err.nonRetryable = true;
            }
            throw err;
          }

          chunkResponse = data;
          lastError = null;
          break;
        } catch (err) {
          lastError =
            err instanceof Error ? err : new Error("อัปโหลดวิดีโอไม่สำเร็จ");
          const nonRetryable = Boolean(
            (err as { nonRetryable?: boolean } | null)?.nonRetryable,
          );
          if (nonRetryable || attempt >= maxRetries) {
            throw lastError;
          }
          await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        }
      }

      if (lastError) {
        throw lastError;
      }

      const uploadedBytes = end;
      const percent =
        totalBytes > 0
          ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100))
          : 100;

      options?.onProgress?.({
        percent,
        uploadedBytes,
        totalBytes,
        chunkIndex,
        totalChunks,
      });

      if (chunkIndex === totalChunks - 1 && chunkResponse) {
        finalResult = {
          ok: Boolean(chunkResponse.ok),
          url: String(chunkResponse.url || ""),
          filename: String(chunkResponse.filename || ""),
          size:
            typeof chunkResponse.size === "number"
              ? chunkResponse.size
              : totalBytes,
        };
      }
    }

    if (!finalResult || !finalResult.ok || !finalResult.url) {
      throw new Error("เซิร์ฟเวอร์ไม่ได้ส่ง URL ของวิดีโอกลับมาหลังอัปโหลดเสร็จ");
    }

    return finalResult;
  } catch (err) {
    // ลบไฟล์ชั่วคราวบนเซิร์ฟเวอร์หากการอัปโหลดล้มเหลวกลางคัน
    fetch(`${endpoint}?uploadId=${encodeURIComponent(uploadId)}`, {
      method: "DELETE",
      credentials: "same-origin",
      headers: authHeaders,
    }).catch(() => {});
    throw err;
  }
}
