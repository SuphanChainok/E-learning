import type { NextRequest } from "next/server";
import nodemailer from "nodemailer";

export interface SmtpMailerConfig {
  transporter: ReturnType<typeof nodemailer.createTransport>;
  from: string;
  provider: "smtp" | "gmail";
  targetSummary: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  tag: string;
  debugLink?: string;
}

export interface SendEmailResult {
  sent: boolean;
  provider: "smtp" | "gmail" | "none";
  messageId?: string;
  accepted?: string[];
  rejected?: string[];
}

export function resolveAppBaseUrl(req: NextRequest): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`.replace(/\/+$/, "");
  }

  const envUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  if (envUrl) {
    return envUrl;
  }

  const origin = req.headers.get("origin")?.trim();
  if (origin && /^https?:\/\//i.test(origin)) {
    return origin.replace(/\/+$/, "");
  }

  try {
    return new URL(req.url).origin.replace(/\/+$/, "");
  } catch {
    return "http://localhost:3000";
  }
}

export function createProjectMailer(): SmtpMailerConfig | null {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || "587");
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpSecure = process.env.SMTP_SECURE === "true" || smtpPort === 465;

  if (smtpHost && smtpUser && smtpPass) {
    const port = Number.isFinite(smtpPort) ? smtpPort : 587;
    return {
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: smtpSecure,
        ...(port === 587 && !smtpSecure ? { requireTLS: true } : {}),
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
        tls: {
          minVersion: "TLSv1.2",
        },
      }),
      from:
        process.env.SMTP_FROM?.trim() ||
        `"AGE Group Learning" <${smtpUser}>`,
      provider: "smtp",
      targetSummary: `SMTP(${smtpHost}:${port}, user=${smtpUser})`,
    };
  }

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "").trim();
  if (gmailUser && gmailPass) {
    return {
      transporter: nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      }),
      from:
        process.env.SMTP_FROM?.trim() ||
        `"AGE Group Learning" <${gmailUser}>`,
      provider: "gmail",
      targetSummary: `Gmail(${gmailUser})`,
    };
  }

  return null;
}

export async function sendProjectEmail(
  input: SendEmailInput,
): Promise<SendEmailResult> {
  const recipient = String(input.to || "")
    .trim()
    .toLowerCase();
  const mailer = createProjectMailer();

  if (!mailer) {
    console.warn(
      `[Mailer][${input.tag}] ไม่พบการตั้งค่า SMTP (SMTP_HOST/SMTP_USER/SMTP_PASS) หรือ Gmail (GMAIL_USER/GMAIL_APP_PASSWORD) — ข้ามการส่งอีเมลจริงไปยัง ${recipient}`,
    );
    if (input.debugLink) {
      console.log(
        `\n[AGE Group LMS - ${input.tag}]\nEmail: ${recipient}\nURL: ${input.debugLink}\n`,
      );
    }
    return { sent: false, provider: "none" };
  }

  console.log(
    `[Mailer][${input.tag}] กำลังส่งอีเมลผ่าน ${mailer.targetSummary} -> to="${recipient}" subject="${input.subject}"`,
  );

  try {
    const info = await mailer.transporter.sendMail({
      from: mailer.from,
      to: recipient,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });

    const accepted = Array.isArray(info.accepted)
      ? info.accepted.map(String)
      : [];
    const rejected = Array.isArray(info.rejected)
      ? info.rejected.map(String)
      : [];

    console.log(
      `[Mailer][${input.tag}] ส่งอีเมลสำเร็จ -> to="${recipient}" messageId="${info.messageId}" accepted=${JSON.stringify(accepted)} rejected=${JSON.stringify(rejected)} response="${info.response || ""}"`,
    );

    if (rejected.length > 0 && accepted.length === 0) {
      throw new Error(
        `เซิร์ฟเวอร์อีเมลปฏิเสธผู้รับ ${rejected.join(", ")} (${info.response || "rejected"})`,
      );
    }

    return {
      sent: true,
      provider: mailer.provider,
      messageId: info.messageId,
      accepted,
      rejected,
    };
  } catch (err) {
    const smtpErr = err as Error & {
      code?: string;
      responseCode?: number;
      command?: string;
      response?: string;
    };
    console.error(`[Mailer][${input.tag}] ส่งอีเมลไม่สำเร็จ -> to="${recipient}"`, {
      provider: mailer.targetSummary,
      message: smtpErr?.message || String(err),
      code: smtpErr?.code,
      responseCode: smtpErr?.responseCode,
      command: smtpErr?.command,
      response: smtpErr?.response,
    });
    throw err;
  }
}

export function buildPasswordLinkEmailHtml(params: {
  userName: string;
  actionUrl: string;
  mode: "setup" | "reset";
  expiresMinutes: number;
  triggeredByAdmin?: boolean;
}): string {
  const {
    userName,
    actionUrl,
    mode,
    expiresMinutes,
    triggeredByAdmin = false,
  } = params;
  const isSetup = mode === "setup";
  const heading = isSetup
    ? "ยินดีต้อนรับสู่ระบบการเรียนรู้ AGE Group"
    : "ลิงก์สำหรับกำหนดรหัสผ่านใหม่";
  const bodyCopy = isSetup
    ? triggeredByAdmin
      ? "ผู้ดูแลระบบได้ส่งลิงก์สำหรับตั้งรหัสผ่านเข้าใช้งานครั้งแรกให้คุณ กรุณากดปุ่มด้านล่างเพื่อกำหนดรหัสผ่านของคุณ:"
      : "บัญชีองค์กรของคุณพร้อมใช้งานแล้ว กรุณากดปุ่มด้านล่างเพื่อตั้งรหัสผ่านสำหรับเข้าสู่ระบบครั้งแรก:"
    : triggeredByAdmin
      ? "ผู้ดูแลระบบได้ส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ให้บัญชีของคุณ กรุณากดปุ่มด้านล่างเพื่อกำหนดรหัสผ่านใหม่:"
      : "เราได้รับคำขอรีเซ็ตรหัสผ่านสำหรับบัญชีผู้ใช้งานของคุณ คุณสามารถคลิกปุ่มด้านล่างเพื่อกำหนดรหัสผ่านใหม่:";
  const buttonLabel = isSetup
    ? "ตั้งรหัสผ่านเข้าใช้งานครั้งแรก"
    : "ตั้งรหัสผ่านใหม่";

  return `
    <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 28px; border: 1px solid #d1fae5; border-radius: 18px; background: #ffffff; color: #0f172a;">
      <div style="border-bottom: 2px solid #ecfdf5; padding-bottom: 16px; margin-bottom: 22px;">
        <span style="display: inline-block; background: #ecfdf5; color: #047857; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase;">
          AGE GROUP · LEARNING PLATFORM
        </span>
        <h2 style="color: #064e3b; margin: 12px 0 0; font-size: 21px; line-height: 1.35;">
          ${heading}
        </h2>
      </div>

      <p style="font-size: 15px; color: #1e293b; line-height: 1.65; margin: 0 0 14px;">
        สวัสดีคุณ <strong>${userName}</strong>,
      </p>
      <p style="font-size: 14px; color: #475569; line-height: 1.65; margin: 0 0 24px;">
        ${bodyCopy}
      </p>

      <div style="text-align: center; margin: 28px 0;">
        <a
          href="${actionUrl}"
          style="background-color: #047857; color: #ffffff; text-decoration: none; padding: 14px 30px; border-radius: 12px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 6px 14px -3px rgba(4, 120, 87, 0.35);"
        >
          ${buttonLabel}
        </a>
      </div>

      <p style="font-size: 12px; color: #64748b; margin: 22px 0 8px;">
        หากปุ่มด้านบนไม่สามารถกดได้ กรุณาคัดลอกลิงก์ด้านล่างไปเปิดในเบราว์เซอร์:
      </p>
      <p style="font-size: 12px; word-break: break-all; color: #047857; background: #f0fdf4; padding: 12px; border-radius: 10px; border: 1px solid #bbf7d0; margin: 0;">
        ${actionUrl}
      </p>

      <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 24px 0 16px;" />
      <p style="font-size: 12px; color: #94a3b8; margin: 0; line-height: 1.6;">
        * ลิงก์นี้มีอายุการใช้งาน <strong>${expiresMinutes} นาที</strong> เพื่อความปลอดภัยของบัญชีผู้ใช้งาน หากคุณไม่ได้เป็นผู้ส่งคำขอนี้ สามารถละเว้นอีเมลฉบับนี้ได้
      </p>
    </div>
  `;
}

export function buildOtpEmailHtml(params: {
  userName: string;
  otp: string;
}): string {
  const { userName, otp } = params;
  return `
    <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #dbe6d5; border-radius: 12px; background: #ffffff; color: #1e3318;">
      <h2 style="margin: 0 0 12px; color: #2d4e24;">AGE Group Learning</h2>
      <p style="margin: 0 0 16px; font-size: 15px;">สวัสดีคุณ <strong>${userName}</strong>,</p>
      <p style="margin: 0 0 16px; font-size: 14px; color: #44593e;">รหัสยืนยันตัวตน (OTP) สำหรับเข้าสู่ระบบ AGE Group Learning ของคุณคือ:</p>
      <div style="text-align: center; margin: 24px 0; padding: 18px; background: #f4f8f2; border-radius: 10px; border: 1px dashed #9ab892;">
        <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1e4c19;">${otp}</span>
      </div>
      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7d65;">* รหัสนี้มีอายุการใช้งาน <strong>5 นาที</strong> กรุณาอย่าเปิดเผยรหัสนี้แก่ผู้อื่น</p>
    </div>
  `;
}
