import { NextResponse, type NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { createFirstTimeSetupToken, throttle } from "../../../../lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildFirstTimeSetupEmailHtml(userName: string, setupUrl: string): string {
  return `
    <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 28px; border: 1px solid #d1fae5; border-radius: 18px; background: #ffffff; color: #0f172a;">
      <div style="border-bottom: 2px solid #ecfdf5; padding-bottom: 16px; margin-bottom: 22px;">
        <span style="display: inline-block; background: #ecfdf5; color: #047857; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">
          AGE GROUP · LEARNING PLATFORM
        </span>
        <h2 style="color: #064e3b; margin: 12px 0 0; font-size: 22px; line-height: 1.3;">
          ยินดีต้อนรับสู่ระบบการเรียนรู้ AGE Group
        </h2>
      </div>

      <p style="font-size: 15px; color: #1e293b; line-height: 1.65; margin: 0 0 14px;">
        สวัสดีคุณ <strong>${userName}</strong>,
      </p>
      <p style="font-size: 14px; color: #475569; line-height: 1.65; margin: 0 0 24px;">
        บัญชีองค์กรของคุณพร้อมใช้งานแล้ว กรุณากดปุ่มด้านล่างเพื่อตั้งรหัสผ่านสำหรับเข้าสู่ระบบครั้งแรก:
      </p>

      <div style="text-align: center; margin: 28px 0;">
        <a
          href="${setupUrl}"
          style="background-color: #047857; color: #ffffff; text-decoration: none; padding: 14px 30px; border-radius: 12px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 6px 14px -3px rgba(4, 120, 87, 0.35);"
        >
          ตั้งรหัสผ่านเข้าใช้งานครั้งแรก
        </a>
      </div>

      <p style="font-size: 12px; color: #64748b; margin: 22px 0 8px;">
        หากปุ่มด้านบนไม่สามารถกดได้ กรุณาคัดลอกลิงก์ด้านล่างไปเปิดในเบราว์เซอร์:
      </p>
      <p style="font-size: 12px; word-break: break-all; color: #047857; background: #f0fdf4; padding: 12px; border-radius: 10px; border: 1px solid #bbf7d0; margin: 0;">
        ${setupUrl}
      </p>

      <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 24px 0 16px;" />
      <p style="font-size: 12px; color: #94a3b8; margin: 0; line-height: 1.6;">
        * ลิงก์นี้มีอายุการใช้งาน <strong>30 นาที</strong> เพื่อความปลอดภัยของบัญชีผู้ใช้งาน หากคุณไม่ได้เป็นผู้ส่งคำขอนี้ สามารถละเว้นอีเมลฉบับนี้ได้
      </p>
    </div>
  `;
}

function createSmtpTransporter() {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || "587");
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpSecure =
    process.env.SMTP_SECURE === "true" || smtpPort === 465;

  if (smtpHost && smtpUser && smtpPass) {
    return {
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port: Number.isFinite(smtpPort) ? smtpPort : 587,
        secure: smtpSecure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      }),
      from:
        process.env.SMTP_FROM?.trim() ||
        `"AGE Group Learning" <${smtpUser}>`,
    };
  }

  // Fallback ไปใช้ค่า GMAIL_USER / GMAIL_APP_PASSWORD เดิมของระบบหากตั้งค่าไว้
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (gmailUser && gmailPass) {
    return {
      transporter: nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      }),
      from: `"AGE Group Learning" <${gmailUser}>`,
    };
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: "กรุณาระบุอีเมลบริษัทให้ถูกต้อง" },
        { status: 400 },
      );
    }

    if (!(await throttle(`first-time-setup:${email}`))) {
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
      const status = setupResult.code === "NOT_FOUND" ? 404 : 409;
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
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      req.headers.get("origin") ||
      process.env.NEXTAUTH_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "http://localhost:3000"
    ).replace(/\/+$/, "");

    const setupUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}&mode=setup`;
    const mailer = createSmtpTransporter();

    if (mailer) {
      await mailer.transporter.sendMail({
        from: mailer.from,
        to: email,
        subject: "[AGE Group Learning] ลิงก์ตั้งรหัสผ่านสำหรับเข้าใช้งานครั้งแรก",
        text: `สวัสดีคุณ ${user.name || email}\n\nกรุณาคลิกลิงก์เพื่อตั้งรหัสผ่านเข้าใช้งานครั้งแรก (หมดอายุใน 30 นาที):\n${setupUrl}`,
        html: buildFirstTimeSetupEmailHtml(user.name || email, setupUrl),
      });
    } else {
      // โหมดพัฒนา/ยังไม่ได้ตั้งค่า SMTP: แสดงลิงก์ใน Terminal ของเซิร์ฟเวอร์เพื่อให้ทดสอบได้ทันที
      console.log(
        `\n[AGE Group LMS - First-Time Password Setup]\nEmail: ${email}\nSetup URL (expires in 30 mins): ${setupUrl}\n`,
      );
    }

    return NextResponse.json(
      {
        ok: true,
        emailSent: Boolean(mailer),
        message:
          "ส่งลิงก์ตั้งรหัสผ่านไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบกล่องข้อความหรือโฟลเดอร์สแปม",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("POST /api/auth/first-time-setup error:", error);
    return NextResponse.json(
      {
        ok: false,
        error: "เกิดข้อผิดพลาดในการส่งลิงก์ตั้งรหัสผ่าน กรุณาลองใหม่อีกครั้ง",
      },
      { status: 500 },
    );
  }
}
