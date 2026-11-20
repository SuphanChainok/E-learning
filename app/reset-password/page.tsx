"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import ResetPasswordForm from "../../components/auth/ResetPasswordForm";

function ResetPasswordQueryContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const mode = searchParams.get("mode");
  return <ResetPasswordForm token={token} mode={mode} />;
}

export default function ResetPasswordQueryPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <Loader2 className="animate-spin text-emerald-700" size={32} />
        </div>
      }
    >
      <ResetPasswordQueryContent />
    </Suspense>
  );
}
