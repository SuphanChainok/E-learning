"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
  useCallback,
  useMemo,
} from "react";
import {
  type Company,
  type CompanyInfo,
  COMPANIES,
  COMPANIES_INFO,
  type PublicUser,
  isAdminRole,
  normalizeCompanyCode,
  resolveCourseCompany,
} from "./types";
import { isSuperAdminRole } from "./permissions";

export interface CompanyItem {
  id: string;
  name: string;
  shortName?: string;
  badge?: string;
  desc?: string;
  description?: string;
  logo?: string;
  logoUrl?: string;
  banner?: string;
  bannerUrl?: string;
  themeColor?: string;
  primaryColor?: string;
  certificateSignatoryName?: string;
  certificateSignatoryTitle?: string;
  certificateSignatureUrl?: string;
  usersCount?: number;
  coursesCount?: number;
  createdAt?: string;
}

interface CompanyContextType {
  activeCompany: Company;
  setActiveCompany: (company: Company) => void;
  companyInfo: CompanyInfo;
  companies: Company[];
  dynamicCompanies: CompanyItem[];
  allowedCompanies: Company[];
  canSwitch: boolean;
  companiesLoaded: boolean;
  deletedCompanyCode: string | null;
  refreshCompanies: () => Promise<void>;
  courseCount: number | null;
  setCourseCount: (count: number, company?: Company) => void;
  refreshCourseCount: (company?: Company) => Promise<void>;
}

const CompanyContext = createContext<CompanyContextType | undefined>(undefined);

const STORAGE_KEY = "aag_active_company";
const COURSE_COUNTS_STORAGE_KEY = "aag_company_course_counts_v1";
const AUTH_TOKEN_STORAGE_KEY = "aag_auth_token";

