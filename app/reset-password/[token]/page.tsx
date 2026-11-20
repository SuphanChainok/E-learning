"use client";

import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import ResetPasswordForm from "../../../components/auth/ResetPasswordForm";

function ResetPasswordTokenContent({ token }: { token: string }) {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode");
  return <ResetPasswordForm token={token} mode={mode} />;
}

export default function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <Loader2 className="animate-spin text-emerald-700" size={32} />
        </div>
      }
    >
      <ResetPasswordTokenContent token={token} />
    </Suspense>
  );
}
