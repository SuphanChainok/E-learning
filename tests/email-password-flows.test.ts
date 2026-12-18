import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as firstTimeSetupPost } from "../app/api/auth/first-time-setup/route.ts";
import { POST as forgotPasswordPost } from "../app/api/auth/forgot-password/route.ts";
import { POST as catchAllPost } from "../app/api/[...path]/route.ts";
import { memory } from "../lib/store.ts";
import { hashPassword } from "../lib/security.ts";
import { buildUserBulkWriteOps } from "../lib/microsoftGraph.ts";

test("Azure-synced users with mixed-case email/UPN and no password succeed in first-time-setup, forgot-password, and first-time login", async () => {
  const store = memory();
  const prevUsers = [...store.users];
  const prevAttempts = [...store.attempts];

  try {
    // 1. Azure sync normalizes both email & userPrincipalName and never sets password/passwordHash
    const ops = buildUserBulkWriteOps([
      {
        id: "az-upper-1",
        displayName: "Azure Upper",
        mail: "  Azure.Upper@PartnerGroup.co.th  ",
        userPrincipalName: "  Azure.Upper@PartnerGroup.onmicrosoft.com  ",
      },
    ]);
    assert.equal(ops.length, 1);
    assert.equal(
      ops[0].updateOne.update.$set.email,
      "azure.upper@partnergroup.co.th",
    );
    assert.equal(
      ops[0].updateOne.update.$set.userPrincipalName,
      "azure.upper@partnergroup.onmicrosoft.com",
    );
    assert.equal("password" in ops[0].updateOne.update.$set, false);
    assert.equal("password" in ops[0].updateOne.update.$setOnInsert, false);

    // 2. Existing Azure user in DB with mixed-case email/UPN & no password
    store.users.push({
      id: "az-mixed-case-user",
      azureId: "az-mixed-case-user",
      name: "พนักงานซิงค์ Azure",
      email: "Somchai.Azure@PartnerGroup.co.th",
      userPrincipalName: "Somchai.UPN@PartnerGroup.onmicrosoft.com",
      role: "employee",
      company: "AGE",
    });

    // Lookup via mixed-case + spaces in first-time-setup -> must succeed (not blocked by azureId/domain)
    const setupRes = await firstTimeSetupPost(
      new NextRequest("http://127.0.0.1:3000/api/auth/first-time-setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "  SOMCHAI.UPN@partnergroup.onmicrosoft.com  ",
        }),
      }),
    );
    assert.equal(setupRes.status, 200);
    const setupBody = await setupRes.json();
    assert.equal(setupBody.ok, true);
    const azUser = store.users.find((u) => u.id === "az-mixed-case-user");
    assert.ok(azUser?.setupPasswordToken);

    // Lookup via mixed-case + spaces in forgot-password -> must save resetToken on the same Azure user
    const forgotRes = await forgotPasswordPost(
      new NextRequest("http://127.0.0.1:3000/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "  somchai.azure@PARTNERGROUP.co.th ",
        }),
      }),
    );
    assert.equal(forgotRes.status, 200);
    assert.ok(azUser?.resetToken);

    // First-time login for existing Azure user on non-hardcoded domain -> must NOT 403
    const loginRes = await catchAllPost(
      new NextRequest("http://127.0.0.1:3000/api/auth/login", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          origin: "http://127.0.0.1:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          email: "  SOMCHAI.AZURE@partnergroup.co.th ",
          password: "any-attempt-password",
        }),
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.isFirstTime, true);

    // 3. User who ALREADY has a password (even if isPasswordSet is false) -> must return 409 ALREADY_SET
    store.users.push({
      id: "legacy-pass-flag-false",
      name: "พนักงานมีรหัสเดิม",
      email: "legacy.haspass@age.co.th",
      password: hashPassword("Existing@12345"),
      isPasswordSet: false,
      role: "employee",
      company: "AGE",
    });

    const alreadyRes = await firstTimeSetupPost(
      new NextRequest("http://127.0.0.1:3000/api/auth/first-time-setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "  LEGACY.HASPASS@AGE.CO.TH  " }),
      }),
    );
    assert.equal(alreadyRes.status, 409);
    const alreadyBody = await alreadyRes.json();
    assert.equal(alreadyBody.code, "ALREADY_SET");
    assert.match(alreadyBody.error, /ลืมรหัสผ่าน/);
  } finally {
    store.users = prevUsers;
    store.attempts = prevAttempts;
  }
});