export function CompanyProvider({
  children,
  user,
}: {
  children: ReactNode;
  user: PublicUser | null;
}) {
  const [activeCompany, setActiveCompanyState] = useState<Company>("AGE");
  const [dynamicCompanies, setDynamicCompanies] = useState<CompanyItem[]>([]);
  const [companiesLoaded, setCompaniesLoaded] = useState(false);
  const [courseCountsByCompany, setCourseCountsByCompany] = useState<
    Record<string, number>
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.sessionStorage.getItem(COURSE_COUNTS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });
  const activeCompanyRef = useRef<Company>(activeCompany);
  activeCompanyRef.current = activeCompany;
  const inFlightCountKeyRef = useRef<string>("");

  const setCourseCount = useCallback((count: number, company?: Company) => {
    const target = normalizeCompanyCode(company || activeCompanyRef.current) || "AGE";
    const safeCount = Math.max(0, Number(count) || 0);
    setCourseCountsByCompany((prev) => {
      if (prev[target] === safeCount) return prev;
      const next = { ...prev, [target]: safeCount };
      try {
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(
            COURSE_COUNTS_STORAGE_KEY,
            JSON.stringify(next),
          );
        }
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const refreshCourseCount = useCallback(
    async (company?: Company) => {
      const target =
        normalizeCompanyCode(company || activeCompanyRef.current) || "AGE";
      if (inFlightCountKeyRef.current === target) return;
      inFlightCountKeyRef.current = target;
      try {
        const headers: Record<string, string> = {};
        if (typeof window !== "undefined") {
          const token =
            window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
          if (token) {
            headers.Authorization = `Bearer ${token}`;
          }
        }
        const res = await fetch(
          `/api/courses?company=${encodeURIComponent(target)}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
            headers,
          },
        );
        if (res.status === 404) {
          const errData = await res.json().catch(() => null);
          if (errData?.code === "COMPANY_DELETED" && typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("aag:company-deleted", {
                detail: {
                  deletedCompany: errData.deletedCompany || target,
                  hasOtherCompanies: errData.hasOtherCompanies ?? true,
                  availableCompaniesCount: errData.availableCompaniesCount ?? 1,
                },
              }),
            );
          }
          return;
        }
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (data && Array.isArray(data.courses)) {
          const filtered = data.courses.filter(
            (c: any) =>
              normalizeCompanyCode(
                c?.company || c?.companyCode || c?.companyId || resolveCourseCompany(c),
              ) === target,
          );
          setCourseCount(filtered.length, target);
        }
      } catch {
        // Ignore network errors and keep last known count
      } finally {
        if (inFlightCountKeyRef.current === target) {
          inFlightCountKeyRef.current = "";
        }
      }
    },
    [setCourseCount],
  );

  // ฟังก์ชันดึงข้อมูลบริษัททั้งหมดจาก API (ใช้ ?lite=1 เพื่อไม่ต้องสแกนตาราง users/courses ทุกครั้งที่เปิดหน้า)
  const refreshCompanies = useCallback(async () => {
    try {
      const res = await fetch("/api/companies?lite=1", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && Array.isArray(data.companies) && data.companies.length > 0) {
        setDynamicCompanies(
          data.companies.map((c: CompanyItem) => ({
            ...c,
            id: normalizeCompanyCode(c.id) || c.id,
          })),
        );
        setCompaniesLoaded(true);
      }
    } catch (e) {
      console.warn("Failed to fetch companies:", e);
    }
  }, []);

  useEffect(() => {
    refreshCompanies();
  }, [refreshCompanies]);

  // รวมรายชื่อรหัสบริษัททั้งหมด (Default 3 บริษัท + บริษัทที่สร้างใหม่ใน MongoDB)
  const allCompanyIds = useMemo<Company[]>(() => {
    const set = new Set<string>(COMPANIES.map((c) => normalizeCompanyCode(c)));
    dynamicCompanies.forEach((c) => {
      const code = normalizeCompanyCode(c.id);
      if (code) set.add(code);
    });
    return Array.from(set) as Company[];
  }, [dynamicCompanies]);

  // ตรวจสอบสิทธิ์บริษัทที่อนุญาตให้เข้าถึงจาก user.allowedCompanies (ยกเว้น super_admin ที่เข้าได้ทุกบริษัท)
  const allowedCompanies: Company[] = useMemo(() => {
    if (!user) return [...allCompanyIds];
    if (isSuperAdminRole(user.role)) return [...allCompanyIds];
    if (Array.isArray(user.allowedCompanies)) {
      const unique = Array.from(
        new Set(
          user.allowedCompanies
            .map((c) => normalizeCompanyCode(c))
            .filter((c) => Boolean(c) && c !== "ALL"),
        ),
      );
      return unique as Company[];
    }
    if (isAdminRole(user.role)) return [...allCompanyIds];
    if (user.companyId || user.company) {
      const comp = normalizeCompanyCode(user.companyId || user.company);
      if (comp) return [comp as Company];
    }
    return [...allCompanyIds];
  }, [user, allCompanyIds]);

  const canSwitch = Boolean(
    user && (isSuperAdminRole(user.role) || allowedCompanies.length > 1),
  );

  // กำหนดค่าเริ่มต้นจาก URL (?company=...) หรือ localStorage หรือสังกัดของผู้ใช้ (บังคับให้อยู่ใน allowedCompanies เสมอ)
  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        const urlCompany = normalizeCompanyCode(
          new URLSearchParams(window.location.search).get("company"),
        );
        if (urlCompany) {
          const canUseUrlCompany =
            !user ||
            isSuperAdminRole(user.role) ||
            allowedCompanies.includes(urlCompany as Company);
          if (canUseUrlCompany) {
            setActiveCompanyState(urlCompany as Company);
            localStorage.setItem(STORAGE_KEY, urlCompany);
            document.documentElement.setAttribute("data-company", urlCompany);
            return;
          }
        }

        const stored = normalizeCompanyCode(localStorage.getItem(STORAGE_KEY));
        if (stored) {
          const canUseStored =
            !user ||
            isSuperAdminRole(user.role) ||
            allowedCompanies.includes(stored as Company);
          if (canUseStored) {
            setActiveCompanyState(stored as Company);
            document.documentElement.setAttribute("data-company", stored);
            return;
          }
        }
      }
    } catch {
      // Ignore storage errors
    }

    const userComp = normalizeCompanyCode(user?.companyId || user?.company);
    const fallbackComp =
      (userComp && allowedCompanies.includes(userComp as Company)
        ? userComp
        : allowedCompanies[0]) || userComp;
    if (fallbackComp) {
      setActiveCompanyState(fallbackComp as Company);
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-company", fallbackComp);
      }
    }
  }, [user, allowedCompanies]);

  const userRef = useRef<PublicUser | null>(user);
  userRef.current = user;
  const allowedCompaniesRef = useRef<Company[]>(allowedCompanies);
  allowedCompaniesRef.current = allowedCompanies;

  // คง reference ของ setActiveCompany ให้เสถียรตลอดชีวิต Component เพื่อป้องกัน useEffect ปลายทางวนซ้ำ
  const setActiveCompany = useCallback((company: Company) => {
    const normalized = normalizeCompanyCode(company);
    if (!normalized) return;
    const currentUser = userRef.current;
    const currentAllowed = allowedCompaniesRef.current;
    if (
      !isSuperAdminRole(currentUser?.role) &&
      !currentAllowed.includes(normalized as Company)
    ) {
      return;
    }
    setActiveCompanyState(normalized as Company);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem(STORAGE_KEY, normalized);
        document.documentElement.setAttribute("data-company", normalized);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // คำนวณ companyInfo แบบไดนามิก รองรับทั้งบริษัทเดิมและบริษัทใหม่จาก MongoDB (ไม่ดึงรูป AGE มาทับบริษัทอื่น)
  const companyInfo = useMemo<CompanyInfo>(() => {
    const normalizedActive = normalizeCompanyCode(activeCompany) || "AGE";
    if (COMPANIES_INFO[normalizedActive as keyof typeof COMPANIES_INFO]) {
      return COMPANIES_INFO[normalizedActive as keyof typeof COMPANIES_INFO];
    }
    const found = dynamicCompanies.find(
      (c) => normalizeCompanyCode(c.id) === normalizedActive,
    );
    if (found) {
      const cleanLogo = (found.logo || found.logoUrl || "").trim();
      const cleanBanner = (found.banner || found.bannerUrl || "").trim();
      return {
        id: found.id as Company,
        name: found.name,
        shortName: found.shortName || found.name,
        badge: found.badge || found.id,
        fullName: found.name,
        shortDesc: found.desc || found.description || found.name,
        fullDesc: found.desc || found.description || found.name,
        description: found.desc || found.description || found.name,
        logoPath: cleanLogo,
        bannerPath: cleanBanner,
        themeColor: (found.themeColor as any) || "emerald",
        primaryColor: found.primaryColor || "#005B36",
        tagline: `${found.shortName || found.id} LEARNING SPACE`,
        eyebrow: `${found.name} · LEARNING SPACE`,
        headerLogoText: found.shortName || found.id,
        headerSubtitle: `${found.badge || found.id} · ACADEMY`,
      };
    }
    return {
      id: normalizedActive as Company,
      name: normalizedActive,
      shortName: normalizedActive,
      badge: normalizedActive,
      fullName: normalizedActive,
      shortDesc: `พื้นที่การเรียนรู้และพัฒนาศักยภาพบุคลากร ${normalizedActive}`,
      fullDesc: `ระบบการเรียนรู้ออนไลน์และพัฒนาทักษะวิชาชีพสำหรับบุคลากรในสังกัด ${normalizedActive}`,
      description: `พื้นที่การเรียนรู้และพัฒนาศักยภาพบุคลากร ${normalizedActive}`,
      logoPath: "",
      bannerPath: "",
      themeColor: "emerald",
      primaryColor: "#005B36",
      tagline: `${normalizedActive} LEARNING SPACE`,
      eyebrow: `${normalizedActive} · LEARNING SPACE`,
      headerLogoText: normalizedActive,
      headerSubtitle: `${normalizedActive} · ACADEMY`,
    };
  }, [activeCompany, dynamicCompanies]);

  const normalizedActiveKey = normalizeCompanyCode(activeCompany) || "AGE";
  const deletedCompanyCode = useMemo<string | null>(() => {
    if (!companiesLoaded) return null;
    if (!normalizedActiveKey || normalizedActiveKey === "ALL") return null;
    return allCompanyIds.includes(normalizedActiveKey as Company)
      ? null
      : normalizedActiveKey;
  }, [companiesLoaded, normalizedActiveKey, allCompanyIds]);

  const courseCount =
    typeof courseCountsByCompany[normalizedActiveKey] === "number"
      ? courseCountsByCompany[normalizedActiveKey]
      : null;

  const contextValue = useMemo<CompanyContextType>(
    () => ({
      activeCompany,
      setActiveCompany,
      companyInfo,
      companies: allCompanyIds,
      dynamicCompanies,
      allowedCompanies,
      canSwitch,
      companiesLoaded,
      deletedCompanyCode,
      refreshCompanies,
      courseCount,
      setCourseCount,
      refreshCourseCount,
    }),
    [
      activeCompany,
      setActiveCompany,
      companyInfo,
      allCompanyIds,
      dynamicCompanies,
      allowedCompanies,
      canSwitch,
      companiesLoaded,
      deletedCompanyCode,
      refreshCompanies,
      courseCount,
      setCourseCount,
      refreshCourseCount,
    ],
  );

  return (
    <CompanyContext.Provider value={contextValue}>
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompany(): CompanyContextType {
  const ctx = useContext(CompanyContext);
  if (!ctx) {
    return {
      activeCompany: "AGE",
      setActiveCompany: () => { },
      companyInfo: COMPANIES_INFO.AGE,
      companies: COMPANIES,
      dynamicCompanies: [],
      allowedCompanies: [...COMPANIES],
      canSwitch: true,
      companiesLoaded: false,
      deletedCompanyCode: null,
      refreshCompanies: async () => { },
      courseCount: null,
      setCourseCount: () => { },
      refreshCourseCount: async () => { },
    };
  }
  return ctx;
}

