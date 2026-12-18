import { NextResponse, type NextRequest } from "next/server";
import {
  getGraphClient,
  getGraphAppAccessToken,
  buildUserBulkWriteOps,
  type GraphUser,
} from "../../../lib/microsoftGraph.ts";
import { ensureMicrosoftAvatarWithResult } from "../../../lib/microsoft-avatar-sync.ts";
import { database, userBy } from "../../../lib/store.ts";
import { isAdminRole, type User } from "../../../lib/types.ts";
import { readSession } from "../../../lib/security.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function syncUsersFromGraph() {
  const client = getGraphClient();

  const users: GraphUser[] = [];
  let response = await client
    .api("/users")
    .select("id,displayName,mail,userPrincipalName,jobTitle,department")
    .get();

  if (Array.isArray(response?.value)) {
    users.push(...response.value);
  }

  while (response?.["@odata.nextLink"]) {
    response = await client.api(response["@odata.nextLink"]).get();
    if (Array.isArray(response?.value)) {
      users.push(...response.value);
    }
  }

  const now = new Date();
  const bulkOps = buildUserBulkWriteOps(users, now);

  if (bulkOps.length === 0) {
    return {
      ok: true,
      message: "ไม่พบข้อมูลผู้ใช้จาก Microsoft Graph API",
      totalFetched: 0,
      inserted: 0,
      updated: 0,
      matched: 0,
      upsertedCount: 0,
      modifiedCount: 0,
      matchedCount: 0,
    };
  }

  const db = await database();
  const usersCollection = db.collection<User>("users");

  await usersCollection.createIndex({ azureId: 1 }, { unique: true, sparse: true });

  const result = await usersCollection.bulkWrite(bulkOps, { ordered: false });

  // อัปเดตผู้ใช้เดิมที่เป็น role: "student" หรือ "learner" ให้เป็น "employee"
  await usersCollection.updateMany(
    { role: { $in: ["student", "learner"] } },
    { $set: { role: "employee" } },
  );

  // ดึงรูปโปรไฟล์อัตโนมัติผ่าน ensureMicrosoftAvatar สำหรับพนักงานทุกคนที่ซิงค์เข้ามา
  let photosSynced = 0;
  let photosSkippedCustom = 0;
  let photosSkippedRecent = 0;
  let photosMissing = 0;
  let photosFailed = 0;
  let photoPermissionError: string | null = null;

  try {
    const syncedAzureIds = users
      .map((u) => u?.id?.trim())
      .filter((id): id is string => Boolean(id));

    if (syncedAzureIds.length > 0) {
      const dbUsers = await usersCollection
        .find(
          { azureId: { $in: syncedAzureIds } },
          {
            projection: {
              _id: 0,
              id: 1,
              azureId: 1,
              email: 1,
              userPrincipalName: 1,
              avatarUrl: 1,
              avatarSource: 1,
              avatarSyncedAt: 1,
            },
          },
        )
        .toArray();

      const appAccessToken = await getGraphAppAccessToken();
      const concurrency = 8;
      let cursor = 0;
      let stopForForbidden = false;

      const worker = async () => {
        while (!stopForForbidden) {
          const idx = cursor++;
          if (idx >= dbUsers.length) break;
          const dbUser = dbUsers[idx];
          const normalizedTarget = {
            id: dbUser.id || dbUser.azureId || "",
            azureId: dbUser.azureId,
            email: dbUser.email,
            userPrincipalName: dbUser.userPrincipalName,
            avatarUrl: dbUser.avatarUrl,
            avatarSource: dbUser.avatarSource,
            avatarSyncedAt: dbUser.avatarSyncedAt,
          };

          const avatarResult = await ensureMicrosoftAvatarWithResult(
            normalizedTarget,
            { appAccessToken },
          );

          switch (avatarResult.outcome) {
            case "synced":
              photosSynced++;
              break;
            case "skipped_custom":
              photosSkippedCustom++;
              break;
            case "skipped_recent":
              photosSkippedRecent++;
              break;
            case "missing":
              photosMissing++;
              break;
            case "forbidden":
              photosFailed++;
              photoPermissionError =
                avatarResult.message ||
                "ขาดสิทธิ์ User.Read.All ใน Microsoft Entra ID (403)";
              stopForForbidden = true;
              break;
            case "error":
              photosFailed++;
              break;
            default:
              break;
          }
        }
      };

      await Promise.all(
        Array.from(
          { length: Math.min(concurrency, Math.max(1, dbUsers.length)) },
          () => worker(),
        ),
      );

      console.log(
        `[Azure Sync] Photo summary -> synced=${photosSynced}, skippedCustom=${photosSkippedCustom}, skippedRecent=${photosSkippedRecent}, missing=${photosMissing}, failed=${photosFailed}`,
      );
    }
  } catch (photoErr) {
    console.warn(
      "[Azure Sync] ข้ามการซิงค์รูปโปรไฟล์จาก Microsoft:",
      photoErr instanceof Error ? photoErr.message : photoErr,
    );
  }

  return {
    ok: true,
    message: "ซิงค์ข้อมูลผู้ใช้จาก Azure Entra ID สำเร็จ",
    totalFetched: bulkOps.length,
    inserted: result.upsertedCount,
    updated: result.modifiedCount,
    matched: result.matchedCount,
    upsertedCount: result.upsertedCount,
    modifiedCount: result.modifiedCount,
    matchedCount: result.matchedCount,
    photosSynced,
    photosSkippedCustom,
    photosSkippedRecent,
    photosMissing,
    photosFailed,
    ...(photoPermissionError ? { photoPermissionError } : {}),
  };
}

async function handleSyncRequest(req: NextRequest) {
  try {
    const uid = readSession(req.cookies.get("aag_session")?.value || "");
    if (uid) {
      const currentUser = await userBy("id", uid);
      if (!currentUser || !isAdminRole(currentUser.role)) {
        return NextResponse.json(
          { ok: false, error: "เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถซิงค์ข้อมูลผู้ใช้ได้" },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    const summary = await syncUsersFromGraph();
    return NextResponse.json(summary, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(
      "Microsoft Graph Sync Error:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "เกิดข้อผิดพลาดในการซิงค์ข้อมูลผู้ใช้จาก Microsoft Graph API",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export { handleSyncRequest as GET, handleSyncRequest as POST };
