"use client";

import React, { useState } from "react";
import {
  Search,
  Calendar,
  Bell,
  LogOut,
  ChevronDown,
  Building,
  UserCheck,
  Shield,
  HelpCircle,
} from "lucide-react";
import { AuthUser } from "@/types";
import { useRouter } from "next/navigation";

interface TopNavProps {
  user: AuthUser | null;
  activeSession: { id: string; name: string } | null;
  sessions: { id: string; name: string; isCurrent: boolean }[];
  onSelectSession?: (sessionId: string) => void;
  onLogout?: () => void;
  sidebarCollapsed: boolean;
}

export default function TopNav({
  user,
  activeSession,
  sessions = [],
  onSelectSession,
  onLogout,
  sidebarCollapsed,
}: TopNavProps) {
  const router = useRouter();
  const [showSessionMenu, setShowSessionMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/students?search=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <header
      className={`fixed top-0 right-0 z-30 h-16 bg-white border-b border-slate-200 transition-all duration-200 ease-in-out flex items-center justify-between px-6 ${
        sidebarCollapsed ? "left-16" : "left-64"
      }`}
    >
      {/* Global Search Bar (LinkedIn / Excel style) */}
      <form onSubmit={handleSearchSubmit} className="relative w-80 max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search students, admission no, roll..."
          className="w-full pl-9 pr-4 py-1.5 bg-slate-100/80 hover:bg-slate-100 focus:bg-white text-sm text-slate-800 placeholder-slate-400 rounded-md border border-transparent focus:border-blue-500 focus:outline-none transition-all"
        />
      </form>

      {/* Right Controls */}
      <div className="flex items-center space-x-3">
        {/* Academic Session Selector */}
        {sessions.length > 0 && (
          <div className="relative">
            <button
              onClick={() => setShowSessionMenu(!showSessionMenu)}
              className="flex items-center space-x-2 px-3 py-1.5 text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-md transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>Session: {activeSession?.name || "Select"}</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {showSessionMenu && (
              <div className="absolute right-0 mt-1 w-44 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-50">
                <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Academic Sessions
                </div>
                {sessions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      onSelectSession?.(s.id);
                      setShowSessionMenu(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-slate-50 ${
                      activeSession?.id === s.id
                        ? "font-semibold text-blue-600 bg-blue-50/50"
                        : "text-slate-700"
                    }`}
                  >
                    <span>{s.name}</span>
                    {s.isCurrent && (
                      <span className="text-[9px] px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded font-medium">
                        Current
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* User Identity Profile Badge */}
        {user && (
          <div className="flex items-center space-x-2.5 px-2.5 py-1 bg-slate-50 border border-slate-200/80 rounded-lg">
            <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-[10px] uppercase flex-shrink-0">
              {user.name ? user.name.slice(0, 2) : "US"}
            </div>
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-semibold text-slate-800 leading-tight truncate max-w-[120px]">
                {user.name}
              </span>
              <span className="text-[10px] font-medium text-blue-600 uppercase tracking-wider leading-tight">
                {user.role}
              </span>
            </div>
          </div>
        )}

        {/* Notifications Icon */}
        <button
          className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-full transition-colors relative"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-blue-600 rounded-full" />
        </button>

        {/* Logout */}
        <button
          onClick={onLogout}
          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-colors"
          title="Logout"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
