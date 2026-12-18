import { NextResponse, type NextRequest } from "next/server";
import {
  createFirstTimeSetupToken,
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
      `[FirstTimeSetup] เริ่มคำขอตั้งรหัสผ่านครั้งแรก -> ค้นหาอีเมล: "${email}"`,
    );

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.warn(
        `[FirstTimeSetup] รูปแบบอีเมลไม่ถูกต้อง -> email="${email}"`,
      );
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุอีเมลบริษัทให้ถูกต้อง" },
        { status: 400 },
      );
    }

    if (!(await throttle(`first-time-setup:${email}`))) {
      console.warn(
        `[FirstTimeSetup] เกินอัตราคำขอ (rate-limited) -> email="${email}"`,
      );
      return NextResponse.json(
        {
          ok: false,
          error: "มีการส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง",
        },
        { status: 429 },
      );
    }

    const setupResult = await createFirstTimeSetupToken(email);

    if (!setupResult.ok) {
      const status =
        setupResult.code === "NOT_FOUND"
          ? 404
          : setupResult.code === "INACTIVE"
            ? 403
            : 409;
      console.log(
        `[FirstTimeSetup] ไม่เข้าเงื่อนไขส่งเมล -> email="${email}" reason="${setupResult.code}" message="${setupResult.error}"`,
      );
      return NextResponse.json(
        {
          ok: false,
          code: setupResult.code,
          error: setupResult.error,
        },
        { status },
      );
    }

    const { token, user } = setupResult;
    const recipientEmail = (
      user.email ||
      user.userPrincipalName ||
      email
    )
      .trim()
      .toLowerCase();

    console.log(
      `[FirstTimeSetup] พบผู้ใช้ใน DB และยังไม่มีรหัสผ่าน -> userId="${user.id}" dbEmail="${user.email}" azureId="${user.azureId || "-"}" กำลังส่งอีเมลไปยัง "${recipientEmail}"`,
    );

    const baseUrl = resolveAppBaseUrl(req);
    const setupUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}&mode=setup`;

    const mailResult = await sendProjectEmail({
      to: recipientEmail,
      subject: "[AGE Group Learning] ลิงก์ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรก",
      text: `สวัสดีคุณ ${user.name || recipientEmail}\n\nกรุณาคลิกลิงก์เพื่อตั้งรหัสผ่านเข้าใช้งานครั้งแรก (หมดอายุใน 30 นาที):\n${setupUrl}`,
      html: buildPasswordLinkEmailHtml({
        userName: user.name || recipientEmail,
        actionUrl: setupUrl,
        mode: "setup",
        expiresMinutes: 30,
      }),
      tag: "First-Time Password Setup",
      debugLink: setupUrl,
    });

    const sentAt = await recordUserLastEmailSent(user.id);

    return NextResponse.json(
      {
        ok: true,
        emailSent: mailResult.sent,
        lastEmailSentAt: sentAt.toISOString(),
        message:
          "ส่งลิงก์ตั้งรหัสผ่านไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบกล่องข้อความหรือโฟลเดอร์สแปม",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      `[FirstTimeSetup] เกิดข้อผิดพลาดในการส่งลิงก์ตั้งรหัสผ่าน -> email="${searchedEmail}"`,
      error,
    );
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? `เกิดข้อผิดพลาดในการส่งอีเมลตั้งรหัสผ่าน: ${error.message}`
            : "เกิดข้อผิดพลาดในการส่งลิงก์ตั้งรหัสผ่าน กรุณาลองใหม่อีกครั้ง",
      },
      { status: 500 },
    );
  }
}
