import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../lib/security.ts";
import {
  getUserNotifications,
  markNotificationsRead,
} from "../../../lib/notifications.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getSessionUserId(req: NextRequest): string | null {
  const cookieToken = req.cookies.get("aag_session")?.value;
  if (cookieToken) {
    const payload = readSessionPayload(cookieToken);
    if (payload?.id) return payload.id;
  }
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const bearer = auth.slice(7).trim();
    const payload = readSessionPayload(bearer);
    if (payload?.id) return payload.id;
  }
  return null;
}

// GET /api/notifications — ดึงรายการแจ้งเตือนล่าสุด 30 รายการของ User ที่ล็อกอิน + unreadCount
export async function GET(req: NextRequest) {
  try {
    const userId = getSessionUserId(req);
    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบเพื่อดูการแจ้งเตือน" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { notifications, unreadCount } = await getUserNotifications(userId, 30);

    return NextResponse.json(
      {
        ok: true,
        notifications,
        unreadCount,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("GET /api/notifications error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "ไม่สามารถโหลดการแจ้งเตือนได้",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

// PATCH /api/notifications — รองรับ { notificationId } หรือ { markAll: true }
export async function PATCH(req: NextRequest) {
  try {
    const userId = getSessionUserId(req);
    if (!userId) {
      return NextResponse.json(
        { ok: false, error: "กรุณาเข้าสู่ระบบก่อนอัปเดตสถานะการแจ้งเตือน" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    const body = await req.json().catch(() => ({}));
    const markAll = Boolean(body?.markAll);
    const notificationId = String(body?.notificationId || "").trim();

    if (!markAll && !notificationId) {
      return NextResponse.json(
        {
          ok: false,
          error: "กรุณาระบุ notificationId หรือ markAll: true",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await markNotificationsRead(userId, {
      markAll,
      notificationId: notificationId || undefined,
    });

    return NextResponse.json(
      {
        ok: result.ok,
        unreadCount: result.unreadCount,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("PATCH /api/notifications error:", err);
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "ไม่สามารถอัปเดตสถานะการแจ้งเตือนได้",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
