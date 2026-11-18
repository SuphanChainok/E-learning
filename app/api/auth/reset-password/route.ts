import { NextResponse, type NextRequest } from "next/server";
import { resetUserPasswordWithToken } from "../../../../lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const token = String(body.token || "").trim();
    const newPassword = String(body.newPassword || "");

    if (!token || !newPassword) {
      return NextResponse.json({ error: "ข้อมูลไม่ครบถ้วน" }, { status: 400 });
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร" },
        { status: 400 },
      );
    }

    const result = await resetUserPasswordWithToken(token, newPassword);

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "ไม่สามารถรีเซ็ตรหัสผ่านได้" },
        { status: 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: "ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว สามารถเข้าสู่ระบบได้ทันที",
    });
  } catch (error) {
    console.error("Reset password API error:", error);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการตั้งรหัสผ่านใหม่" },
      { status: 500 },
    );
  }
}
