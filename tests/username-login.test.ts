import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET as catchAllGet, POST as catchAllPost } from "../app/api/[...path]/route.ts";
import { memory } from "../lib/store.ts";
import { signSession, verifyPassword } from "../lib/security.ts";

function makeReq(
  path: string,
  method: string,
  body?: unknown,
  cookie?: string,
): NextRequest {
  return new NextRequest(`http://127.0.0.1:3000/api/${path}`, {
    method,
    headers: {
      host: "127.0.0.1:3000",
      origin: "http://127.0.0.1:3000",
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("Admin can create multiple email-less users with username + bcrypt password and users can log in by User ID or Email", async () => {
  const store = memory();
  const prevUsers = [...store.users];
  const prevAttempts = [...store.attempts];

  try {
    const adminCookie = `aag_session=${signSession("demo-admin", "admin")}`;

    // 1. Reject username with spaces
    const badSpaceRes = await catchAllPost(
      makeReq(
        "admin/users",
        "POST",
        {
          name: "Space User",
          username: "emp 001",
          password: "StrongPassword123",
          role: "employee",
        },
        adminCookie,
      ),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(badSpaceRes.status, 400);

    // 2. Create FIRST user with username ONLY (no email)
    const create1Res = await catchAllPost(
      makeReq(
        "admin/users",
        "POST",
        {
          name: "พนักงาน หนึ่ง",
          username: "  Emp001 ",
          email: "",
          password: "UserPass@2026!",
          role: "employee",
        },
        adminCookie,
      ),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(create1Res.status, 200);
    const create1Body = await create1Res.json();
    assert.equal(create1Body.ok, true);
    assert.equal(create1Body.user.username, "emp001");
    assert.equal(create1Body.user.hasPassword, true);

    const stored1 = store.users.find((u) => u.username === "emp001");
    assert.ok(stored1);
    assert.equal("email" in stored1, false, "empty email must be omitted, not stored as empty string or null");
    assert.ok(stored1.password?.startsWith("$2"), "password must be hashed with bcrypt");
    assert.equal(verifyPassword("UserPass@2026!", stored1.password!), true);

    // 3. Create SECOND user with username ONLY (no email) — must NOT collide on missing email
    const create2Res = await catchAllPost(
      makeReq(
        "admin/users",
        "POST",
        {
          name: "พนักงาน สอง",
          username: "emp002",
          password: "UserPass2@2026!",
          role: "manager",
        },
        adminCookie,
      ),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(create2Res.status, 200);
    const create2Body = await create2Res.json();
    assert.equal(create2Body.user.username, "emp002");
    assert.equal(create2Body.user.hasPassword, true);

    // 4. Duplicate username (case-insensitive) -> 409
    const dupUserRes = await catchAllPost(
      makeReq(
        "admin/users",
        "POST",
        {
          name: "พนักงาน ซ้ำ",
          username: "EMP001",
          password: "AnotherPass@2026!",
          role: "employee",
        },
        adminCookie,
      ),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(dupUserRes.status, 409);

    // 5. Create user with BOTH username AND optional email (and reject invalid email)
    const badEmailRes = await catchAllPost(
      makeReq(
        "admin/users",
        "POST",
        {
          name: "พนักงาน เมลผิด",
          username: "emp003",
          email: "not-valid-email",
          password: "UserPass3@2026!",
          role: "employee",
        },
        adminCookie,
      ),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(badEmailRes.status, 400);

    const create3Res = await catchAllPost(
      makeReq(
        "admin/users",
        "POST",
        {
          name: "พนักงาน สาม",
          username: "somchai.j",
          email: "Somchai.J@age.co.th",
          password: "UserPass3@2026!",
          role: "employee",
        },
        adminCookie,
      ),
      { params: Promise.resolve({ path: ["admin", "users"] }) },
    );
    assert.equal(create3Res.status, 200);
    const create3Body = await create3Res.json();
    assert.equal(create3Body.user.username, "somchai.j");
    assert.equal(create3Body.user.email, "somchai.j@age.co.th");

    // 6. GET /api/admin/report immediately reflects username & hasPassword=true
    const reportRes = await catchAllGet(
      makeReq("admin/report", "GET", undefined, adminCookie),
      { params: Promise.resolve({ path: ["admin", "report"] }) },
    );
    assert.equal(reportRes.status, 200);
    const reportBody = (await reportRes.json()) as {
      users: Array<{ username?: string; hasPassword?: boolean; email?: string }>;
    };
    const emp1Row = reportBody.users.find((u) => u.username === "emp001");
    assert.ok(emp1Row);
    assert.equal(emp1Row.hasPassword, true);

    // 7. Login with User ID (case-insensitive, no @) + bcrypt password succeeds
    const loginByIdRes = await catchAllPost(
      makeReq("auth/login", "POST", {
        identifier: "  EMP001 ",
        password: "UserPass@2026!",
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(loginByIdRes.status, 200);
    const loginByIdBody = await loginByIdRes.json();
    assert.equal(loginByIdBody.user.username, "emp001");
    assert.ok(loginByIdBody.token);

    // 8. Login with wrong password for User ID -> 401
    const wrongPassRes = await catchAllPost(
      makeReq("auth/login", "POST", {
        identifier: "emp001",
        password: "WrongPassword999",
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(wrongPassRes.status, 401);

    // 9. Login with non-existent User ID (no @) -> 401 (not 403 domain error)
    const unknownIdRes = await catchAllPost(
      makeReq("auth/login", "POST", {
        identifier: "ghost_emp999",
        password: "SomePassword123",
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(unknownIdRes.status, 401);

    // 10. Login with Email (case-insensitive) for dual username+email account AND existing email-only account still works
    const loginByEmailRes = await catchAllPost(
      makeReq("auth/login", "POST", {
        identifier: "SOMCHAI.J@AGE.CO.TH",
        password: "UserPass3@2026!",
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(loginByEmailRes.status, 200);
    assert.equal((await loginByEmailRes.json()).user.username, "somchai.j");

    const legacyEmailLoginRes = await catchAllPost(
      makeReq("auth/login", "POST", {
        email: "learner@aag.demo",
        password: "Learn@12345",
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(legacyEmailLoginRes.status, 200);
  } finally {
    store.users = prevUsers;
    store.attempts = prevAttempts;
  }
});
