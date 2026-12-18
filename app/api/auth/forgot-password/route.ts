import { NextResponse, type NextRequest } from "next/server";
import {
  createPasswordResetToken,
  recordUserLastEmailSent,
  throttle,
} from "../../../../lib/store.ts";
import {
  buildPasswordLinkEmailHtml,
  resolveAppBaseUrl,
  sendProjectEmail,
} from "../../../../lib/mailer.ts";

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

    console.log(
      `[ForgotPassword] เริ่มคำขอลืมรหัสผ่าน -> ค้นหาอีเมล: "${email}"`,
    );

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.warn(`[ForgotPassword] รูปแบบอีเมลไม่ถูกต้อง -> email="${email}"`);
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุอีเมลให้ถูกต้อง" },
        { status: 400 },
      );
    }

    if (!(await throttle(email))) {
      console.warn(
        `[ForgotPassword] เกินอัตราคำขอ (rate-limited) -> email="${email}"`,
      );
      return NextResponse.json(
        { ok: false, error: "มีการร้องขอหลายครั้งเกินไป กรุณารอ 15 นาที" },
        { status: 429 },
      );
    }

    const resetData = await createPasswordResetToken(email);

    if (!resetData) {
      console.log(
        `[ForgotPassword] ไม่พบอีเมล "${email}" ในฐานข้อมูล -> ไม่ส่งอีเมล`,
      );
      return NextResponse.json(
        {
          ok: true,
          emailSent: false,
          message:
            "หากอีเมลนี้มีอยู่ในระบบ ลิงก์สำหรับตั้งรหัสผ่านใหม่จะถูกส่งไปยังกล่องข้อความของคุณ",
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { token, user } = resetData;

    if (user.isActive === false) {
      console.log(
        `[ForgotPassword] พบบัญชี userId="${user.id}" email="${user.email}" แต่บัญชีถูกปิดใช้งาน (isActive=false) -> ไม่ส่งอีเมล`,
      );
      return NextResponse.json(
        {
          ok: false,
          error:
            "บัญชีผู้ใช้งานนี้ถูกปิดการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const recipientEmail = (
      user.email ||
      user.userPrincipalName ||
      email
    )
      .trim()
      .toLowerCase();

    console.log(
      `[ForgotPassword] พบผู้ใช้ใน DB -> userId="${user.id}" dbEmail="${user.email}" azureId="${user.azureId || "-"}" เข้าเงื่อนไขส่งเมลไปยัง "${recipientEmail}"`,
    );

    const baseUrl = resolveAppBaseUrl(req);
    const resetUrl = `${baseUrl}/reset-password/${encodeURIComponent(token)}`;

    const mailResult = await sendProjectEmail({
      to: recipientEmail,
      subject: "[AGE Group Learning] ลิงก์สำหรับตั้งรหัสผ่านใหม่",
      text: `สวัสดีคุณ ${user.name || recipientEmail}\n\nกรุณาคลิกลิงก์เพื่อตั้งรหัสผ่านใหม่ (หมดอายุใน 60 นาที):\n${resetUrl}`,
      html: buildPasswordLinkEmailHtml({
        userName: user.name || recipientEmail,
        actionUrl: resetUrl,
        mode: "reset",
        expiresMinutes: 60,
      }),
      tag: "Forgot Password",
      debugLink: resetUrl,
    });

    const sentAt = await recordUserLastEmailSent(user.id);

    return NextResponse.json(
      {
        ok: true,
        emailSent: mailResult.sent,
        lastEmailSentAt: sentAt.toISOString(),
        message:
          "ระบบได้ส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปยังอีเมลของคุณเรียบร้อยแล้ว",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      `[ForgotPassword] เกิดข้อผิดพลาดในการส่งลิงก์รีเซ็ตรหัสผ่าน -> email="${searchedEmail}"`,
      error,
    );
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? `เกิดข้อผิดพลาดในการส่งอีเมลรีเซ็ตรหัสผ่าน: ${error.message}`
            : "เกิดข้อผิดพลาดในการดำเนินการ กรุณาลองใหม่อีกครั้ง",
      },
      { status: 500 },
    );
  }
}
