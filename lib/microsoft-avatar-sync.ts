import type { AvatarSource, User } from "./types.ts";
import { saveMicrosoftUserAvatar } from "./avatar.ts";
import {
  fetchMicrosoftUserPhotoById,
  getGraphAppAccessToken,
} from "./microsoftGraph.ts";
import { demo, updateUserAvatarSyncState } from "./store.ts";

export const AVATAR_SYNC_TTL_MS = 24 * 60 * 60 * 1000; // 24 ชั่วโมง

const DEFAULT_ORG_EMAIL_DOMAINS = [
  "age.co.th",
  "abm.co.th",
  "aag.ac.th",
];

type AvatarSyncEligibleUser = Pick<
  User,
  "id" | "azureId" | "email" | "userPrincipalName" | "avatarUrl" | "avatarSource" | "avatarSyncedAt"
>;

export interface EnsureMicrosoftAvatarOptions {
  appAccessToken?: string;
  fetchImpl?: typeof fetch;
  savePhoto?: typeof saveMicrosoftUserAvatar;
  updateSyncState?: typeof updateUserAvatarSyncState;
  logger?: Pick<Console, "log" | "warn">;
  now?: Date;
  force?: boolean;
}

export interface EnsureMicrosoftAvatarResult<T extends AvatarSyncEligibleUser> {
  user: T;
  outcome:
    | "skipped_custom"
    | "skipped_not_eligible"
    | "skipped_recent"
    | "skipped_unconfigured"
    | "synced"
    | "missing"
    | "forbidden"
    | "error";
  httpStatus?: number;
  message?: string;
}

function getCorporateEmailDomains(): string[] {
  const extra = (process.env.AZURE_ORG_DOMAINS || "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ORG_EMAIL_DOMAINS, ...extra]));
}

export function isCorporateMicrosoftEmail(email?: string | null): boolean {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean || !clean.includes("@")) return false;
  const domain = clean.split("@")[1] || "";
  if (!domain || domain.endsWith(".demo")) return false;
  if (domain.endsWith(".onmicrosoft.com")) return true;
  return getCorporateEmailDomains().includes(domain);
}

/**
 * ตรวจสอบว่าบัญชีผู้ใช้นี้เป็นบัญชี Azure Sync (มี azureId หรืออีเมลองค์กร) หรือไม่
 */
export function isAzureSyncOrOrgUser(
  user: Pick<User, "azureId" | "email" | "userPrincipalName">,
): boolean {
  if (typeof user.azureId === "string" && user.azureId.trim().length > 0) {
    return true;
  }
  return (
    isCorporateMicrosoftEmail(user.userPrincipalName) ||
    isCorporateMicrosoftEmail(user.email)
  );
}

export function hasAzureAppCredentials(): boolean {
  return Boolean(
    process.env.AZURE_TENANT_ID?.trim() &&
      process.env.AZURE_CLIENT_ID?.trim() &&
      process.env.AZURE_CLIENT_SECRET?.trim(),
  );
}

function parseSyncedAtMs(value?: Date | string | null): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * ตัดสินใจว่าควรเรียก Microsoft Graph API เพื่อดึงรูปโปรไฟล์ของผู้ใช้คนนี้หรือไม่
 * - ข้ามทันทีหากผู้ใช้อัปโหลดรูปเอง (avatarSource === "custom")
 * - ทำงานเฉพาะบัญชี Azure Sync (มี azureId หรืออีเมลองค์กร)
 * - หากเคยเช็กไปแล้วภายใน 24 ชั่วโมงล่าสุด (avatarSyncedAt) จะข้ามเพื่อไม่ให้ยิง API ซ้ำ
 * - หากยังไม่เคยเช็ก หรือ avatarSyncedAt เก่ากว่า 24 ชั่วโมง จะดึงรูปใหม่
 */
export function shouldAutoSyncMicrosoftAvatar(
  user: AvatarSyncEligibleUser | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!user || !user.id) return false;
  if (user.avatarSource === "custom") return false;
  if (!isAzureSyncOrOrgUser(user)) return false;

  const syncedMs = parseSyncedAtMs(user.avatarSyncedAt);
  if (syncedMs !== null && nowMs - syncedMs < AVATAR_SYNC_TTL_MS) {
    return false;
  }
  return true;
}

function resolveGraphIdentifier(user: AvatarSyncEligibleUser): string {
  return (
    user.azureId?.trim() ||
    user.userPrincipalName?.trim() ||
    user.email?.trim() ||
    ""
  );
}

// ป้องกันการยิง Microsoft Graph ซ้ำซ้อนเมื่อมีหลาย API เรียกพร้อมกันสำหรับผู้ใช้คนเดียวกัน
const inFlightSyncs = new Map<
  string,
  Promise<EnsureMicrosoftAvatarResult<AvatarSyncEligibleUser>>
