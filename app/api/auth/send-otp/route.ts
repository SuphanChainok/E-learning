import { NextResponse, type NextRequest } from "next/server";
import { userBy, createAndSaveOtp, throttle } from "../../../../lib/store.ts";
import { buildOtpEmailHtml, sendProjectEmail } from "../../../../lib/mailer.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let searchedEmail = "";
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body?.email || "")
      .trim()
      .toLowerCase();
    searchedEmail = email;

    console.log(`[SendOTP] เริ่มคำขอส่ง OTP -> ค้นหาอีเมล: "${email}"`);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "กรุณากรอกรูปแบบอีเมลบริษัทให้ถูกต้อง" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!(await throttle(`otp:${email}`))) {
      return NextResponse.json(
        { error: "ขอรหัส OTP หลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่" },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }

    const user = await userBy("email", email);
    if (!user) {
      console.log(`[SendOTP] ไม่พบอีเมล "${email}" ในฐานข้อมูล`);
      return NextResponse.json(
        { error: "ไม่พบบัญชีผู้ใช้งานในระบบ" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (user.isActive === false) {
      console.log(
        `[SendOTP] พบบัญชี userId="${user.id}" แต่ถูกปิดใช้งาน (isActive=false)`,
      );
      return NextResponse.json(
        {
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const targetEmail = (user.email || user.userPrincipalName || email)
      .trim()
      .toLowerCase();

    console.log(
      `[SendOTP] พบผู้ใช้ใน DB -> userId="${user.id}" targetEmail="${targetEmail}" azureId="${user.azureId || "-"}"`,
    );

    const { otp, expiresAt } = await createAndSaveOtp(targetEmail);

    await sendProjectEmail({
      to: targetEmail,
      subject: `[AGE Group Learning] รหัส OTP สำหรับเข้าสู่ระบบ: ${otp}`,
      text: `รหัส OTP สำหรับเข้าสู่ระบบ AGE Group Learning ของคุณคือ ${otp} (มีอายุการใช้งาน 5 นาที)`,
      html: buildOtpEmailHtml({
        userName: user.displayName || user.name || targetEmail,
        otp,
      }),
      tag: "Login OTP",
    });

    return NextResponse.json(
      {
        ok: true,
        message: "ส่งรหัส OTP ไปยังอีเมลเรียบร้อยแล้ว",
        email: targetEmail,
        expiresInSeconds: 300,
        expiresAt: expiresAt.toISOString(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      `[SendOTP] ส่งอีเมล OTP ไม่สำเร็จ -> email="${searchedEmail}"`,
      error,
    );
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `ไม่สามารถส่งอีเมล OTP ได้: ${error.message}`
            : "เกิดข้อผิดพลาดในการส่งรหัส OTP",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
