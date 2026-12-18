import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../proxy.ts";
import {
  hashPasswordBcrypt,
  readSessionPayload,
  signSession,
} from "../lib/security.ts";
import { getUserPrimaryCompany, hasSelectedCompany } from "../lib/types.ts";
import { memory } from "../lib/store.ts";
import { POST as apiPost } from "../app/api/[...path]/route.ts";
import { POST as selectCompanyPost } from "../app/api/user/select-company/route.ts";

function extractSessionCookieValue(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, "expected Set-Cookie header");
  const match = setCookieHeader.match(/aag_session=([^;]+)/);
  assert.ok(match && match[1], "expected aag_session cookie");
  return decodeURIComponent(match[1]);
}

test("hasSelectedCompany and signSession company payload behave consistently", () => {
  assert.equal(hasSelectedCompany(null), false);
  assert.equal(hasSelectedCompany({}), false);
  assert.equal(hasSelectedCompany({ company: "", allowedCompanies: [] }), false);
  assert.equal(hasSelectedCompany({ company: "AGE" }), true);
  assert.equal(hasSelectedCompany({ companyId: "aag" }), true);
  assert.equal(getUserPrimaryCompany({ companyId: "aag" }), "AAG+");
  assert.equal(hasSelectedCompany({ allowedCompanies: ["ABM"] }), true);

  // Backward-compatible 2-arg token
  const legacyToken = signSession("u-legacy", "employee");
  assert.deepEqual(readSessionPayload(legacyToken), {
    id: "u-legacy",
    role: "employee",
  });

  // Explicit no-company token
  const noCompToken = signSession("u-new", "employee", null);
  assert.deepEqual(readSessionPayload(noCompToken), {
    id: "u-new",
    role: "employee",
    hasCompany: false,
  });

  // Explicit company token
  const withCompToken = signSession("u-ready", "employee", "aag");
  assert.deepEqual(readSessionPayload(withCompToken), {
    id: "u-ready",
    role: "employee",
    company: "AAG+",
    hasCompany: true,
  });
});

test("proxy enforces strict onboarding redirect and no-store cache headers", () => {
  const noCompCookie = `aag_session=${encodeURIComponent(signSession("u-onboard", "employee", null))}`;
  const readyCookie = `aag_session=${encodeURIComponent(signSession("u-ready", "employee", "AGE"))}`;

  // 1. Logged-in user without company is redirected from all protected routes
  for (const path of [
    "/",
    "/dashboard",
    "/courses/age-safety",
    "/profile",
    "/admin",
    "/admin/users",
  ]) {
    const req = new NextRequest(`http://127.0.0.1:3000${path}`, {
      headers: { cookie: noCompCookie },
    });
    const res = proxy(req);
    assert.equal(res.status, 307, `expected 307 redirect on ${path}`);
    assert.equal(
      new URL(res.headers.get("location") || "").pathname,
      "/onboarding/select-company",
      `expected redirect target /onboarding/select-company on ${path}`,
    );
    assert.match(res.headers.get("cache-control") || "", /no-store/i);
  }

  // 2. Onboarding & auth exempt routes do NOT redirect loop
  for (const exemptPath of [
    "/onboarding/select-company",
    "/forgot-password",
    "/reset-password",
    "/reset-password/sample-token",
    "/setup-password",
  ]) {
    const req = new NextRequest(`http://127.0.0.1:3000${exemptPath}`, {
      headers: { cookie: noCompCookie },
    });
    const res = proxy(req);
    assert.equal(res.headers.get("location"), null, `no redirect on ${exemptPath}`);
    assert.match(res.headers.get("cache-control") || "", /no-store/i);
  }

  // 3. Unauthenticated visitor on "/" is allowed (shows LoginView) with no-store
  const anonRes = proxy(new NextRequest("http://127.0.0.1:3000/"));
  assert.equal(anonRes.headers.get("location"), null);
  assert.match(anonRes.headers.get("cache-control") || "", /no-store/i);

  // 4. Logged-in user WITH company is allowed into "/" and "/admin/users" with no-store
  for (const path of ["/", "/courses/age-safety", "/admin/users"]) {
    const req = new NextRequest(`http://127.0.0.1:3000${path}`, {
      headers: { cookie: readyCookie },
    });
    const res = proxy(req);
    assert.equal(res.headers.get("location"), null, `expected access on ${path}`);
    assert.match(res.headers.get("cache-control") || "", /no-store/i);
  }
});

test("Full onboarding flow: login without company blocks '/', selecting company upgrades session cookie and unlocks '/'", async () => {
  const store = memory();
  const uid = "onboard-e2e-user";
  const username = "onboard.e2e";
  const password = "OnboardPass#2026";
  const hashedPassword = await hashPasswordBcrypt(password);

  store.users.push({
    id: uid,
    username,
    name: "พนักงานทดสอบ Onboarding",
    password: hashedPassword,
    isPasswordSet: true,
    isActive: true,
    role: "employee",
    company: undefined,
    companyId: undefined,
    allowedCompanies: [],
  });

  try {
    // 1. Login via POST /api/auth/login
    const loginRes = await apiPost(
      new NextRequest("http://127.0.0.1:3000/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier: username, password }),
      }),
      { params: Promise.resolve({ path: ["auth", "login"] }) },
    );
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.needsOnboarding, true);

    const loginCookieToken = extractSessionCookieValue(
      loginRes.headers.get("set-cookie"),
    );
    assert.equal(readSessionPayload(loginCookieToken)?.hasCompany, false);

    // 2. Attempting to go back to "/" or "/admin" before selecting company -> redirected by proxy
    const blockedHomeRes = proxy(
      new NextRequest("http://127.0.0.1:3000/", {
        headers: { cookie: `aag_session=${encodeURIComponent(loginCookieToken)}` },
      }),
    );
    assert.equal(blockedHomeRes.status, 307);
    assert.equal(
      new URL(blockedHomeRes.headers.get("location") || "").pathname,
      "/onboarding/select-company",
    );

    // 3. Submit company selection via POST /api/user/select-company
    const selectRes = await selectCompanyPost(
      new NextRequest("http://127.0.0.1:3000/api/user/select-company", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `aag_session=${encodeURIComponent(loginCookieToken)}`,
        },
        body: JSON.stringify({ company: "ABM" }),
      }),
    );
    assert.equal(selectRes.status, 200);
    const selectData = await selectRes.json();
    assert.equal(selectData.ok, true);
    assert.equal(selectData.company, "ABM");
    assert.ok(selectData.token);

    // Verify DB/store updated
    const updatedUser = store.users.find((u) => u.id === uid);
    assert.equal(updatedUser?.company, "ABM");
    assert.equal(updatedUser?.companyId, "ABM");
    assert.deepEqual(updatedUser?.allowedCompanies, ["ABM"]);

    // Verify upgraded cookie allows access to "/"
    const upgradedCookieToken = extractSessionCookieValue(
      selectRes.headers.get("set-cookie"),
    );
    assert.equal(readSessionPayload(upgradedCookieToken)?.hasCompany, true);
    assert.equal(readSessionPayload(upgradedCookieToken)?.company, "ABM");

    const allowedHomeRes = proxy(
      new NextRequest("http://127.0.0.1:3000/", {
        headers: {
          cookie: `aag_session=${encodeURIComponent(upgradedCookieToken)}`,
        },
      }),
    );
    assert.equal(allowedHomeRes.headers.get("location"), null);
  } finally {
    const idx = store.users.findIndex((u) => u.id === uid);
    if (idx >= 0) store.users.splice(idx, 1);
  }
});
