import { NextResponse, type NextRequest } from "next/server";
import { readSessionPayload, signSession } from "../../../../lib/security.ts";
import { database, memory, demo } from "../../../../lib/store.ts";
import { User, Company, normalizeCompanyCode } from "../../../../lib/types.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const sessionCookie = req.cookies.get("aag_session")?.value;
    if (!sessionCookie) {
      return NextResponse.json({ error: "ไม่พบเซสชัน กรุณาเข้าสู่ระบบก่อน" }, { status: 401 });
    }

    const sessionData = readSessionPayload(sessionCookie);
    if (!sessionData?.id) {
      return NextResponse.json({ error: "เซสชันไม่ถูกต้องหรือหมดอายุ" }, { status: 401 });
    }

    const body = await req.json();
    const selectedCompany = normalizeCompanyCode(
      body.company || body.companyCode || body.companyId,
    ) as Company;

    if (!selectedCompany) {
      return NextResponse.json({ error: "กรุณาระบุบริษัทที่ต้องการเลือก" }, { status: 400 });
    }

    // ตรวจสอบว่าบริษัทมีอยู่ในระบบ (Default หรือ Custom)
    const globals = globalThis as unknown as { aagCompanies?: { id: string }[] };
    const validIds = new Set([
      "AGE",
      "AAG+",
      "ABM",
      ...(globals.aagCompanies || []).map((c) => normalizeCompanyCode(c.id)),
    ]);
    if (!validIds.has(selectedCompany)) {
      // ตรวจสอบเพิ่มเติมใน DB ถ้ามี
      if (!demo) {
        try {
          const db = await database();
          const allDocs = await db
            .collection("companies")
            .find({}, { projection: { id: 1 } })
            .toArray();
          const found = allDocs.some(
            (doc: any) => normalizeCompanyCode(doc.id) === selectedCompany,
          );
          if (!found) {
            return NextResponse.json({ error: "ไม่พบบริษัทที่ระบุในระบบ" }, { status: 400 });
          }
        } catch {
          // ignore
        }
      }
    }

    if (demo) {
      const store = memory();
      const target = store.users.find((u: User) => u.id === sessionData.id);
      if (target) {
        target.company = selectedCompany;
        target.allowedCompanies = [selectedCompany];
      }
    } else {
      const db = await database();
      await db.collection("users").updateOne(
        { id: sessionData.id },
        { $set: { company: selectedCompany, allowedCompanies: [selectedCompany], updatedAt: new Date() } },
      );
    }

    const res = NextResponse.json({ ok: true, company: selectedCompany });
    res.cookies.set("aag_session", signSession(sessionData.id, sessionData.role), {
      httpOnly: true,
      secure: req.url.startsWith("https"),
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    return res;
  } catch (err: unknown) {
    console.error("select-company error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึกบริษัท" },
      { status: 500 },
    );
  }
}
