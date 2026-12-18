import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  ALL_PERMISSIONS,
  canManagePermissions,
  DEFAULT_INSTRUCTOR_PERMISSIONS,
  DEFAULT_LEARNER_PERMISSIONS,
  filterCoursesByAllowedCompanies,
  getEffectivePermissions,
  hasAnyAdminPermission,
  hasPermission,
  isCompanyAllowedForUser,
  PERMISSION_FLOW,
  PERMISSION_FLOW_GROUPS,
  pruneAssignedCoursesForAllowedCompanies,
  resolveEffectiveAllowedCompanies,
  sanitizePermissions,
  syncAssignedCoursesForCompanyChange,
} from "../lib/permissions.ts";
import { GET, PATCH } from "../app/api/admin/permissions/route.ts";
import { signSession } from "../lib/security.ts";
import { memory, userBy } from "../lib/store.ts";
import { normalizeRole, resolveCourseCompany } from "../lib/types.ts";
import { GET as apiGet, POST as apiPost } from "../app/api/[...path]/route.ts";

test("PERMISSION_FLOW defines 9 sequential permissions across 3 groups", () => {
  assert.equal(PERMISSION_FLOW.length, 9);
  assert.deepEqual(
    PERMISSION_FLOW.map((p) => p.order),
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
  assert.deepEqual(
    PERMISSION_FLOW.map((p) => p.key),
    [
      "dashboard",
      "catalog",
      "my_learning",
      "certificates",
      "manage_courses",
      "learner_reports",
      "manage_users",
      "manage_companies",
      "manage_permissions",
    ],
  );
  assert.equal(PERMISSION_FLOW_GROUPS.length, 3);
});

test("sanitizePermissions removes invalid keys, deduplicates, and sorts by PERMISSION_FLOW order", () => {
  const cleaned = sanitizePermissions([
    "manage_permissions",
    "invalid_key",
    "catalog",
    "dashboard",
    "catalog",
    "learner_reports",
  ]);
  assert.deepEqual(cleaned, [
    "dashboard",
    "catalog",
    "learner_reports",
    "manage_permissions",
  ]);
});

test("getEffectivePermissions and hasPermission respect role defaults, explicit overrides, and super_admin", () => {
  // Default employee without explicit permissions
  const employee = { role: "employee" as const };
  assert.deepEqual(getEffectivePermissions(employee), DEFAULT_LEARNER_PERMISSIONS);
  assert.equal(hasPermission(employee, "dashboard"), true);
  assert.equal(hasPermission(employee, "manage_courses"), false);
  assert.equal(hasAnyAdminPermission(employee), false);

  // Default manager/instructor
  const manager = { role: "manager" as const };
  assert.deepEqual(getEffectivePermissions(manager), DEFAULT_INSTRUCTOR_PERMISSIONS);
  assert.equal(hasPermission(manager, "manage_courses"), true);
  assert.equal(hasPermission(manager, "learner_reports"), true);
  assert.equal(hasPermission(manager, "manage_users"), false);
  assert.equal(hasAnyAdminPermission(manager), true);

  // Explicit employee granted custom permission (e.g. learner_reports)
  const promotedEmployee = {
    role: "employee" as const,
    permissions: ["dashboard", "learner_reports"],
  };
  assert.equal(hasPermission(promotedEmployee, "dashboard"), true);
  assert.equal(hasPermission(promotedEmployee, "catalog"), false);
  assert.equal(hasPermission(promotedEmployee, "learner_reports"), true);
  assert.equal(hasAnyAdminPermission(promotedEmployee), true);

  // Super Admin always has all permissions by default
  const superAdmin = {
    role: "super_admin" as unknown as "admin",
    permissions: ["dashboard"],
  };
  assert.deepEqual(getEffectivePermissions(superAdmin), ALL_PERMISSIONS);
  assert.equal(hasPermission(superAdmin, "manage_permissions"), true);
  assert.equal(canManagePermissions(superAdmin), true);
});

test("GET /api/admin/permissions enforces auth & admin role and filters users cleanly", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const learnerUser = store.users.find(
    (u) => normalizeRole(u.role) === "employee",
  );
  assert.ok(adminUser, "expected demo admin user");
  assert.ok(learnerUser, "expected demo employee user");

  // Unauthenticated -> 401
  const unauthReq = new NextRequest("http://localhost:3000/api/admin/permissions");
  const unauthRes = await GET(unauthReq);
  assert.equal(unauthRes.status, 401);

  // Employee without manage_permissions -> 403
  const empToken = signSession(learnerUser.id, "employee");
  const empReq = new NextRequest("http://localhost:3000/api/admin/permissions", {
    headers: { Authorization: `Bearer ${empToken}` },
  });
  const empRes = await GET(empReq);
  assert.equal(empRes.status, 403);

  // Admin -> 200 with search filter
  const adminToken = signSession(adminUser.id, "admin");
  const searchReq = new NextRequest(
    `http://localhost:3000/api/admin/permissions?search=${encodeURIComponent(learnerUser.email ?? "")}`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  const searchRes = await GET(searchReq);
  assert.equal(searchRes.status, 200);
  const data = await searchRes.json();
  assert.equal(data.ok, true);
  assert.equal(data.permissionFlow.length, 9);
  assert.ok(Array.isArray(data.companies) && data.companies.length >= 3);
  assert.ok(Array.isArray(data.courses) && data.courses.length > 0);
  assert.ok(Array.isArray(data.users));
  const matched = data.users.find((u: { id: string }) => u.id === learnerUser.id);
  assert.ok(matched);
  assert.ok(Array.isArray(matched.allowedCompanies));
  assert.ok(Array.isArray(matched.assignedCourses));
});

test("PATCH /api/admin/permissions validates payload and persists updated permissions immediately", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const targetUser = store.users.find(
    (u) => normalizeRole(u.role) === "employee",
  );
  assert.ok(adminUser && targetUser);

  const originalPermissions = targetUser.permissions
    ? [...targetUser.permissions]
    : undefined;
  const adminToken = signSession(adminUser.id, "admin");

  try {
    // Missing userId -> 400
    const badReq = new NextRequest("http://localhost:3000/api/admin/permissions", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ permissions: ["dashboard"] }),
    });
    const badRes = await PATCH(badReq);
    assert.equal(badRes.status, 400);

    // Unknown userId -> 404
    const notFoundReq = new NextRequest("http://localhost:3000/api/admin/permissions", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId: "non-existent-user-id-xyz",
        permissions: ["dashboard"],
      }),
    });
    const notFoundRes = await PATCH(notFoundReq);
    assert.equal(notFoundRes.status, 404);

    // Valid PATCH -> 200 & persisted in store
    const patchReq = new NextRequest("http://localhost:3000/api/admin/permissions", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId: targetUser.id,
        permissions: ["learner_reports", "dashboard", "unknown_garbage", "catalog"],
      }),
    });
    const patchRes = await PATCH(patchReq);
    assert.equal(patchRes.status, 200);
    const patchData = await patchRes.json();
    assert.equal(patchData.ok, true);
    assert.deepEqual(patchData.permissions, [
      "dashboard",
      "catalog",
      "learner_reports",
    ]);

    // Verify immediately readable via userBy
    const updatedUser = await userBy("id", targetUser.id);
    assert.ok(updatedUser);
    assert.deepEqual(updatedUser.permissions, [
      "dashboard",
      "catalog",
      "learner_reports",
    ]);
    assert.equal(hasPermission(updatedUser, "learner_reports"), true);
    assert.equal(hasPermission(updatedUser, "certificates"), false);

    // Verify GET /api/auth/session returns the exact updated permissions array for Sidebar & route guards
    const targetToken = signSession(targetUser.id, "employee");
    const sessionReq = new NextRequest("http://localhost:3000/api/auth/session", {
      headers: { Authorization: `Bearer ${targetToken}` },
    });
    const sessionRes = await apiGet(sessionReq, {
      params: Promise.resolve({ path: ["auth", "session"] }),
    });
    assert.equal(sessionRes.status, 200);
    const sessionData = await sessionRes.json();
    assert.deepEqual(sessionData.user.permissions, [
      "dashboard",
      "catalog",
      "learner_reports",
    ]);
  } finally {
    // Restore original demo user permissions to keep test suite isolated
    targetUser.permissions = originalPermissions;
  }
});

