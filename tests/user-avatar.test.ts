import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";

process.env.DEMO_MODE = "true";
process.env.AZURE_TENANT_ID = "test-tenant-id";
process.env.AZURE_CLIENT_ID = "test-client-id";
process.env.AZURE_CLIENT_SECRET = "test-client-secret";

const {
  MAX_AVATAR_FILE_BYTES,
  getAvatarsDir,
  removeUserAvatarFiles,
  saveMicrosoftUserAvatar,
  validateAvatarImageUpload,
} = await import("../lib/avatar.ts");
const {
  fetchMicrosoftProfilePhoto,
  fetchMicrosoftUserPhotoById,
  getMicrosoftAuthorizeUrl,
  syncAzureUserAvatars,
} = await import("../lib/microsoftGraph.ts");
const {
  AVATAR_SYNC_TTL_MS,
  ensureMicrosoftAvatar,
  ensureMicrosoftAvatarWithResult,
  shouldAutoSyncMicrosoftAvatar,
  triggerBackgroundMicrosoftAvatarSync,
} = await import("../lib/microsoft-avatar-sync.ts");
const { memory, updateUserAvatar } = await import("../lib/store.ts");
const { signSession } = await import("../lib/security.ts");
const {
  POST: uploadAvatar,
  DELETE: deleteAvatar,
} = await import("../app/api/user/avatar/route.ts");
const { GET: serveAvatar } = await import(
  "../app/api/avatars/[filename]/route.ts"
);
const { POST: syncSingleUserAvatar } = await import(
  "../app/api/admin/users/[id]/sync-avatar/route.ts"
);
const { GET: apiGet } = await import("../app/api/[...path]/route.ts");

// Minimal valid image headers (magic bytes) for testing
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_WEBP = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
  Buffer.from("VP8 ", "ascii"),
]);

test("validateAvatarImageUpload validates image formats, magic bytes, and 5MB size limit", () => {
  assert.deepEqual(
    validateAvatarImageUpload({
      fileName: "profile.png",
      mimeType: "image/png",
      buffer: VALID_PNG,
    }),
    { ok: true, ext: "png" },
  );

  assert.deepEqual(
    validateAvatarImageUpload({
      fileName: "photo.jpeg",
      mimeType: "image/jpeg",
      buffer: VALID_JPG,
    }),
    { ok: true, ext: "jpeg" },
  );

  assert.deepEqual(
    validateAvatarImageUpload({
      fileName: "pic.webp",
      mimeType: "image/webp",
      buffer: VALID_WEBP,
    }),
    { ok: true, ext: "webp" },
  );

  const badExt = validateAvatarImageUpload({
    fileName: "avatar.svg",
    mimeType: "image/svg+xml",
    buffer: VALID_PNG,
  });
  assert.equal(badExt.ok, false);

  const spoofed = validateAvatarImageUpload({
    fileName: "fake.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("<script>alert('xss')</script>", "utf8"),
  });
  assert.equal(spoofed.ok, false);

  const tooLarge = validateAvatarImageUpload({
    fileName: "huge.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.concat([VALID_JPG, Buffer.alloc(MAX_AVATAR_FILE_BYTES + 1)]),
  });
  assert.equal(tooLarge.ok, false);
});

