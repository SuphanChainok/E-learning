import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "../app/api/[...path]/route.ts";
import { hasConfiguredPassword, memory, report } from "../lib/store.ts";
import { hashPassword, signSession } from "../lib/security.ts";
import type { User } from "../lib/types.ts";

test("hasConfiguredPassword detects non-empty password/passwordHash accurately", () => {
  assert.equal(hasConfiguredPassword({ password: hashPassword("Secret@12345") }), true);
  assert.equal(hasConfiguredPassword({ password: undefined, passwordHash: "$2b$10$hash" }), true);
  assert.equal(hasConfiguredPassword({ password: "" }), false);
  assert.equal(hasConfiguredPassword({ password: "   " }), false);
  assert.equal(hasConfiguredPassword({ password: undefined }), false);
  assert.equal(hasConfiguredPassword({ password: undefined, passwordHash: null }), false);
  assert.equal(hasConfiguredPassword({ password: undefined, passwordHash: "" }), false);
});

test("GET /api/admin/report returns hasPassword boolean and strips password/passwordHash", async () => {
  const store = memory();
  const prevUsers = [...store.users];

  try {
    const legacyHashUser = {
      id: "user-legacy-hash",
      name: "ผู้ใช้รหัสเก่า",
      email: "legacy-hash@age.co.th",
      passwordHash: "$2b$10$legacyhashedvalue",
      role: "employee",
      company: "AGE",
    } as unknown as User;

    store.users.push(
      {
        id: "user-has-password",
        name: "ผู้ใช้ตั้งรหัสแล้ว",
        email: "has-pass@age.co.th",
        password: hashPassword("Secret@12345"),
        role: "employee",
        company: "AGE",
      },
      legacyHashUser,
      {
        id: "user-no-password-empty",
        name: "ผู้ใช้รหัสว่าง",
        email: "empty-pass@age.co.th",
        password: "",
        role: "employee",
        company: "ABM",
      },
      {
        id: "user-no-password-azure",
        name: "ผู้ใช้ซิงค์จาก Azure",
        email: "azure-sync@age.co.th",
        role: "employee",
        company: "AAG+",
      },
    );

    const directReport = await report();
    for (const u of directReport) {
      assert.equal("password" in u, false, `password must not exist on ${u.id}`);
      assert.equal("passwordHash" in u, false, `passwordHash must not exist on ${u.id}`);
      assert.equal(typeof u.hasPassword, "boolean");
    }

    const adminToken = signSession("demo-admin", "admin");
    const req = new NextRequest("http://127.0.0.1:3000/api/admin/report", {
      method: "GET",
      headers: {
        host: "127.0.0.1:3000",
        cookie: `aag_session=${adminToken}`,
      },
    });
    const res = await GET(req, {
      params: Promise.resolve({ path: ["admin", "report"] }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      users: Array<Record<string, unknown>>;
    };

    const byId = new Map(body.users.map((u) => [String(u.id), u]));

    assert.equal(byId.get("user-has-password")?.hasPassword, true);
    assert.equal(byId.get("user-legacy-hash")?.hasPassword, true);
    assert.equal(byId.get("user-no-password-empty")?.hasPassword, false);
    assert.equal(byId.get("user-no-password-azure")?.hasPassword, false);

    for (const u of body.users) {
      assert.equal("password" in u, false, `API leaked password on ${u.id}`);
      assert.equal("passwordHash" in u, false, `API leaked passwordHash on ${u.id}`);
    }
  } finally {
    store.users = prevUsers;
  }
});
