import { NextResponse, type NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { readSessionPayload, verifyPassword } from "../../../../lib/security.ts";
import { database, memory, demo, userBy } from "../../../../lib/store.ts";
import { User } from "../../../../lib/types.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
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
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: "กรุณากรอกข้อมูลให้ครบถ้วน" }, { status: 400 });
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json({ error: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน" }, { status: 400 });
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร" },
        { status: 400 },
      );
    }

    const user = await userBy("id", sessionData.id);
    if (!user) {
      return NextResponse.json({ error: "ไม่พบข้อมูลผู้ใช้งานในระบบ" }, { status: 404 });
    }

    // ตรวจสอบ Current Password
    const isCurrentMatch = user.password
      ? verifyPassword(currentPassword, user.password)
      : false;

    if (!isCurrentMatch) {
      return NextResponse.json({ error: "รหัสผ่านเดิมไม่ถูกต้อง" }, { status: 400 });
    }

    // Hash รหัสผ่านใหม่ด้วย bcrypt
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    if (demo) {
      const store = memory();
      const target = store.users.find((u: User) => u.id === sessionData.id);
      if (target) {
        target.password = hashedNewPassword;
        target.updatedAt = new Date();
      }
    } else {
      const db = await database();
      await db.collection("users").updateOne(
        { id: sessionData.id },
        { $set: { password: hashedNewPassword, updatedAt: new Date() } },
      );
    }

    return NextResponse.json({
      ok: true,
      message: "เปลี่ยนรหัสผ่านสำเร็จแล้ว",
    });
  } catch (err: unknown) {
    console.error("change-password error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการเปลี่ยนรหัสผ่าน" },
      { status: 500 },
    );
  }
}