test("PATCH /api/admin/permissions supports bulk userIds preset update in one request", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const targetUsers = store.users.filter(
    (u) => normalizeRole(u.role) !== "admin",
  );
  assert.ok(adminUser && targetUsers.length > 0);

  const originals = new Map(
    targetUsers.map((u) => [u.id, u.permissions ? [...u.permissions] : undefined]),
  );
  const adminToken = signSession(adminUser.id, "admin");

  try {
    const bulkReq = new NextRequest("http://localhost:3000/api/admin/permissions", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userIds: targetUsers.map((u) => u.id),
        permissions: DEFAULT_INSTRUCTOR_PERMISSIONS,
      }),
    });
    const bulkRes = await PATCH(bulkReq);
    assert.equal(bulkRes.status, 200);
    const bulkData = await bulkRes.json();
    assert.equal(bulkData.ok, true);
    assert.equal(bulkData.updatedCount, targetUsers.length);
    assert.deepEqual(bulkData.permissions, DEFAULT_INSTRUCTOR_PERMISSIONS);

    for (const u of targetUsers) {
      const fresh = await userBy("id", u.id);
      assert.ok(fresh);
      assert.deepEqual(fresh.permissions, DEFAULT_INSTRUCTOR_PERMISSIONS);
    }
  } finally {
    for (const u of targetUsers) {
      u.permissions = originals.get(u.id);
    }
  }
});

