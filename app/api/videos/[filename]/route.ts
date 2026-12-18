import { NextResponse, type NextRequest } from "next/server";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAFE_VIDEO_FILENAME_RE = /^[a-zA-Z0-9._-]+\.(mp4|webm|mov)$/i;

function getVideoContentType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  return "video/mp4";
}

function resolveSafeVideoPath(rawFilename: string): {
  filename: string;
  filePath: string;
} | null {
  const filename = decodeURIComponent(rawFilename || "").trim();
  if (
    !filename ||
    filename.includes("..") ||
    filename.includes("/") ||
    filename.includes("\\") ||
    !SAFE_VIDEO_FILENAME_RE.test(filename)
  ) {
    return null;
  }
  return {
    filename,
    filePath: join(process.cwd(), "public", "videos", filename),
  };
}

function parseByteRange(
  rangeHeader: string,
  fileSize: number,
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  let start: number;
  let end: number;

  if (!rawStart && rawEnd) {
    // Suffix byte range: bytes=-500 (500 ไบต์สุดท้าย)
    const suffixLength = Number(rawEnd);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, fileSize - suffixLength);
    end = fileSize - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Number(rawEnd) : fileSize - 1;
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= fileSize ||
    end < start
  ) {
    return null;
  }

  return {
    start,
    end: Math.min(end, fileSize - 1),
  };
}

export async function HEAD(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename: rawFilename } = await params;
  const resolved = resolveSafeVideoPath(rawFilename);
  if (!resolved) {
    return new NextResponse(null, { status: 400 });
  }

  try {
    const fileStat = await stat(resolved.filePath);
    if (!fileStat.isFile()) {
      return new NextResponse(null, { status: 404 });
    }
    return new NextResponse(null, {
      status: 200,
      headers: {
        "Content-Type": getVideoContentType(resolved.filename),
        "Content-Length": String(fileStat.size),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename: rawFilename } = await params;
  const resolved = resolveSafeVideoPath(rawFilename);
  if (!resolved) {
    return NextResponse.json(
      { error: "ชื่อไฟล์วิดีโอไม่ถูกต้อง" },
      { status: 400 },
    );
  }

  let fileStat;
  try {
    fileStat = await stat(resolved.filePath);
    if (!fileStat.isFile()) {
      return NextResponse.json({ error: "ไม่พบไฟล์วิดีโอ" }, { status: 404 });
    }
  } catch {
    return NextResponse.json({ error: "ไม่พบไฟล์วิดีโอ" }, { status: 404 });
  }

  const fileSize = fileStat.size;
  const contentType = getVideoContentType(resolved.filename);
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    const parsed = parseByteRange(rangeHeader, fileSize);
    if (!parsed) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${fileSize}`,
          "Accept-Ranges": "bytes",
        },
      });
    }

    const { start, end } = parsed;
    const chunkLength = end - start + 1;
    const nodeStream = createReadStream(resolved.filePath, { start, end });
    req.signal?.addEventListener("abort", () => {
      nodeStream.destroy();
    });

    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkLength),
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const nodeStream = createReadStream(resolved.filePath);
  req.signal?.addEventListener("abort", () => {
    nodeStream.destroy();
  });

  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(fileSize),
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
