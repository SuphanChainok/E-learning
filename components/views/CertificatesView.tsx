"use client";
import Image from "next/image";
import { Award, ArrowUpRight, ArrowRight, Sparkles } from "lucide-react";
import type { PublicUser, PublicCourse, View } from "../../lib/types";
import { useCompany } from "../../lib/company-context";

export interface CertificatesViewProps {
  user: PublicUser;
  certified: PublicCourse[];
  setCertificate: (course: PublicCourse | null) => void;
  navigate: (v: View) => void;
}

export default function CertificatesView({
  user,
  certified,
  setCertificate,
  navigate,
}: CertificatesViewProps) {
  const { companyInfo } = useCompany();

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {companyInfo.eyebrow}
          </span>
          <h1>ทุกความสำเร็จ มีความหมาย</h1>
          <p>
            ประวัติความสำเร็จและใบประกาศนียบัตรจากหลักสูตรที่คุณเรียนจบและผ่านแบบทดสอบ ({companyInfo.shortName})
          </p>
        </div>
      </div>

      <section className="achievement-showcase">
        <div className="achievement-showcase-copy">
          <span className="eyebrow">
            <Sparkles size={13} style={{ verticalAlign: "middle" }} /> OUR
            PEOPLE & CULTURE · {companyInfo.shortName.toUpperCase()}
          </span>
          <h2>เติบโตไปด้วยกัน สร้างมาตรฐานที่เป็นเลิศ</h2>
          <p>
            ทุกหลักสูตรที่คุณผ่านการอบรมคือส่วนสำคัญในการยกระดับศักยภาพของทีมงาน
            และสร้างประสบการณ์ที่ดีที่สุดให้กับลูกค้าของ {companyInfo.name}
          </p>
        </div>
        <div className="achievement-showcase-photos">
          <div className="achievement-photo-item">
            {companyInfo.bannerPath ? (
              <Image
                src={companyInfo.bannerPath}
                alt={`บรรยากาศการอบรมและพัฒนาศักยภาพทีมงาน ${companyInfo.shortName}`}
                width={260}
                height={150}
                unoptimized={
                  companyInfo.bannerPath.startsWith("data:") ||
                  companyInfo.bannerPath.startsWith("http")
                }
                loading="lazy"
                className="rounded-cover-img"
              />
            ) : (
              <div className="rounded-cover-img w-[260px] h-[150px] bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 flex items-center justify-center text-white font-bold text-lg tracking-wider">
                {(companyInfo.badge || companyInfo.shortName || "CO")
                  .trim()
                  .slice(0, 4)
                  .toUpperCase()}
              </div>
            )}
            <span>การอบรมและพัฒนาทีมงาน</span>
          </div>
          <div className="achievement-photo-item">
            {companyInfo.logoPath ? (
              <Image
                src={companyInfo.logoPath}
                alt={`สัญลักษณ์แห่งความภูมิใจ ${companyInfo.shortName}`}
                width={260}
                height={150}
                unoptimized={
                  companyInfo.logoPath.startsWith("data:") ||
                  companyInfo.logoPath.startsWith("http")
                }
                loading="lazy"
                className="rounded-cover-img object-contain bg-white/80 p-4"
              />
            ) : (
              <div className="rounded-cover-img w-[260px] h-[150px] bg-white/90 flex items-center justify-center p-4">
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xl flex items-center justify-center shrink-0">
                  {(companyInfo.badge || companyInfo.shortName || "CO")
                    .trim()
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
              </div>
            )}
            <span>มาตรฐานบริการระดับพรีเมียม</span>
          </div>
        </div>
      </section>

      {certified.length ? (
        <div className="course-grid">
          {certified.map((c) => (
            <article className="certificate-card" key={c.id}>
              <Award size={46} />
              <span>COMPLETED WITH AGE AUTO GALLERY</span>
              <h2>{c.title}</h2>
              <p>{user.name}</p>
              <button className="secondary" onClick={() => setCertificate(c)}>
                ดูใบประกาศนียบัตร
                <ArrowUpRight size={16} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty">
          <Award size={42} />
          <h2>ความสำเร็จครั้งต่อไป รอคุณอยู่</h2>
          <p>เรียนให้ครบและผ่านแบบทดสอบเพื่อรับใบประกาศนียบัตรจาก AGE Group</p>
          <button className="primary" onClick={() => navigate("catalog")}>
            เริ่มเรียนรู้
            <ArrowRight size={18} />
          </button>
        </div>
      )}
    </>
  );
}
