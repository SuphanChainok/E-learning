import { ClientSecretCredential } from "@azure/identity";
import { Client } from "@microsoft/microsoft-graph-client";
import { TokenCredentialAuthenticationProvider } from "@microsoft/microsoft-graph-client/authProviders/azureTokenCredentials";
import nodemailer from "nodemailer";
import { saveMicrosoftUserAvatar } from "./avatar.ts";

export interface GraphUser {
  id: string;
  displayName?: string | null;
  mail?: string | null;
  userPrincipalName?: string | null;
  jobTitle?: string | null;
  department?: string | null;
}

let cachedGraphClient: Client | null = null;
let cachedCredential: ClientSecretCredential | null = null;
let cachedCredentialKey = "";

function getAzureClientSecretCredential(): ClientSecretCredential {
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      "Missing Azure Entra ID environment variables (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET)",
    );
  }

  const key = `${tenantId}:${clientId}:${clientSecret}`;
  if (cachedCredential && cachedCredentialKey === key) {
    return cachedCredential;
  }

  cachedCredential = new ClientSecretCredential(
    tenantId,
    clientId,
    clientSecret,
  );
  cachedCredentialKey = key;
  return cachedCredential;
}

export async function getGraphAppAccessToken(): Promise<string> {
  const credential = getAzureClientSecretCredential();
  const tokenResponse = await credential.getToken(
    "https://graph.microsoft.com/.default",
  );
  if (!tokenResponse?.token) {
    throw new Error("ไม่สามารถขอ App-only Access Token จาก Microsoft Entra ID ได้");
  }
  return tokenResponse.token;
}

export function getGraphClient(): Client {
  if (cachedGraphClient) return cachedGraphClient;

  const credential = getAzureClientSecretCredential();

  const authProvider = new TokenCredentialAuthenticationProvider(credential, {
    scopes: ["https://graph.microsoft.com/.default"],
  });

  cachedGraphClient = Client.initWithMiddleware({
    authProvider,
  });

  return cachedGraphClient;
}