test("PATCH /api/admin/permissions updates allowedCompanies dynamically and propagates to session", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const targetUser = store.users.find(
    (u) => normalizeRole(u.role) === "employee",
  );
  assert.ok(adminUser && targetUser);

  const originalAllowed = targetUser.allowedCompanies
    ? [...targetUser.allowedCompanies]
    : undefined;
  const originalCourses = targetUser.assignedCourses
    ? [...targetUser.assignedCourses]
    : undefined;
  const adminToken = signSession(adminUser.id, "admin");

  try {
    const patchReq = new NextRequest("http://localhost:3000/api/admin/permissions", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId: targetUser.id,
        allowedCompanies: ["age", "abm", "CD-USA", "AGE"],
      }),
    });
    const patchRes = await PATCH(patchReq);
    assert.equal(patchRes.status, 200);
    const patchData = await patchRes.json();
    assert.equal(patchData.ok, true);
    assert.deepEqual(patchData.allowedCompanies, ["AGE", "ABM", "CD-USA"]);

    const targetToken = signSession(targetUser.id, "employee");
    const sessionReq = new NextRequest("http://localhost:3000/api/auth/session", {
      headers: { Authorization: `Bearer ${targetToken}` },
    });
    const sessionRes = await apiGet(sessionReq, {
      params: Promise.resolve({ path: ["auth", "session"] }),
    });
    assert.equal(sessionRes.status, 200);
    const sessionData = await sessionRes.json();
    assert.deepEqual(sessionData.user.allowedCompanies, ["AGE", "ABM", "CD-USA"]);
  } finally {
    targetUser.allowedCompanies = originalAllowed;
    targetUser.assignedCourses = originalCourses;
  }
});

test("PATCH /api/admin/permissions updates assignedCourses (specific, empty lock-all, and all) and GET preserves []", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const targetUser = store.users.find(
    (u) => normalizeRole(u.role) === "employee",
  );
  assert.ok(adminUser && targetUser);
  const firstCourseId = store.courses[0]?.id;
  assert.ok(firstCourseId);

  const originalCourses = targetUser.assignedCourses
    ? [...targetUser.assignedCourses]
    : undefined;
  const adminToken = signSession(adminUser.id, "admin");

  try {
    // 1. Specific course list
    const specificRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          assignedCourses: [firstCourseId],
        }),
      }),
    );
    assert.equal(specificRes.status, 200);
    const specificData = await specificRes.json();
    assert.deepEqual(specificData.assignedCourses, [firstCourseId]);

    // 2. Empty array (ปิดทั้งหมด) -> preserved as [] in GET
    const lockAllRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          assignedCourses: [],
        }),
      }),
    );
    assert.equal(lockAllRes.status, 200);
    const lockAllData = await lockAllRes.json();
    assert.deepEqual(lockAllData.assignedCourses, []);

    const getRes = await GET(
      new NextRequest(
        `http://localhost:3000/api/admin/permissions?search=${encodeURIComponent(targetUser.email ?? "")}`,
        { headers: { Authorization: `Bearer ${adminToken}` } },
      ),
    );
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    const matched = getData.users.find(
      (u: { id: string }) => u.id === targetUser.id,
    );
    assert.ok(matched);
    assert.deepEqual(matched.assignedCourses, []);

    // 3. Re-open all courses (["all"])
    const openAllRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          assignedCourses: ["all"],
        }),
      }),
    );
    assert.equal(openAllRes.status, 200);
    const openAllData = await openAllRes.json();
    assert.deepEqual(openAllData.assignedCourses, ["all"]);
  } finally {
    targetUser.assignedCourses = originalCourses;
  }
});

