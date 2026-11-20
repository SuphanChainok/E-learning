import { NextResponse, type NextRequest } from "next/server";
import { resetUserPasswordWithToken } from "../../../../lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = String(body?.token || "").trim();
    const newPassword = String(body?.newPassword || "");
    const confirmPassword =
      typeof body?.confirmPassword === "string"
        ? body.confirmPassword
        : undefined;
    const mode = String(body?.mode || "").trim().toLowerCase();

    if (!token || !newPassword) {
      return NextResponse.json(
        { ok: false, error: "ข้อมูลไม่ครบถ้วน กรุณาระบุรหัสผ่านใหม่" },
        { status: 400 },
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { ok: false, error: "รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร" },
        { status: 400 },
      );
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return NextResponse.json(
        { ok: false, error: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน" },
        { status: 400 },
      );
    }

    const result = await resetUserPasswordWithToken(token, newPassword);

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error || "ไม่สามารถตั้งรหัสผ่านได้ ลิงก์อาจหมดอายุแล้ว",
        },
        { status: 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      message:
        mode === "setup"
          ? "ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรกเรียบร้อยแล้ว กำลังพากลับไปยังหน้าเข้าสู่ระบบ..."
          : "ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว สามารถเข้าสู่ระบบได้ทันที",
    });
  } catch (error) {
    console.error("Reset password API error:", error);
    return NextResponse.json(
      { ok: false, error: "เกิดข้อผิดพลาดในการตั้งรหัสผ่านใหม่" },
      { status: 500 },
    );
  }
}
