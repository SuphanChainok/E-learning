import { NextResponse, type NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { createPasswordResetToken, throttle } from "../../../../lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "กรุณาระบุอีเมลให้ถูกต้อง" }, { status: 400 });
    }

    if (!(await throttle(email))) {
      return NextResponse.json(
        { error: "มีการร้องขอหลายครั้งเกินไป กรุณารอ 15 นาที" },
        { status: 429 },
      );
    }

    const resetData = await createPasswordResetToken(email);

    // แม้ไม่มีผู้ใช้ในระบบ ก็ส่งข้อความสำเร็จเพื่อความปลอดภัย (Prevent User Enumeration)
    if (!resetData) {
      return NextResponse.json({
        ok: true,
        message: "หากอีเมลนี้มีอยู่ในระบบ ลิงก์สำหรับตั้งรหัสผ่านใหม่จะถูกส่งไปยังกล่องข้อความของคุณ",
      });
    }

    const { token, user } = resetData;
    const origin =
      req.headers.get("origin") ||
      process.env.NEXTAUTH_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      "http://localhost:3000";
    const resetUrl = `${origin.replace(/\/+$/, "")}/reset-password/${token}`;

    const gmailUser = process.env.GMAIL_USER?.trim();
    const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();

    if (gmailUser && gmailPass) {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });

      const htmlContent = `
        <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 540px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff; color: #0f172a;">
          <h2 style="color: #064e3b; margin: 0 0 12px; font-size: 22px;">AAG+ Learning Platform</h2>
          <p style="font-size: 15px; color: #334155; line-height: 1.6; margin: 0 0 16px;">
            สวัสดีคุณ <strong>${user.name || email}</strong>,
          </p>
          <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 24px;">
            เราได้รับคำขอรีเซ็ตรหัสผ่านสำหรับบัญชีผู้ใช้งานของคุณ คุณสามารถคลิกปุ่มด้านล่างเพื่อกำหนดรหัสผ่านใหม่:
          </p>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${resetUrl}" style="background-color: #047857; color: #ffffff; text-decoration: none; padding: 14px 28px; border-radius: 12px; font-weight: 600; font-size: 15px; display: inline-block; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">
              ตั้งรหัสผ่านใหม่
            </a>
          </div>
          <p style="font-size: 13px; color: #64748b; margin: 24px 0 8px;">
            หรือคัดลอกลิงก์นี้ไปวางในเบราว์เซอร์:
          </p>
          <p style="font-size: 12px; word-break: break-all; color: #0284c7; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0;">
            ${resetUrl}
          </p>
          <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 24px 0;" />
          <p style="font-size: 12px; color: #94a3b8; margin: 0;">
            * ลิงก์นี้มีอายุการใช้งาน <strong>1 ชั่วโมง</strong> หากคุณไม่ได้ส่งคำขอนี้ สามารถละเว้นอีเมลนี้ได้อย่างปลอดภัย
          </p>
        </div>
      `;

      await transporter.sendMail({
        from: `"AAG+ Learning" <${gmailUser}>`,
        to: email,
        subject: "[AAG+ Learning] ลิงก์สำหรับตั้งรหัสผ่านใหม่",
        text: `กรุณาคลิกลิงก์เพื่อตั้งรหัสผ่านใหม่: ${resetUrl} (หมดอายุใน 1 ชั่วโมง)`,
        html: htmlContent,
      });
    }

    return NextResponse.json({
      ok: true,
      message: "ระบบได้ส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปยังอีเมลของคุณเรียบร้อยแล้ว",
    });
  } catch (error) {
    console.error("Forgot password API error:", error);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการดำเนินการ กรุณาลองใหม่อีกครั้ง" },
      { status: 500 },
    );
  }
}