test("filterCoursesByAllowedCompanies and pruneAssignedCoursesForAllowedCompanies isolate company courses strictly", () => {
  const sampleCourses = [
    { id: "age-1", company: "AGE" },
    { id: "abm-1", company: "ABM" },
    { id: "aag-1", company: "AAG+" },
    { id: "us-1", company: "CD-USA" },
  ];
  const allCompanyIds = ["AGE", "ABM", "AAG+", "CD-USA"];

  // All companies enabled -> shows all 4 courses and preserves ["all"]
  assert.deepEqual(
    filterCoursesByAllowedCompanies(sampleCourses, allCompanyIds, allCompanyIds).map(
      (c) => c.id,
    ),
    ["age-1", "abm-1", "aag-1", "us-1"],
  );
  assert.deepEqual(
    pruneAssignedCoursesForAllowedCompanies(
      ["all"],
      allCompanyIds,
      sampleCourses,
      allCompanyIds,
    ),
    ["all"],
  );

  // Only AGE enabled -> hides ABM, AAG+, CD-USA and prunes stale IDs & expands "all" safely
  assert.deepEqual(
    filterCoursesByAllowedCompanies(sampleCourses, ["AGE"], allCompanyIds).map(
      (c) => c.id,
    ),
    ["age-1"],
  );
  assert.deepEqual(
    pruneAssignedCoursesForAllowedCompanies(
      ["age-1", "abm-1", "aag-1"],
      ["AGE"],
      sampleCourses,
      allCompanyIds,
    ),
    ["age-1"],
  );
  assert.deepEqual(
    pruneAssignedCoursesForAllowedCompanies(
      ["all"],
      ["AGE"],
      sampleCourses,
      allCompanyIds,
    ),
    ["age-1"],
  );

  // No companies enabled ([]) -> returns [] courses and prunes assignedCourses to []
  assert.deepEqual(
    filterCoursesByAllowedCompanies(sampleCourses, [], allCompanyIds),
    [],
  );
  assert.deepEqual(
    pruneAssignedCoursesForAllowedCompanies(
      ["age-1", "abm-1"],
      [],
      sampleCourses,
      allCompanyIds,
    ),
    [],
  );

  // resolveEffectiveAllowedCompanies preserves explicit [] even when user.company is set
  const revokedUser = {
    role: "employee",
    company: "AGE",
    allowedCompanies: [] as string[],
  };
  assert.deepEqual(resolveEffectiveAllowedCompanies(revokedUser, allCompanyIds), []);
  assert.equal(isCompanyAllowedForUser(revokedUser, "AGE", allCompanyIds), false);
});

