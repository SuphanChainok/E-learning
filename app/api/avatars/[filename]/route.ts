import { NextResponse, type NextRequest } from "next/server";
import { readFile, stat } from "node:fs/promises";
import {
  getAvatarContentType,
  resolveSafeAvatarFilePath,
} from "../../../../lib/avatar.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function findExistingAvatarFile(rawFilename: string): Promise<{
  filename: string;
  filePath: string;
  size: number;
} | null> {
  const resolved = resolveSafeAvatarFilePath(rawFilename);
  if (!resolved) return null;

  for (const candidate of [resolved.filePath, resolved.fallbackFilePath]) {
    try {
      const fileStat = await stat(candidate);
      if (fileStat.isFile()) {
        return {
          filename: resolved.filename,
          filePath: candidate,
          size: fileStat.size,
        };
      }
    } catch {
      // ลองตรวจ path ถัดไป
    }
  }
  return null;
}

export async function HEAD(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename: rawFilename } = await params;
  const resolved = resolveSafeAvatarFilePath(rawFilename);
  if (!resolved) {
    return new NextResponse(null, { status: 400 });
  }

  const found = await findExistingAvatarFile(rawFilename);
  if (!found) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": getAvatarContentType(found.filename),
      "Content-Length": String(found.size),
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename: rawFilename } = await params;
  const resolved = resolveSafeAvatarFilePath(rawFilename);
  if (!resolved) {
    return NextResponse.json(
      { error: "ชื่อไฟล์รูปโปรไฟล์ไม่ถูกต้อง" },
      { status: 400 },
    );
  }

  const found = await findExistingAvatarFile(rawFilename);
  if (!found) {
    return NextResponse.json(
      { error: "ไม่พบไฟล์รูปโปรไฟล์" },
      { status: 404 },
    );
  }

  try {
    const buffer = await readFile(found.filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": getAvatarContentType(found.filename),
        "Content-Length": String(buffer.length),
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "ไม่พบไฟล์รูปโปรไฟล์" },
      { status: 404 },
    );
  }
}