>();

async function runEnsureMicrosoftAvatar<T extends AvatarSyncEligibleUser>(
  user: T,
  options?: EnsureMicrosoftAvatarOptions,
): Promise<EnsureMicrosoftAvatarResult<T>> {
  const now = options?.now ?? new Date();
  const logger = options?.logger ?? console;
  const savePhoto = options?.savePhoto ?? saveMicrosoftUserAvatar;
  const persistState = options?.updateSyncState ?? updateUserAvatarSyncState;

  if (!user || !user.id) {
    return { user, outcome: "skipped_not_eligible" };
  }

  if (user.avatarSource === "custom") {
    return { user, outcome: "skipped_custom" };
  }

  if (!isAzureSyncOrOrgUser(user)) {
    return { user, outcome: "skipped_not_eligible" };
  }

  if (!options?.force && !shouldAutoSyncMicrosoftAvatar(user, now.getTime())) {
    return { user, outcome: "skipped_recent" };
  }

  // ในโหมด Demo ที่ไม่ได้ inject token/fetch หรือยังไม่ได้ตั้งค่า Azure App Credentials ให้ข้ามอย่างเงียบๆ
  const hasExplicitTestDeps = Boolean(
    options?.appAccessToken || options?.fetchImpl,
  );
  if ((demo && !hasExplicitTestDeps) || (!options?.appAccessToken && !hasAzureAppCredentials())) {
    return { user, outcome: "skipped_unconfigured" };
  }

  const graphTarget = resolveGraphIdentifier(user);
  if (!graphTarget) {
    return { user, outcome: "skipped_not_eligible" };
  }

  const label = user.email || user.userPrincipalName || user.azureId || user.id;

  let accessToken = options?.appAccessToken || "";
  if (!accessToken) {
    try {
      accessToken = await getGraphAppAccessToken();
    } catch (tokenErr) {
      const msg =
        tokenErr instanceof Error ? tokenErr.message : String(tokenErr);
      logger.warn(
        `[AutoAvatarSync] Token error for ${label}: ${msg}`,
      );
      await persistState(user.id, { avatarSyncedAt: now }).catch(() => {});
      return {
        user: { ...user, avatarSyncedAt: now },
        outcome: "error",
        httpStatus: 500,
        message: msg,
      };
    }
  }

  const photoRes = await fetchMicrosoftUserPhotoById(
    graphTarget,
    accessToken,
    options?.fetchImpl,
  );

  if (photoRes.ok) {
    try {
      const saved = await savePhoto(user.id, photoRes.buffer, now.getTime());
      await persistState(user.id, {
        avatarUrl: saved.avatarUrl,
        avatarSource: "microsoft" as AvatarSource,
        avatarSyncedAt: now,
      });
      logger.log(
        `[AutoAvatarSync] Synced Microsoft photo for ${label} -> ${saved.avatarUrl}`,
      );
      return {
        user: {
          ...user,
          avatarUrl: saved.avatarUrl,
          avatarSource: "microsoft",
          avatarSyncedAt: now,
        },
        outcome: "synced",
        httpStatus: 200,
      };
    } catch (saveErr) {
      const msg = saveErr instanceof Error ? saveErr.message : String(saveErr);
      logger.warn(`[AutoAvatarSync] Save error for ${label}: ${msg}`);
      await persistState(user.id, { avatarSyncedAt: now }).catch(() => {});
      return {
        user: { ...user, avatarSyncedAt: now },
        outcome: "error",
        httpStatus: 500,
        message: msg,
      };
    }
  }

  // กรณีไม่มีรูป (404) หรือ Error (เช่น 403) ให้บันทึก avatarSyncedAt ไว้เพื่อป้องกันการยิง API ซ้ำทุกครั้งที่เปิดหน้า
  await persistState(user.id, { avatarSyncedAt: now }).catch(() => {});

  if (photoRes.code === "NOT_FOUND") {
    logger.log(`[AutoAvatarSync] No photo for ${label} (404)`);
    return {
      user: { ...user, avatarSyncedAt: now },
      outcome: "missing",
      httpStatus: 404,
      message: photoRes.message,
    };
  }

  if (photoRes.code === "FORBIDDEN") {
    logger.warn(
      `[AutoAvatarSync] Forbidden for ${label} (403): ${photoRes.message}`,
    );
    return {
      user: { ...user, avatarSyncedAt: now },
      outcome: "forbidden",
      httpStatus: 403,
      message: photoRes.message,
    };
  }

  logger.warn(
    `[AutoAvatarSync] Error for ${label} (${photoRes.status}): ${photoRes.message}`,
  );
  return {
    user: { ...user, avatarSyncedAt: now },
    outcome: "error",
    httpStatus: photoRes.status,
    message: photoRes.message,
  };
}