test("Revoking company permission in PATCH /api/admin/permissions prunes assignedCourses and blocks learner runtime access immediately", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const targetUser = store.users.find(
    (u) => normalizeRole(u.role) === "employee",
  );
  assert.ok(adminUser && targetUser);

  const ageCourse = store.courses.find(
    (c) => resolveCourseCompany(c) === "AGE",
  );
  const abmCourse = store.courses.find(
    (c) => resolveCourseCompany(c) === "ABM",
  );
  assert.ok(ageCourse && abmCourse);

  const origCompany = targetUser.company;
  const origAllowed = targetUser.allowedCompanies
    ? [...targetUser.allowedCompanies]
    : undefined;
  const origCourses = targetUser.assignedCourses
    ? [...targetUser.assignedCourses]
    : undefined;

  const adminToken = signSession(adminUser.id, "admin");
  const learnerToken = signSession(targetUser.id, "employee");

  try {
    targetUser.company = "AGE";
    // Start with AGE + ABM companies and courses from both companies unlocked
    const initRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          allowedCompanies: ["AGE", "ABM"],
          assignedCourses: [ageCourse.id, abmCourse.id],
        }),
      }),
    );
    assert.equal(initRes.status, 200);
    const initData = await initRes.json();
    assert.deepEqual(initData.assignedCourses, [ageCourse.id, abmCourse.id]);

    // Revoke ABM -> abmCourse.id must be pruned immediately from assignedCourses
    const revokeAbmRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          allowedCompanies: ["AGE"],
        }),
      }),
    );
    assert.equal(revokeAbmRes.status, 200);
    const revokeAbmData = await revokeAbmRes.json();
    assert.deepEqual(revokeAbmData.allowedCompanies, ["AGE"]);
    assert.deepEqual(revokeAbmData.assignedCourses, [ageCourse.id]);

    // Learner cannot submit progress to ABM course anymore (403)
    const abmProgressRes = await apiPost(
      new NextRequest("http://localhost:3000/api/progress", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${learnerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          courseId: abmCourse.id,
          lessonId: abmCourse.lessons[0]?.id || "l-1",
        }),
      }),
      { params: Promise.resolve({ path: ["progress"] }) },
    );
    assert.equal(abmProgressRes.status, 403);

    // Revoke all companies ([]) -> GET preserves allowedCompanies: [] and assignedCourses: [], Catalog returns []
    const revokeAllRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          allowedCompanies: [],
        }),
      }),
    );
    assert.equal(revokeAllRes.status, 200);
    const revokeAllData = await revokeAllRes.json();
    assert.deepEqual(revokeAllData.allowedCompanies, []);
    assert.deepEqual(revokeAllData.assignedCourses, []);

    const permGetRes = await GET(
      new NextRequest(
        `http://localhost:3000/api/admin/permissions?search=${encodeURIComponent(targetUser.email ?? "")}`,
        { headers: { Authorization: `Bearer ${adminToken}` } },
      ),
    );
    const permGetData = await permGetRes.json();
    const matched = permGetData.users.find(
      (u: { id: string }) => u.id === targetUser.id,
    );
    assert.ok(matched);
    assert.deepEqual(matched.allowedCompanies, []);
    assert.deepEqual(matched.assignedCourses, []);

    const coursesRes = await apiGet(
      new NextRequest("http://localhost:3000/api/courses?company=AGE", {
        headers: { Authorization: `Bearer ${learnerToken}` },
      }),
      { params: Promise.resolve({ path: ["courses"] }) },
    );
    assert.equal(coursesRes.status, 200);
    const coursesData = await coursesRes.json();
    assert.deepEqual(coursesData.courses, []);

    const ageProgressRes = await apiPost(
      new NextRequest("http://localhost:3000/api/progress", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${learnerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          courseId: ageCourse.id,
          lessonId: ageCourse.lessons[0]?.id || "l-1",
        }),
      }),
      { params: Promise.resolve({ path: ["progress"] }) },
    );
    assert.equal(ageProgressRes.status, 403);
  } finally {
    targetUser.company = origCompany;
    targetUser.allowedCompanies = origAllowed;
    targetUser.assignedCourses = origCourses;
  }
});

