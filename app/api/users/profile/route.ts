import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload } from "../../../../lib/security.ts";
import { database, memory, demo } from "../../../../lib/store.ts";
import { User } from "../../../../lib/types.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  try {
    const sessionCookie = req.cookies.get("aag_session")?.value;
    if (!sessionCookie) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนดำเนินการ" }, { status: 401 });
    }

    const sessionData = readSessionPayload(sessionCookie);
    if (!sessionData?.id) {
      return NextResponse.json({ error: "เซสชันไม่ถูกต้องหรือหมดอายุ" }, { status: 401 });
    }

    const body = await req.json();
    const name = String(body.name || "").trim();

    if (!name) {
      return NextResponse.json({ error: "กรุณากรอกชื่อ-นามสกุล" }, { status: 400 });
    }

    if (demo) {
      const store = memory();
      const target = store.users.find((u: User) => u.id === sessionData.id);
      if (target) {
        target.name = name;
        target.updatedAt = new Date();
      }
    } else {
      const db = await database();
      await db.collection("users").updateOne(
        { id: sessionData.id },
        { $set: { name, updatedAt: new Date() } },
      );
    }

    return NextResponse.json({
      ok: true,
      message: "อัปเดตข้อมูลส่วนตัวเรียบร้อยแล้ว",
      name,
    });
  } catch (err: unknown) {
    console.error("profile update error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการอัปเดตข้อมูล" },
      { status: 500 },
    );
  }
}
