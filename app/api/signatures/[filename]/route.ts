import { NextResponse, type NextRequest } from "next/server";
import { readFile, stat } from "node:fs/promises";
import {
  getSignatureContentType,
  resolveSafeSignatureFilePath,
} from "../../../../lib/signature.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function findExistingSignatureFile(rawFilename: string): Promise<{
  filename: string;
  filePath: string;
  size: number;
} | null> {
  const resolved = resolveSafeSignatureFilePath(rawFilename);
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
      // try next candidate
    }
  }
  return null;
}

export async function HEAD(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename: rawFilename } = await params;
  const resolved = resolveSafeSignatureFilePath(rawFilename);
  if (!resolved) {
    return new NextResponse(null, { status: 400 });
  }

  const found = await findExistingSignatureFile(rawFilename);
  if (!found) {
    return new NextResponse(null, { status: 404 });
  }

  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": getSignatureContentType(found.filename),
      "Content-Length": String(found.size),
      "Cache-Control": "public, max-age=3600",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename: rawFilename } = await params;
  const resolved = resolveSafeSignatureFilePath(rawFilename);
  if (!resolved) {
    return NextResponse.json(
      { error: "ชื่อไฟล์รูปลายเซ็นไม่ถูกต้อง" },
      { status: 400 },
    );
  }

  const found = await findExistingSignatureFile(rawFilename);
  if (!found) {
    return NextResponse.json(
      { error: "ไม่พบไฟล์รูปลายเซ็น" },
      { status: 404 },
    );
  }

  try {
    const buffer = await readFile(found.filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": getSignatureContentType(found.filename),
        "Content-Length": String(buffer.length),
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "ไม่พบไฟล์รูปลายเซ็น" },
      { status: 404 },
    );
  }
}
