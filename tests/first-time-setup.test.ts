import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as firstTimeSetupPost } from "../app/api/auth/first-time-setup/route.ts";
import { POST as resetPasswordPost } from "../app/api/auth/reset-password/route.ts";
import { memory } from "../lib/store.ts";
import { hashPassword, verifyPassword } from "../lib/security.ts";

test("POST /api/auth/first-time-setup and POST /api/auth/reset-password handle first-time setup end-to-end", async () => {
  const store = memory();
  const prevUsers = [...store.users];
  const prevAttempts = [...store.attempts];

  try {
    // 1. Unknown email -> 404 Thai error
    const notFoundRes = await firstTimeSetupPost(
      new NextRequest("http://localhost:3000/api/auth/first-time-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "ghost-user@age.co.th" }),
      }),
    );
    assert.equal(notFoundRes.status, 404);
    const notFoundBody = await notFoundRes.json();
    assert.match(notFoundBody.error, /ไม่พบอีเมลนี้ในระบบ/);

    // 2. Existing user who already has a password -> 409 suggesting forgot-password
    store.users.push({
      id: "user-with-pass",
      name: "พนักงานมีรหัสแล้ว",
      email: "already@age.co.th",
      password: hashPassword("Secret@12345"),
      isPasswordSet: true,
      role: "employee",
      company: "AGE",
    });

    const alreadyRes = await firstTimeSetupPost(
      new NextRequest("http://localhost:3000/api/auth/first-time-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "ALREADY@age.co.th" }),
      }),
    );
    assert.equal(alreadyRes.status, 409);
    const alreadyBody = await alreadyRes.json();
    assert.equal(alreadyBody.code, "ALREADY_SET");
    assert.match(alreadyBody.error, /ลืมรหัสผ่าน/);

    // 3. New employee without password -> 200 & saves 30-min setupPasswordToken
    store.users.push({
      id: "user-first-time",
      name: "พนักงานใหม่",
      email: "newbie@age.co.th",
      isPasswordSet: false,
      role: "employee",
      company: "AGE",
    });

    const setupRes = await firstTimeSetupPost(
      new NextRequest("http://localhost:3000/api/auth/first-time-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "Newbie@AGE.co.th" }),
      }),
    );
    assert.equal(setupRes.status, 200);
    const setupBody = await setupRes.json();
    assert.equal(setupBody.ok, true);

    const updatedUser = store.users.find((u) => u.id === "user-first-time");
    assert.ok(updatedUser?.setupPasswordToken);
    assert.ok(updatedUser?.setupPasswordExpires);
    const token = updatedUser.setupPasswordToken!;
    assert.equal(token.length, 64);

    // 4. Reset password rejects mismatched confirmPassword
    const mismatchRes = await resetPasswordPost(
      new NextRequest("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          newPassword: "NewPassword123",
          confirmPassword: "DifferentPassword",
          mode: "setup",
        }),
      }),
    );
    assert.equal(mismatchRes.status, 400);

    // 5. Reset password succeeds, hashes with bcrypt, sets isPasswordSet = true, clears token
    const confirmRes = await resetPasswordPost(
      new NextRequest("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          newPassword: "FirstPassword@2026",
          confirmPassword: "FirstPassword@2026",
          mode: "setup",
        }),
      }),
    );
    assert.equal(confirmRes.status, 200);
    const confirmBody = await confirmRes.json();
    assert.equal(confirmBody.ok, true);

    assert.equal(updatedUser.isPasswordSet, true);
    assert.equal(updatedUser.setupPasswordToken, null);
    assert.equal(updatedUser.setupPasswordExpires, null);
    assert.ok(updatedUser.password?.startsWith("$2"));
    assert.equal(verifyPassword("FirstPassword@2026", updatedUser.password!), true);

    // 6. Reusing the same token must fail (400)
    const reuseRes = await resetPasswordPost(
      new NextRequest("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          newPassword: "AnotherPassword123",
          confirmPassword: "AnotherPassword123",
          mode: "setup",
        }),
      }),
    );
    assert.equal(reuseRes.status, 400);
  } finally {
    store.users = prevUsers;
    store.attempts = prevAttempts;
  }
});