export const graphClient = new Proxy({} as Client, {
  get(_target, prop) {
    const client = getGraphClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export function buildUserBulkWriteOps(users: GraphUser[], now = new Date()) {
  const seenEmails = new Set<string>();
  const seenAzureIds = new Set<string>();
  const ops = [];

  for (const user of users) {
    const azureId = user?.id?.trim();
    const email = (user?.mail || user?.userPrincipalName || "")
      .trim()
      .toLowerCase();

    if (!azureId || !email) {
      continue;
    }

    if (seenEmails.has(email) || seenAzureIds.has(azureId)) {
      continue;
    }

    seenEmails.add(email);
    seenAzureIds.add(azureId);

    const displayName = (
      user.displayName ||
      user.userPrincipalName ||
      email
    ).trim();

    ops.push({
      updateOne: {
        filter: {
          $or: [{ email }, { azureId }],
        },
        update: {
          $set: {
            azureId,
            displayName: user.displayName ?? "",
            name: displayName,
            email,
            userPrincipalName: (user.userPrincipalName ?? "").trim().toLowerCase(),
            jobTitle: user.jobTitle ?? null,
            department: user.department ?? null,
            updatedAt: now,
          },
          $setOnInsert: {
            id: azureId,
            role: "employee" as const,
            createdAt: now,
          },
        },
        upsert: true,
      },
    });
  }

  return ops;
}

export function getMicrosoftAuthorizeUrl(
  redirectUri: string,
  state: string,
): string {
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;

  if (!tenantId || !clientId) {
    throw new Error(
      "Missing Azure Entra ID environment variables (AZURE_TENANT_ID, AZURE_CLIENT_ID)",
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: "openid profile email User.Read",
    state,
    prompt: "select_account",
  });

  return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/authorize?${params.toString()}`;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export interface MicrosoftAuthExchangeResult {
  profile: GraphUser;
  accessToken: string;
}

export async function exchangeMicrosoftCodeForAuth(
  code: string,
  redirectUri: string,
): Promise<MicrosoftAuthExchangeResult> {
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      "Missing Azure Entra ID environment variables (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET)",
    );
  }

  const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    scope: "openid profile email User.Read",
  });

  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description ||
      tokenData.error ||
      "ไม่สามารถแลกเปลี่ยนโทเค็นจาก Microsoft 365 ได้",
    );
  }

  const accessToken = tokenData.access_token;

  const meRes = await fetch(
    "https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName,jobTitle,department",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (meRes.ok) {
    const profile = (await meRes.json()) as GraphUser;
    if (profile?.id) {
      return { profile, accessToken };
    }
  }

  // Fallback to id_token claims if /me endpoint is unavailable
  const claims = tokenData.id_token
    ? decodeJwtPayload(tokenData.id_token)
    : null;
  const id = String(claims?.oid || claims?.sub || "");
  const email = String(
    claims?.email || claims?.preferred_username || claims?.upn || "",
  );
  const displayName = String(claims?.name || email || "");

  if (!id || !email) {
    throw new Error("ไม่สามารถดึงข้อมูลโปรไฟล์ผู้ใช้จาก Microsoft 365 ได้");
  }

  return {
    accessToken,
    profile: {
      id,
      displayName,
      mail: email,
      userPrincipalName: email,
      jobTitle: null,
      department: null,
    },
  };
}

export async function exchangeMicrosoftCodeForProfile(
  code: string,
  redirectUri: string,
): Promise<GraphUser> {
  const { profile } = await exchangeMicrosoftCodeForAuth(code, redirectUri);
  return profile;
}

/**
 * ดึงรูปโปรไฟล์ของผู้ใช้จาก Microsoft Graph API (/v1.0/me/photo/$value)
 * หากไม่ได้ตั้งรูปไว้ (404) หรือเกิดข้อผิดพลาดจะคืนค่า null อย่างเงียบๆ เพื่อไม่ให้การล็อกอินสะดุด
 */
export async function fetchMicrosoftProfilePhoto(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!accessToken || !accessToken.trim()) return null;

  try {
    const res = await fetchImpl(
      "https://graph.microsoft.com/v1.0/me/photo/$value",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal:
          typeof AbortSignal !== "undefined" &&
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(8000)
            : undefined,
      },
    );

    if (res.status === 404 || !res.ok) {
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!buffer.length) return null;

    const contentType = res.headers.get("content-type") || "image/jpeg";
    return { buffer, contentType };
  } catch {
    return null;
  }
}

export type MicrosoftUserPhotoResult =
  | {
      ok: true;
      status: 200;
      buffer: Buffer;
      contentType: string;
    }
  | {
      ok: false;
      status: number;
      code: "NOT_FOUND" | "FORBIDDEN" | "UNAUTHORIZED" | "ERROR";
      message: string;
    };

/**
 * ดึงรูปโปรไฟล์ของผู้ใช้งานรายบุคคลจาก Microsoft Graph API ด้วย App-only Access Token
 * GET https://graph.microsoft.com/v1.0/users/{azureUserIdOrEmail}/photo/$value
 */
export async function fetchMicrosoftUserPhotoById(
  azureUserIdOrEmail: string,
  appAccessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MicrosoftUserPhotoResult> {
  const target = String(azureUserIdOrEmail || "").trim();
  if (!target) {
    return {
      ok: false,
      status: 400,
      code: "ERROR",
      message: "ไม่พบรหัสผู้ใช้หรืออีเมลสำหรับดึงรูปจาก Microsoft",
    };
  }
  if (!appAccessToken || !appAccessToken.trim()) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "ไม่พบ Access Token สำหรับเรียก Microsoft Graph API",
    };
  }

  try {
    const res = await fetchImpl(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(target)}/photo/$value`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${appAccessToken}`,
        },
        signal:
          typeof AbortSignal !== "undefined" &&
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(8000)
            : undefined,
      },
    );

    if (res.status === 404) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "ไม่พบรูปในบัญชี Microsoft (404)",
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        message:
          "ขาดสิทธิ์ User.Read.All ใน Microsoft Entra ID (กรุณาเพิ่ม Application Permission: User.Read.All และกด Grant admin consent)",
      };
    }

    if (res.status === 401) {
      return {
        ok: false,
        status: 401,
        code: "UNAUTHORIZED",
        message:
          "โทเค็น Microsoft Graph ไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบ AZURE_CLIENT_SECRET (401)",
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: "ERROR",
        message: `ไม่สามารถดึงรูปจาก Microsoft Graph API ได้ (HTTP ${res.status})`,
      };
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!buffer.length) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        message: "ไม่พบข้อมูลรูปภาพในบัญชี Microsoft",
      };
    }

    const contentType = res.headers.get("content-type") || "image/jpeg";
    return {
      ok: true,
      status: 200,
      buffer,
      contentType,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: "ERROR",
      message:
        err instanceof Error
          ? `เชื่อมต่อ Microsoft Graph API ไม่สำเร็จ: ${err.message}`
          : "เชื่อมต่อ Microsoft Graph API ไม่สำเร็จ",
    };
  }
}

export interface AzureAvatarSyncUserInput {
  id: string;
  azureId?: string;
  email?: string;
  userPrincipalName?: string;
  avatarSource?: string;
}

export interface AzureAvatarSyncSummary {
  photosSynced: number;
  photosSkippedCustom: number;
  photosMissing: number;
  photosFailed: number;
  permissionError: string | null;
  updatedAvatars: Array<{ userId: string; avatarUrl: string }>;
}

/**
 * ซิงค์รูปโปรไฟล์พนักงานจาก Microsoft Graph API แบบ Batch (ควบคุม Concurrency)
 * - ข้ามผู้ใช้ที่อัปโหลดรูปเอง (avatarSource === "custom")
 * - หากได้ 200 OK บันทึกเป็น {userId}-ms.jpg และคืนรายการ avatarUrl (/api/avatars/...)
 * - หากได้ 404 หรือ Error จะข้ามอย่างปลอดภัยและ log สั้นๆ ใน Console
 */
export async function syncAzureUserAvatars(
  users: AzureAvatarSyncUserInput[],
  appAccessToken: string,
  options?: {
    concurrency?: number;
    fetchImpl?: typeof fetch;
    savePhoto?: typeof saveMicrosoftUserAvatar;
    logger?: Pick<Console, "log" | "warn">;
  },
): Promise<AzureAvatarSyncSummary> {
  const concurrency = Math.max(1, Math.min(16, options?.concurrency ?? 8));
  const fetchImpl = options?.fetchImpl ?? fetch;
  const savePhoto = options?.savePhoto ?? saveMicrosoftUserAvatar;
  const logger = options?.logger ?? console;

  let photosSynced = 0;
  let photosSkippedCustom = 0;
  let photosMissing = 0;
  let photosFailed = 0;
  let permissionError: string | null = null;
  const updatedAvatars: Array<{ userId: string; avatarUrl: string }> = [];

  const queue: AzureAvatarSyncUserInput[] = [];
  for (const u of users) {
    if (!u.id) continue;
    if (u.avatarSource === "custom") {
      photosSkippedCustom++;
      continue;
    }
    const graphId = (u.azureId || u.email || u.userPrincipalName || "").trim();
    if (!graphId) continue;
    queue.push(u);
  }

  let cursor = 0;
  let abortForPermission = false;

  const worker = async () => {
    while (!abortForPermission) {
      const idx = cursor++;
      if (idx >= queue.length) break;
      const u = queue[idx];
      const graphId = (u.azureId || u.email || u.userPrincipalName || "").trim();
      const label = u.email || u.userPrincipalName || u.azureId || u.id;

      const photoRes = await fetchMicrosoftUserPhotoById(
        graphId,
        appAccessToken,
        fetchImpl,
      );

      if (photoRes.ok) {
        try {
          const saved = await savePhoto(u.id, photoRes.buffer);
          updatedAvatars.push({ userId: u.id, avatarUrl: saved.avatarUrl });
          photosSynced++;
        } catch (saveErr) {
          photosFailed++;
          logger.warn(
            `[Azure Sync] Failed to save photo for ${label}: ${
              saveErr instanceof Error ? saveErr.message : String(saveErr)
            }`,
          );
        }
        continue;
      }

      if (photoRes.code === "FORBIDDEN") {
        permissionError = photoRes.message;
        abortForPermission = true;
        photosFailed++;
        logger.warn(
          `[Azure Sync] Photo sync aborted for ${label} (403): ${photoRes.message}`,
        );
        break;
      }

      if (photoRes.code === "NOT_FOUND") {
        photosMissing++;
        logger.log(`[Azure Sync] No photo for ${label} (404)`);
      } else {
        photosFailed++;
        logger.warn(
          `[Azure Sync] Photo fetch failed for ${label} (${photoRes.status}): ${photoRes.message}`,
        );
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, () =>
      worker(),
    ),
  );

  return {
    photosSynced,
    photosSkippedCustom,
    photosMissing,
    photosFailed,
    permissionError,
    updatedAvatars,
  };
}

export async function sendOtpEmail(
  toEmail: string,
  otp: string,
  userName?: string,
): Promise<{ sent: boolean; error?: string }> {
  console.info(
    `[AAG+ Email OTP] รหัส OTP สำหรับ ${toEmail} (${userName || "ผู้ใช้งาน"}): ${otp} (หมดอายุใน 5 นาที)`,
  );

  const htmlContent = `
    <div style="font-family: 'Segoe UI', Tahoma, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #dbe6d5; border-radius: 12px; background: #ffffff; color: #1e3318;">
      <h2 style="margin: 0 0 12px; color: #2d4e24;">AAG+ Learning</h2>
      <p style="margin: 0 0 16px; font-size: 15px;">สวัสดีคุณ <strong>${userName || toEmail}</strong>,</p>
      <p style="margin: 0 0 16px; font-size: 14px; color: #44593e;">รหัสยืนยันตัวตน (OTP) สำหรับเข้าสู่ระบบ AAG+ Learning ของคุณคือ:</p>
      <div style="text-align: center; margin: 24px 0; padding: 18px; background: #f4f8f2; border-radius: 10px; border: 1px dashed #9ab892;">
        <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1e4c19;">${otp}</span>
      </div>
      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7d65;">* รหัสนี้มีอายุการใช้งาน <strong>5 นาที</strong> กรุณาอย่าเปิดเผยรหัสนี้แก่ผู้อื่น</p>
    </div>
  `;

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();

  // 1. ส่งอีเมลจริงผ่าน Nodemailer (SMTP) เมื่อตั้งค่า SMTP_HOST, SMTP_USER, SMTP_PASS ใน .env.local
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: `"AAG+ Learning" <${process.env.SMTP_FROM || smtpUser}>`,
        to: toEmail,
        subject: `[AAG+ Learning] รหัส OTP สำหรับเข้าสู่ระบบ: ${otp}`,
        text: `รหัส OTP สำหรับเข้าสู่ระบบ AAG+ Learning ของคุณคือ ${otp} (รหัสมีอายุการใช้งาน 5 นาที)`,
        html: htmlContent,
      });

      return { sent: true };
    } catch (smtpError) {
      const errMsg =
        smtpError instanceof Error
          ? smtpError.message
          : "ส่งอีเมลผ่าน SMTP ไม่สำเร็จ";
      console.error(`[AAG+ Email OTP] Nodemailer SMTP Error: ${errMsg}`);
      return { sent: false, error: errMsg };
    }
  }

  // 2. Fallback: ส่งผ่าน Microsoft Graph Client หากยังไม่ได้ตั้งค่า SMTP
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    return {
      sent: false,
      error: "ยังไม่ได้ตั้งค่า SMTP_HOST, SMTP_USER, SMTP_PASS ใน .env.local",
    };
  }

  const senderEmail =
    process.env.AZURE_SENDER_EMAIL || process.env.SMTP_FROM || toEmail;

  try {
    const client = getGraphClient();
    await client.api(`/users/${encodeURIComponent(senderEmail)}/sendMail`).post({
      message: {
        subject: `[AAG+ Learning] รหัส OTP สำหรับเข้าสู่ระบบ: ${otp}`,
        body: {
          contentType: "HTML",
          content: htmlContent,
        },
        toRecipients: [
          {
            emailAddress: {
              address: toEmail,
            },
          },
        ],
      },
      saveToSentItems: false,
    });
    return { sent: true };
  } catch (error) {
    const errMsg =
      error instanceof Error ? error.message : "ส่งอีเมลผ่าน Microsoft Graph ไม่สำเร็จ";
    console.warn(
      `[AAG+ Email OTP] ไม่สามารถส่งอีเมลผ่าน Microsoft Graph (${senderEmail} -> ${toEmail}): ${errMsg}`,
    );
    return { sent: false, error: errMsg };
  }
}

