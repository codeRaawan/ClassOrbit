"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { School } from "lucide-react";

export default function RegisterPageRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/setup");
  }, [router]);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="flex flex-col items-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg">
          <School className="w-6 h-6" />
        </div>
        <div className="text-sm font-semibold text-slate-300">
          Redirecting to School Setup &amp; Licensing Wizard...
        </div>
      </div>
    </div>
  );
}