/**
 * ดึงรูปโปรไฟล์จาก Microsoft Entra ID อัตโนมัติพร้อมคืนรายละเอียดผลลัพธ์ (ใช้ได้ทั้งรายบุคคลและ Azure Sync)
 */
export async function ensureMicrosoftAvatarWithResult<
  T extends AvatarSyncEligibleUser,
>(
  user: T,
  options?: EnsureMicrosoftAvatarOptions,
): Promise<EnsureMicrosoftAvatarResult<T>> {
  if (!user || !user.id) {
    return { user, outcome: "skipped_not_eligible" };
  }

  // ใช้ Deduplication เมื่อเป็นคำขอปกติ (ไม่ได้ inject custom mock)
  const useDedupe = !options?.fetchImpl && !options?.savePhoto && !options?.updateSyncState;
  if (useDedupe) {
    const existing = inFlightSyncs.get(user.id);
    if (existing) {
      const result = await existing;
      return {
        ...result,
        user: {
          ...user,
          avatarUrl: result.user.avatarUrl,
          avatarSource: result.user.avatarSource,
          avatarSyncedAt: result.user.avatarSyncedAt,
        },
      };
    }
  }

  const task = runEnsureMicrosoftAvatar(user, options).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    (options?.logger ?? console).warn(
      `[AutoAvatarSync] Unexpected error for userId="${user.id}": ${msg}`,
    );
    return {
      user,
      outcome: "error" as const,
      message: msg,
    };
  });

  if (useDedupe) {
    inFlightSyncs.set(
      user.id,
      task as Promise<EnsureMicrosoftAvatarResult<AvatarSyncEligibleUser>>,
    );
    try {
      return await task;
    } finally {
      inFlightSyncs.delete(user.id);
    }
  }

  return await task;
}

/**
 * Helper function กลางสำหรับเรียกใช้ใน API ดึงข้อมูลผู้ใช้ (GET /api/admin/users/[id], /api/auth/me ฯลฯ)
 * คืนค่า user อัปเดตล่าสุดทันทีและไม่โยน Error ออกไปทำให้หน้าเว็บพัง
 */
export async function ensureMicrosoftAvatar<T extends AvatarSyncEligibleUser>(
  user: T,
  options?: EnsureMicrosoftAvatarOptions,
): Promise<T> {
  const result = await ensureMicrosoftAvatarWithResult(user, options);
  return result.user;
}

let backgroundSyncActive = false;

/**
 * สั่งดึงรูปโปรไฟล์จาก Microsoft แบบเบื้องหลัง (Non-blocking) สำหรับตารางรายชื่อผู้ใช้งาน
 * เพื่อไม่ให้หน้าตารางโหลดช้า และจำกัด Concurrency + หยุดทันทีหากพบ 403
 */
export function triggerBackgroundMicrosoftAvatarSync(
  users: AvatarSyncEligibleUser[],
  options?: Omit<EnsureMicrosoftAvatarOptions, "appAccessToken"> & {
    appAccessToken?: string;
    concurrency?: number;
    maxUsersPerRun?: number;
  },
): boolean {
  if (backgroundSyncActive) return false;

  const hasExplicitTestDeps = Boolean(
    options?.appAccessToken || options?.fetchImpl,
  );
  if ((demo && !hasExplicitTestDeps) || (!options?.appAccessToken && !hasAzureAppCredentials())) {
    return false;
  }

  const nowMs = (options?.now ?? new Date()).getTime();
  const maxUsers = options?.maxUsersPerRun ?? 60;
  const pending = users
    .filter((u) => shouldAutoSyncMicrosoftAvatar(u, nowMs))
    .slice(0, maxUsers);

  if (pending.length === 0) return false;

  backgroundSyncActive = true;
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 5));
  const logger = options?.logger ?? console;

  void (async () => {
    try {
      const appAccessToken =
        options?.appAccessToken || (await getGraphAppAccessToken());
      let cursor = 0;
      let stopForForbidden = false;

      const worker = async () => {
        while (!stopForForbidden) {
          const idx = cursor++;
          if (idx >= pending.length) break;
          const u = pending[idx];
          const res = await ensureMicrosoftAvatarWithResult(u, {
            ...options,
            appAccessToken,
          });
          if (res.outcome === "forbidden") {
            stopForForbidden = true;
            break;
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, pending.length) }, () =>
          worker(),
        ),
      );
    } catch (err) {
      logger.warn(
        "[AutoAvatarSync][Background] ข้ามการซิงค์รูปเบื้องหลัง:",
        err instanceof Error ? err.message : err,
      );
    } finally {
      backgroundSyncActive = false;
    }
  })();

  return true;
}