test("Microsoft Graph scope includes User.Read and photo fetchers handle 200, 404, 403, and network errors safely", async () => {
  const authUrl = getMicrosoftAuthorizeUrl(
    "https://lms.example.com/api/auth/callback/azure-ad",
    "test-state",
  );
  const parsed = new URL(authUrl);
  const scopes = (parsed.searchParams.get("scope") || "").split(/\s+/);
  assert.ok(scopes.includes("User.Read"));

  // /me/photo/$value
  const okPhoto = await fetchMicrosoftProfilePhoto(
    "fake-access-token",
    (async () =>
      new Response(VALID_JPG, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      })) as typeof fetch,
  );
  assert.ok(okPhoto);
  assert.equal(okPhoto.contentType, "image/jpeg");
  assert.deepEqual(okPhoto.buffer, VALID_JPG);

  const missingPhoto = await fetchMicrosoftProfilePhoto(
    "fake-access-token",
    (async () => new Response(null, { status: 404 })) as typeof fetch,
  );
  assert.equal(missingPhoto, null);

  const failedPhoto = await fetchMicrosoftProfilePhoto(
    "fake-access-token",
    (async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch,
  );
  assert.equal(failedPhoto, null);

  // /users/{id}/photo/$value (App-only token)
  const user200 = await fetchMicrosoftUserPhotoById(
    "bin.si@age.co.th",
    "app-token",
    (async (url) => {
      assert.equal(
        String(url),
        "https://graph.microsoft.com/v1.0/users/bin.si%40age.co.th/photo/$value",
      );
      return new Response(VALID_JPG, {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    }) as typeof fetch,
  );
  assert.equal(user200.ok, true);
  if (user200.ok) {
    assert.deepEqual(user200.buffer, VALID_JPG);
  }

  const user404 = await fetchMicrosoftUserPhotoById(
    "bin.si@age.co.th",
    "app-token",
    (async () => new Response(null, { status: 404 })) as typeof fetch,
  );
  assert.equal(user404.ok, false);
  if (!user404.ok) {
    assert.equal(user404.code, "NOT_FOUND");
    assert.equal(user404.status, 404);
  }

  const user403 = await fetchMicrosoftUserPhotoById(
    "bin.si@age.co.th",
    "app-token",
    (async () => new Response(null, { status: 403 })) as typeof fetch,
  );
  assert.equal(user403.ok, false);
  if (!user403.ok) {
    assert.equal(user403.code, "FORBIDDEN");
    assert.match(user403.message, /User\.Read\.All/);
  }
});

test("syncAzureUserAvatars fetches photos via App-only token, skips custom avatars, logs 404s, and saves /api/avatars URLs", async () => {
  const ts = Date.now();
  const msUserId = `az-photo-ok-${ts}`;
  const noPhotoUserId = `az-photo-404-${ts}`;
  const customUserId = `az-photo-custom-${ts}`;
  const logs: string[] = [];

  try {
    const summary = await syncAzureUserAvatars(
      [
        {
          id: msUserId,
          azureId: "azure-guid-ok",
          email: "has.photo@age.co.th",
          avatarSource: "none",
        },
        {
          id: noPhotoUserId,
          azureId: "azure-guid-404",
          email: "bin.si@age.co.th",
          avatarSource: "none",
        },
        {
          id: customUserId,
          azureId: "azure-guid-custom",
          email: "custom.user@age.co.th",
          avatarSource: "custom",
        },
      ],
      "app-token",
      {
        concurrency: 2,
        logger: {
          log: (...args: unknown[]) => logs.push(args.join(" ")),
          warn: (...args: unknown[]) => logs.push(args.join(" ")),
        },
        fetchImpl: (async (url) => {
          const s = String(url);
          assert.ok(
            !s.includes("azure-guid-custom"),
            "Should never fetch photo for user with avatarSource === 'custom'",
          );
          if (s.includes("azure-guid-ok")) {
            return new Response(VALID_JPG, {
              status: 200,
              headers: { "content-type": "image/jpeg" },
            });
          }
          return new Response(null, { status: 404 });
        }) as typeof fetch,
      },
    );

    assert.equal(summary.photosSynced, 1);
    assert.equal(summary.photosMissing, 1);
    assert.equal(summary.photosSkippedCustom, 1);
    assert.equal(summary.photosFailed, 0);
    assert.equal(summary.permissionError, null);
    assert.equal(summary.updatedAvatars.length, 1);
    assert.equal(summary.updatedAvatars[0].userId, msUserId);
    assert.match(
      summary.updatedAvatars[0].avatarUrl,
      new RegExp(`^/api/avatars/${msUserId}-ms\\.jpg\\?t=\\d+$`),
    );
    assert.equal(
      existsSync(join(getAvatarsDir(), `${msUserId}-ms.jpg`)),
      true,
    );
    assert.ok(
      logs.some((line) =>
        line.includes("[Azure Sync] No photo for bin.si@age.co.th (404)"),
      ),
    );
  } finally {
    await removeUserAvatarFiles(msUserId, "all");
    await removeUserAvatarFiles(noPhotoUserId, "all");
    await removeUserAvatarFiles(customUserId, "all");
  }
});

test("POST/DELETE /api/user/avatar & GET /api/avatars/[filename] manage disk files, headers, session, and RBAC on single-user sync", async () => {
  const testUserId = `avatar-test-${Date.now()}`;
  const store = memory();
  store.users.push({
    id: testUserId,
    name: "สมชาย ทดสอบ",
    email: `${testUserId}@age.co.th`,
    role: "employee",
    company: "AGE",
    allowedCompanies: ["AGE"],
    avatarUrl: "",
    avatarSource: "none",
  });

  const token = signSession(testUserId, "employee", "AGE");

  try {
    // 1. Unauthenticated upload rejected
    const unauthForm = new FormData();
    unauthForm.append(
      "avatar",
      new File([VALID_PNG], "pic.png", { type: "image/png" }),
    );
    const unauthRes = await uploadAvatar(
      new NextRequest("http://localhost:3000/api/user/avatar", {
        method: "POST",
        body: unauthForm,
      }),
    );
    assert.equal(unauthRes.status, 401);

    // 2. Non-admin cannot trigger POST /api/admin/users/[id]/sync-avatar
    const forbiddenSyncRes = await syncSingleUserAvatar(
      new NextRequest(
        `http://localhost:3000/api/admin/users/${testUserId}/sync-avatar`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        },
      ),
      { params: Promise.resolve({ id: testUserId }) },
    );
    assert.equal(forbiddenSyncRes.status, 403);

    // 3. Simulate Microsoft photo saved initially
    const msSaved = await saveMicrosoftUserAvatar(testUserId, VALID_JPG, 1000);
    await updateUserAvatar(testUserId, msSaved.avatarUrl, "microsoft");
    const msDiskPath = join(getAvatarsDir(), `${testUserId}-ms.jpg`);
    assert.equal(existsSync(msDiskPath), true);
    assert.match(
      msSaved.avatarUrl,
      new RegExp(`^/api/avatars/${testUserId}-ms\\.jpg\\?t=1000$`),
    );

    // 4. Upload custom PNG -> replaces old Microsoft file and switches avatarSource to "custom"
    const pngForm = new FormData();
    pngForm.append(
      "avatar",
      new File([VALID_PNG], "my-face.png", { type: "image/png" }),
    );
    const uploadRes = await uploadAvatar(
      new NextRequest("http://localhost:3000/api/user/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: pngForm,
      }),
    );
    assert.equal(uploadRes.status, 200);
    const uploadJson = (await uploadRes.json()) as {
      ok: boolean;
      avatarUrl: string;
      avatarSource: string;
    };
    assert.equal(uploadJson.ok, true);
    assert.equal(uploadJson.avatarSource, "custom");
    assert.match(
      uploadJson.avatarUrl,
      new RegExp(`^/api/avatars/${testUserId}-custom\\.png\\?t=\\d+$`),
    );

    const pngDiskPath = join(getAvatarsDir(), `${testUserId}-custom.png`);
    assert.equal(existsSync(pngDiskPath), true);
    assert.equal(existsSync(msDiskPath), false);

    // 5. GET /api/avatars/[filename] streams PNG immediately with proper headers
    const serveRes = await serveAvatar(
      new NextRequest(`http://localhost:3000${uploadJson.avatarUrl}`),
      { params: Promise.resolve({ filename: `${testUserId}-custom.png` }) },
    );
    assert.equal(serveRes.status, 200);
    assert.equal(serveRes.headers.get("content-type"), "image/png");
    assert.equal(serveRes.headers.get("cache-control"), "public, max-age=3600");
    const servedBuf = Buffer.from(await serveRes.arrayBuffer());
    assert.deepEqual(servedBuf, VALID_PNG);

    // 6. Session & /api/auth/me immediately return updated /api/avatars/... URL
    const sessionRes = await apiGet(
      new NextRequest("http://localhost:3000/api/auth/session", {
        headers: { Authorization: `Bearer ${token}` },
      }),
      { params: Promise.resolve({ path: ["auth", "session"] }) },
    );
    assert.equal(sessionRes.status, 200);
    const sessionJson = (await sessionRes.json()) as {
      user: { avatarUrl: string; avatarSource: string };
    };
    assert.equal(sessionJson.user.avatarUrl, uploadJson.avatarUrl);
    assert.equal(sessionJson.user.avatarSource, "custom");

    const meRes = await apiGet(
      new NextRequest("http://localhost:3000/api/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      }),
      { params: Promise.resolve({ path: ["auth", "me"] }) },
    );
    assert.equal(meRes.status, 200);
    const meJson = (await meRes.json()) as {
      user: { avatarUrl: string; avatarSource: string };
    };
    assert.equal(meJson.user.avatarUrl, uploadJson.avatarUrl);
    assert.equal(meJson.user.avatarSource, "custom");

    // 7. Upload custom JPG -> deletes old PNG file before saving JPG
    const jpgForm = new FormData();
    jpgForm.append(
      "avatar",
      new File([VALID_JPG], "new-avatar.jpg", { type: "image/jpeg" }),
    );
    const uploadJpgRes = await uploadAvatar(
      new NextRequest("http://localhost:3000/api/user/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: jpgForm,
      }),
    );
    assert.equal(uploadJpgRes.status, 200);
    const jpgDiskPath = join(getAvatarsDir(), `${testUserId}-custom.jpg`);
    assert.equal(existsSync(jpgDiskPath), true);
    assert.equal(existsSync(pngDiskPath), false);

    // 8. DELETE /api/user/avatar deletes file from disk and resets avatarUrl + avatarSource
    const delRes = await deleteAvatar(
      new NextRequest("http://localhost:3000/api/user/avatar", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    assert.equal(delRes.status, 200);
    const delJson = (await delRes.json()) as {
      ok: boolean;
      avatarUrl: string;
      avatarSource: string;
    };
    assert.equal(delJson.ok, true);
    assert.equal(delJson.avatarUrl, "");
    assert.equal(delJson.avatarSource, "none");
    assert.equal(existsSync(jpgDiskPath), false);
  } finally {
    await removeUserAvatarFiles(testUserId, "all");
    store.users = store.users.filter((u) => u.id !== testUserId);
  }
});

test("ensureMicrosoftAvatar auto-fetches on load, throttles with 24h avatarSyncedAt on 200/404/403, and skips custom avatars", async () => {
  const ts = Date.now();
  const user200Id = `auto-ms-200-${ts}`;
  const user404Id = `auto-ms-404-${ts}`;
  const userCustomId = `auto-ms-custom-${ts}`;
  const userManualId = `auto-manual-${ts}`;
  const store = memory();

  store.users.push(
    {
      id: user200Id,
      azureId: "az-auto-200",
      name: "Auto Photo User",
      email: "auto200@age.co.th",
      role: "employee",
      avatarUrl: "",
      avatarSource: "none",
    },
    {
      id: user404Id,
      azureId: "az-auto-404",
      name: "Auto Missing Photo User",
      email: "auto404@age.co.th",
      role: "employee",
      avatarUrl: "",
      avatarSource: "none",
    },
    {
      id: userCustomId,
      azureId: "az-auto-custom",
      name: "Auto Custom User",
      email: "autocustom@age.co.th",
      role: "employee",
      avatarUrl: `/api/avatars/${userCustomId}-custom.png?t=123`,
      avatarSource: "custom",
    },
    {
      id: userManualId,
      username: `manual_${ts}`,
      name: "Manual Only User",
      email: "",
      role: "employee",
      avatarUrl: "",
      avatarSource: "none",
    },
  );

  const logs: string[] = [];
  const logger = {
    log: (...args: unknown[]) => logs.push(args.join(" ")),
    warn: (...args: unknown[]) => logs.push(args.join(" ")),
  };

  try {
    // Eligibility & 24h throttle checks
    assert.equal(shouldAutoSyncMicrosoftAvatar(store.users.find((u) => u.id === user200Id)!), true);
    assert.equal(shouldAutoSyncMicrosoftAvatar(store.users.find((u) => u.id === userCustomId)!), false);
    assert.equal(shouldAutoSyncMicrosoftAvatar(store.users.find((u) => u.id === userManualId)!), false);

    // 1. First load -> fetches photo (200 OK), writes disk file, updates avatarUrl + avatarSource + avatarSyncedAt
    let fetchCalls = 0;
    const t0 = new Date("2026-12-17T08:00:00.000Z");
    const firstUser = store.users.find((u) => u.id === user200Id)!;
    const syncedUser = await ensureMicrosoftAvatar(firstUser, {
      appAccessToken: "fake-app-token",
      now: t0,
      logger,
      fetchImpl: (async () => {
        fetchCalls++;
        return new Response(VALID_JPG, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }) as typeof fetch,
    });
    assert.equal(fetchCalls, 1);
    assert.equal(syncedUser.avatarSource, "microsoft");
    assert.match(
      syncedUser.avatarUrl || "",
      new RegExp(`^/api/avatars/${user200Id}-ms\\.jpg\\?t=\\d+$`),
    );
    assert.ok(syncedUser.avatarSyncedAt);
    assert.equal(existsSync(join(getAvatarsDir(), `${user200Id}-ms.jpg`)), true);

    // 2. Second load within 24h -> skipped (no Graph API call!)
    const tWithin24h = new Date(t0.getTime() + AVATAR_SYNC_TTL_MS - 60_000);
    const secondRes = await ensureMicrosoftAvatarWithResult(syncedUser, {
      appAccessToken: "fake-app-token",
      now: tWithin24h,
      logger,
      fetchImpl: (async () => {
        fetchCalls++;
        return new Response(VALID_JPG, { status: 200 });
      }) as typeof fetch,
    });
    assert.equal(secondRes.outcome, "skipped_recent");
    assert.equal(fetchCalls, 1);

    // 3. Load after 24h -> re-fetches automatically
    const tAfter24h = new Date(t0.getTime() + AVATAR_SYNC_TTL_MS + 60_000);
    const thirdRes = await ensureMicrosoftAvatarWithResult(syncedUser, {
      appAccessToken: "fake-app-token",
      now: tAfter24h,
      logger,
      fetchImpl: (async () => {
        fetchCalls++;
        return new Response(VALID_JPG, { status: 200 });
      }) as typeof fetch,
    });
    assert.equal(thirdRes.outcome, "synced");
    assert.equal(fetchCalls, 2);

    // 4. 404 Not Found -> records avatarSyncedAt so next load within 24h does NOT re-call Graph API
    let missingCalls = 0;
    const missingUser = store.users.find((u) => u.id === user404Id)!;
    const missRes1 = await ensureMicrosoftAvatarWithResult(missingUser, {
      appAccessToken: "fake-app-token",
      now: t0,
      logger,
      fetchImpl: (async () => {
        missingCalls++;
        return new Response(null, { status: 404 });
      }) as typeof fetch,
    });
    assert.equal(missRes1.outcome, "missing");
    assert.equal(missingCalls, 1);
    assert.ok(missRes1.user.avatarSyncedAt);
    assert.ok(logs.some((l) => l.includes("auto404@age.co.th") && l.includes("404")));

    const missRes2 = await ensureMicrosoftAvatarWithResult(missRes1.user, {
      appAccessToken: "fake-app-token",
      now: tWithin24h,
      logger,
      fetchImpl: (async () => {
        missingCalls++;
        return new Response(null, { status: 404 });
      }) as typeof fetch,
    });
    assert.equal(missRes2.outcome, "skipped_recent");
    assert.equal(missingCalls, 1);

    // 5. Custom avatar user is never touched
    const customUser = store.users.find((u) => u.id === userCustomId)!;
    const customRes = await ensureMicrosoftAvatarWithResult(customUser, {
      appAccessToken: "fake-app-token",
      now: t0,
      logger,
      fetchImpl: (async () => {
        throw new Error("Should not fetch for custom avatar");
      }) as typeof fetch,
    });
    assert.equal(customRes.outcome, "skipped_custom");

    // 6. Background sync trigger runs non-blocking for unchecked users
    const bgUserId = `auto-bg-${ts}`;
    store.users.push({
      id: bgUserId,
      azureId: "az-auto-bg",
      name: "Background User",
      email: "autobg@age.co.th",
      role: "employee",
      avatarUrl: "",
      avatarSource: "none",
    });
    const bgTarget = store.users.find((u) => u.id === bgUserId)!;
    let resolveBg!: () => void;
    const bgDone = new Promise<void>((r) => {
      resolveBg = r;
    });
    const started = triggerBackgroundMicrosoftAvatarSync([bgTarget], {
      appAccessToken: "fake-app-token",
      logger,
      fetchImpl: (async () => {
        setTimeout(resolveBg, 20);
        return new Response(VALID_JPG, {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }) as typeof fetch,
    });
    assert.equal(started, true);
    await bgDone;
    // Allow microtask/file write to settle
    await new Promise((r) => setTimeout(r, 80));
    const updatedBg = store.users.find((u) => u.id === bgUserId)!;
    assert.equal(updatedBg.avatarSource, "microsoft");
    assert.ok(updatedBg.avatarSyncedAt);
    await removeUserAvatarFiles(bgUserId, "all");
    store.users = store.users.filter((u) => u.id !== bgUserId);
  } finally {
    await removeUserAvatarFiles(user200Id, "all");
    await removeUserAvatarFiles(user404Id, "all");
    store.users = store.users.filter(
      (u) =>
        ![user200Id, user404Id, userCustomId, userManualId].includes(u.id),
    );
  }
});
