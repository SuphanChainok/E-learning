"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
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
} from "./types";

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
  refreshCompanies: () => Promise<void>;
}

const CompanyContext = createContext<CompanyContextType | undefined>(undefined);

const STORAGE_KEY = "aag_active_company";

export function CompanyProvider({
  children,
  user,
}: {
  children: ReactNode;
  user: PublicUser | null;
}) {
  const [activeCompany, setActiveCompanyState] = useState<Company>("AGE");
  const [dynamicCompanies, setDynamicCompanies] = useState<CompanyItem[]>([]);

  // ฟังก์ชันดึงข้อมูลบริษัททั้งหมดจาก API (MongoDB)
  const refreshCompanies = useCallback(async () => {
    try {
      const res = await fetch("/api/companies");
      const data = await res.json();
      if (data.ok && Array.isArray(data.companies) && data.companies.length > 0) {
        setDynamicCompanies(data.companies);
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
    const set = new Set<string>([...COMPANIES]);
    dynamicCompanies.forEach((c) => set.add(c.id));
    return Array.from(set) as Company[];
  }, [dynamicCompanies]);

  // ตรวจสอบสิทธิ์บริษัทที่อนุญาตให้เข้าถึงตาม Role
  const allowedCompanies: Company[] = useMemo(() => {
    if (!user) return [...allCompanyIds];
    if (isAdminRole(user.role)) return [...allCompanyIds];
    if (user.allowedCompanies && user.allowedCompanies.length > 0) {
      return user.allowedCompanies as Company[];
    }
    if (user.company) {
      return [user.company as Company];
    }
    return [...allCompanyIds];
  }, [user, allCompanyIds]);

  const canSwitch = Boolean(user && (isAdminRole(user.role) || allowedCompanies.length > 1));

  // กำหนดค่าเริ่มต้นจาก localStorage หรือสังกัดของผู้ใช้
  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem(STORAGE_KEY) as Company | null;
        if (stored) {
          if (allowedCompanies.includes(stored)) {
            setActiveCompanyState(stored);
            document.documentElement.setAttribute("data-company", stored);
            return;
          }
        }
      }
    } catch {
      // Ignore storage errors
    }

    if (user?.company) {
      setActiveCompanyState(user.company as Company);
      if (typeof document !== "undefined") {
        document.documentElement.setAttribute("data-company", user.company);
      }
    }
  }, [user, allowedCompanies]);

  const setActiveCompany = useCallback(
    (company: Company) => {
      if (!allCompanyIds.includes(company)) return;
      if (!allowedCompanies.includes(company) && user && !isAdminRole(user.role)) {
        return;
      }
      setActiveCompanyState(company);
      try {
        if (typeof window !== "undefined") {
          localStorage.setItem(STORAGE_KEY, company);
          document.documentElement.setAttribute("data-company", company);
        }
      } catch {
        // Ignore storage errors
      }
    },
    [allowedCompanies, user, allCompanyIds],
  );

  // คำนวณ companyInfo แบบไดนามิก รองรับทั้งบริษัทเดิมและบริษัทใหม่จาก MongoDB
  const companyInfo = useMemo<CompanyInfo>(() => {
    if (COMPANIES_INFO[activeCompany as keyof typeof COMPANIES_INFO]) {
      return COMPANIES_INFO[activeCompany as keyof typeof COMPANIES_INFO];
    }
    const found = dynamicCompanies.find((c) => c.id === activeCompany);
    if (found) {
      return {
        id: found.id as Company,
        name: found.name,
        shortName: found.shortName || found.name,
        badge: found.badge || found.id,
        fullName: found.name,
        shortDesc: found.desc || found.description || found.name,
        fullDesc: found.desc || found.description || found.name,
        description: found.desc || found.description || found.name,
        logoPath: found.logo || found.logoUrl || "/images/logos/age-logo.png",
        bannerPath: found.banner || found.bannerUrl || "/images/banners/age-real-banner.jpg",
        themeColor: (found.themeColor as any) || "emerald",
        primaryColor: found.primaryColor || "#005B36",
        tagline: `${found.shortName || found.id} LEARNING SPACE`,
        eyebrow: `${found.name} · LEARNING SPACE`,
        headerLogoText: found.shortName || found.id,
        headerSubtitle: `${found.badge || found.id} · ACADEMY`,
      };
    }
    return COMPANIES_INFO.AGE;
  }, [activeCompany, dynamicCompanies]);

  return (
    <CompanyContext.Provider
      value={{
        activeCompany,
        setActiveCompany,
        companyInfo,
        companies: allCompanyIds,
        dynamicCompanies,
        allowedCompanies,
        canSwitch,
        refreshCompanies,
      }}
    >
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompany(): CompanyContextType {
  const ctx = useContext(CompanyContext);
  if (!ctx) {
    return {
      activeCompany: "AGE",
      setActiveCompany: () => {},
      companyInfo: COMPANIES_INFO.AGE,
      companies: COMPANIES,
      dynamicCompanies: [],
      allowedCompanies: [...COMPANIES],
      canSwitch: true,
      refreshCompanies: async () => {},
    };
  }
  return ctx;
}

