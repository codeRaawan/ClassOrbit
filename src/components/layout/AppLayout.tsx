"use client";

import React, { useState, useEffect } from "react";
import Sidebar from "./Sidebar";
import TopNav from "./TopNav";
import { AuthUser } from "@/types";
import { useRouter } from "next/navigation";

interface AppLayoutProps {
  children: React.ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSession, setActiveSession] = useState<{ id: string; name: string } | null>(null);
  const [sessions, setSessions] = useState<{ id: string; name: string; isCurrent: boolean }[]>([]);

  useEffect(() => {
    fetchSessionAndUser();
  }, []);

  const fetchSessionAndUser = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          if (data.user.activationStatus === "PENDING_APPROVAL") {
            router.push("/setup");
            return;
          }
          setUser(data.user);
          setActiveSession(data.activeSession);

          // Fetch sessions list
          const sessRes = await fetch("/api/academic-sessions");
          if (sessRes.ok) {
            const sessData = await sessRes.json();
            if (sessData.sessions) {
              setSessions(sessData.sessions);
              if (!data.activeSession && sessData.sessions.length > 0) {
                const current = sessData.sessions.find((s: any) => s.isCurrent) || sessData.sessions[0];
                setActiveSession(current);
              }
            }
          }
        }
      } else {
        // User is not authenticated. Check if school needs first-time setup or redirect to login.
        try {
          const scRes = await fetch("/api/setup/school");
          if (scRes.ok) {
            const scData = await scRes.json();
            if (!scData.isSetupCompleted) {
              router.push("/setup");
              return;
            }
          }
        } catch {
          // Ignore error and redirect to login
        }
        router.push("/login");
        return;
      }
    } catch (e) {
      console.error("Layout init error:", e);
      router.push("/login");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      console.error("Logout error:", err);
    }
    window.location.href = "/login";
  };

  const handleSelectSession = (sessionId: string) => {
    const s = sessions.find((item) => item.id === sessionId);
    if (s) {
      setActiveSession(s);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <div className="text-sm font-medium text-slate-600">Loading ClassOrbit SaaS...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar
        user={user}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
      />
      <TopNav
        user={user}
        activeSession={activeSession}
        sessions={sessions}
        onSelectSession={handleSelectSession}
        onLogout={handleLogout}
        sidebarCollapsed={collapsed}
      />
      <main
        className={`pt-16 transition-all duration-200 ease-in-out min-h-screen ${
          collapsed ? "pl-16" : "pl-64"
        }`}
      >
        <div className="p-6 max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