test("syncAssignedCoursesForCompanyChange handles Auto-Unlock, Manual Override preservation, Auto-Revoke, and All Companies toggle", () => {
  const sampleCourses = [
    { id: "age-1", company: "AGE" },
    { id: "age-2", company: "AGE" },
    { id: "abm-1", company: "ABM" },
    { id: "abm-2", company: "ABM" },
    { id: "aag-1", company: "AAG+" },
  ];
  const allCompanyIds = ["AGE", "ABM", "AAG+"];

  // 1. User has AGE with manual override (age-2 locked) -> Admin enables ABM -> ABM courses auto-unlocked, age-2 remains locked
  const afterAddAbm = syncAssignedCoursesForCompanyChange({
    prevAllowedCompanies: ["AGE"],
    nextAllowedCompanies: ["AGE", "ABM"],
    prevAssignedCourses: ["age-1"],
    allCourses: sampleCourses,
    allCompanyIds,
  });
  assert.deepEqual(afterAddAbm, ["age-1", "abm-1", "abm-2"]);

  // 2. Admin clicks "ทุกบริษัท" ON -> unlocks all courses (["all"]) even if age-2 was previously locked
  const afterUnlockAllComp = syncAssignedCoursesForCompanyChange({
    prevAllowedCompanies: ["AGE"],
    nextAllowedCompanies: allCompanyIds,
    prevAssignedCourses: ["age-1"],
    allCourses: sampleCourses,
    allCompanyIds,
    unlockAllOnFullCompanies: true,
  });
  assert.deepEqual(afterUnlockAllComp, ["all"]);

  // 3. Admin disables ABM -> abm-1, abm-2 removed immediately while AGE override preserved
  const afterDisableAbm = syncAssignedCoursesForCompanyChange({
    prevAllowedCompanies: ["AGE", "ABM"],
    nextAllowedCompanies: ["AGE"],
    prevAssignedCourses: ["age-1", "abm-1", "abm-2"],
    allCourses: sampleCourses,
    allCompanyIds,
  });
  assert.deepEqual(afterDisableAbm, ["age-1"]);

  // 4. Enabling AGE from empty [] auto-unlocks all AGE courses
  const afterEnableAgeFromEmpty = syncAssignedCoursesForCompanyChange({
    prevAllowedCompanies: [],
    nextAllowedCompanies: ["AGE"],
    prevAssignedCourses: [],
    allCourses: sampleCourses,
    allCompanyIds,
  });
  assert.deepEqual(afterEnableAgeFromEmpty, ["age-1", "age-2"]);
});

test("PATCH /api/admin/permissions auto-unlocks newly enabled company courses atomically while keeping manual overrides", async () => {
  const store = memory();
  const adminUser = store.users.find((u) => normalizeRole(u.role) === "admin");
  const targetUser = store.users.find(
    (u) => normalizeRole(u.role) === "employee",
  );
  assert.ok(adminUser && targetUser);

  const ageCourses = store.courses.filter(
    (c) => resolveCourseCompany(c) === "AGE",
  );
  const abmCourses = store.courses.filter(
    (c) => resolveCourseCompany(c) === "ABM",
  );
  assert.ok(ageCourses.length >= 1 && abmCourses.length >= 1);

  const origCompany = targetUser.company;
  const origAllowed = targetUser.allowedCompanies
    ? [...targetUser.allowedCompanies]
    : undefined;
  const origCourses = targetUser.assignedCourses
    ? [...targetUser.assignedCourses]
    : undefined;
  const adminToken = signSession(adminUser.id, "admin");

  try {
    targetUser.company = "AGE";

    // Start with only AGE and manual override on first AGE course
    const setupRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          allowedCompanies: ["AGE"],
          assignedCourses: [ageCourses[0].id],
        }),
      }),
    );
    assert.equal(setupRes.status, 200);
    const setupData = await setupRes.json();
    assert.deepEqual(setupData.assignedCourses, [ageCourses[0].id]);

    // Turn ON ABM without sending assignedCourses -> ABM courses auto-unlocked atomically, AGE override kept
    const enableAbmRes = await PATCH(
      new NextRequest("http://localhost:3000/api/admin/permissions", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: targetUser.id,
          allowedCompanies: ["AGE", "ABM"],
        }),
      }),
    );
    assert.equal(enableAbmRes.status, 200);
    const enableAbmData = await enableAbmRes.json();
    assert.deepEqual(enableAbmData.allowedCompanies, ["AGE", "ABM"]);
    for (const c of abmCourses) {
      assert.ok(
        enableAbmData.assignedCourses.includes(c.id),
        `Expected auto-unlocked ABM course ${c.id}`,
      );
    }
    assert.ok(enableAbmData.assignedCourses.includes(ageCourses[0].id));
  } finally {
    targetUser.company = origCompany;
    targetUser.allowedCompanies = origAllowed;
    targetUser.assignedCourses = origCourses;
  }
});
