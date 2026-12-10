"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Calendar,
  Receipt,
  CreditCard,
  BarChart3,
  UserCog,
  Settings,
  ChevronLeft,
  ChevronRight,
  School,
  Building2,
  Sparkles,
} from "lucide-react";
import { AuthUser } from "@/types";

interface SidebarProps {
  user: AuthUser | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export default function Sidebar({ user, collapsed, onToggleCollapse }: SidebarProps) {
  const pathname = usePathname();

  const navigation = [
    {
      name: "Overview",
      href: "/",
      icon: LayoutDashboard,
      roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER", "STUDENT"],
    },
    {
      name: "Students",
      href: "/students",
      icon: Users,
      roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "TEACHER"],
    },
    {
      name: "Classes & Sections",
      href: "/classes",
      icon: GraduationCap,
      roles: ["SUPER_ADMIN", "PRINCIPAL"],
    },
    {
      name: "Academic Sessions",
      href: "/sessions",
      icon: Calendar,
      roles: ["SUPER_ADMIN", "PRINCIPAL"],
    },
    {
      name: "Fee Management",
      href: "/fees",
      icon: Receipt,
      roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"],
    },
    {
      name: "Payments & Receipts",
      href: "/payments",
      icon: CreditCard,
      roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "STUDENT"],
    },
    {
      name: "Reports",
      href: "/reports",
      icon: BarChart3,
      roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"],
    },
    {
      name: "User Management",
      href: "/users",
      icon: UserCog,
      roles: ["SUPER_ADMIN", "PRINCIPAL"],
    },
    {
      name: "Settings",
      href: "/settings",
      icon: Settings,
      roles: ["SUPER_ADMIN", "PRINCIPAL"],
    },
  ];

  const filteredNav = navigation.filter(
    (item) => !user || item.roles.includes(user.role)
  );

  return (
    <aside
      className={`fixed top-0 left-0 z-40 h-screen transition-all duration-200 ease-in-out border-r border-slate-200 bg-white flex flex-col ${
        collapsed ? "w-16" : "w-64"
      }`}
    >
      {/* Brand Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200">
        <Link href="/" className="flex items-center space-x-3 overflow-hidden">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center flex-shrink-0 text-white font-bold shadow-sm">
            <School className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="flex flex-col">
              <span className="font-bold text-lg text-slate-900 tracking-tight leading-none">
                ClassOrbit
              </span>
              <span className="text-[10px] text-blue-600 font-medium tracking-wide uppercase mt-0.5">
                School & Coaching SaaS
              </span>
            </div>
          )}
        </Link>
        <button
          onClick={onToggleCollapse}
          className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1.5 rounded-md transition-colors"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Institution Info Badge */}
      {!collapsed && user?.tenantName && (
        <div className="p-3 mx-3 mt-3 bg-blue-50/70 rounded-lg border border-blue-100/80 flex items-center space-x-2.5">
          <div className="w-7 h-7 rounded bg-blue-600/10 text-blue-700 flex items-center justify-center flex-shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-blue-950 truncate">
              {user.tenantName}
            </div>
            <div className="text-[10px] text-blue-600 font-mono">
              ID: {user.tenantCode || "TENANT"}
            </div>
          </div>
        </div>
      )}

      {/* Nav List */}
      <div className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto">
        {filteredNav.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.name}
              href={item.href}
              className={`flex items-center space-x-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
              title={collapsed ? item.name : undefined}
            >
              <Icon className={`w-5 h-5 flex-shrink-0 ${isActive ? "text-white" : "text-slate-500"}`} />
              {!collapsed && <span>{item.name}</span>}
            </Link>
          );
        })}
      </div>

      {/* Bottom User Role Card */}
      <div className="p-3 border-t border-slate-200">
        {!collapsed ? (
          <div className="flex items-center space-x-3 p-2 bg-slate-50 rounded-lg border border-slate-200/80">
            <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs uppercase flex-shrink-0">
              {user?.name ? user.name.slice(0, 2) : "US"}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {user?.name || "Guest"}
              </div>
              <div className="text-[11px] font-medium text-blue-600 uppercase tracking-wide">
                {user?.role || "STUDENT"}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs uppercase">
              {user?.name ? user.name.slice(0, 2) : "US"}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
