import FullScreenLoader from "../components/common/FullScreenLoader";

export default function Loading() {
  return (
    <FullScreenLoader
      text="กำลังโหลดข้อมูล..."
      subtext="กรุณารอสักครู่ ระบบกำลังจัดเตรียมข้อมูลสำหรับคุณ"
      logoUrl="/images/logos/age-logo.png"
    />
  );
}
