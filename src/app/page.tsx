"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  Users,
  GraduationCap,
  CreditCard,
  TrendingUp,
  Receipt,
  FileSpreadsheet,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Building,
  DollarSign,
  Printer,
  Plus,
  Shield,
  Clock,
  Camera,
  School,
  MapPin,
  Phone,
  Mail,
  CheckCircle2,
  Edit2,
  UserCheck,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import Link from "next/link";
import FeeCollectionModal from "@/components/fees/FeeCollectionModal";
import ReceiptModal from "@/components/fees/ReceiptModal";
import StudentImportModal from "@/components/students/StudentImportModal";
import ImageUploadModal from "@/components/common/ImageUploadModal";

export default function DashboardPage() {
  const [statsData, setStatsData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Image Upload Modals State
  const [imageModal, setImageModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    currentUrl?: string | null;
    targetType: "TENANT_COVER" | "TENANT_LOGO" | "USER_AVATAR" | "STUDENT_AVATAR";
    targetId?: string;
  }>({
    open: false,
    title: "",
    description: "",
    targetType: "TENANT_COVER",
  });

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard/stats");
      if (res.ok) {
        const json = await res.json();
        setStatsData(json);
      }
    } catch (e) {
      console.error("Fetch dashboard stats failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleImageSaved = async (newUrl: string) => {
    const { targetType, targetId } = imageModal;

    if (targetType === "TENANT_COVER" || targetType === "TENANT_LOGO") {
      const payload =
        targetType === "TENANT_COVER" ? { coverUrl: newUrl } : { logoUrl: newUrl };
      await fetch("/api/tenants/current", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } else if (targetType === "USER_AVATAR" && targetId) {
      await fetch(`/api/users/${targetId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: newUrl }),
      });
    } else if (targetType === "STUDENT_AVATAR" && targetId) {
      await fetch(`/api/students/${targetId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: newUrl }),
      });
    }

    await fetchStats();
  };

  const role = statsData?.role || "PRINCIPAL";
  const stats = statsData?.stats;
  const tenant = statsData?.tenant;
  const staff = statsData?.staff || [];
  const studentData = statsData?.data;

  // Fallback default high-res cover and logo
  const defaultCover =
    "https://images.unsplash.com/photo-1541829070764-84a7d30dd3f3?auto=format&fit=crop&w=1600&q=80";
  const defaultLogo =
    "https://images.unsplash.com/photo-1580582932707-520aed937b7b?w=256&auto=format&fit=crop&q=80";

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* FACEBOOK-STYLE INSTITUTION HERO PROFILE BANNER */}
        {role !== "SUPER_ADMIN" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-card overflow-hidden">
            {/* 1. Cover Photo Banner */}
            <div className="relative h-48 md:h-60 w-full bg-slate-900 overflow-hidden group">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={tenant?.coverUrl || defaultCover}
                alt="Campus Cover"
                className="w-full h-full object-cover object-center opacity-90 group-hover:scale-102 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-black/30" />

              {/* Edit Cover Button */}
              {role === "PRINCIPAL" && (
                <button
                  onClick={() =>
                    setImageModal({
                      open: true,
                      title: "Change School Cover Photo",
                      description: "Upload a panoramic campus photo or background banner",
                      currentUrl: tenant?.coverUrl || defaultCover,
                      targetType: "TENANT_COVER",
                    })
                  }
                  className="absolute top-4 right-4 flex items-center space-x-1.5 px-3 py-1.5 bg-slate-900/80 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold backdrop-blur-md transition-all shadow-md"
                >
                  <Camera className="w-4 h-4" />
                  <span>Change Cover</span>
                </button>
              )}
            </div>

            {/* 2. Overlapping Profile Logo & School Identity Bar */}
            <div className="px-6 pb-6 pt-0 relative">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 -mt-14 md:-mt-16">
                {/* Logo & School Name */}
                <div className="flex items-end space-x-4">
                  {/* Square Rounded Logo */}
                  <div className="relative group/logo">
                    <div className="w-24 h-24 md:w-28 md:h-28 rounded-2xl bg-white p-1 shadow-xl ring-4 ring-white overflow-hidden flex-shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={tenant?.logoUrl || defaultLogo}
                        alt="School Logo"
                        className="w-full h-full object-cover rounded-xl"
                      />
                    </div>

                    {role === "PRINCIPAL" && (
                      <button
                        onClick={() =>
                          setImageModal({
                            open: true,
                            title: "Update School Crest / Logo",
                            description: "Upload an official institution crest or emblem",
                            currentUrl: tenant?.logoUrl || defaultLogo,
                            targetType: "TENANT_LOGO",
                          })
                        }
                        className="absolute bottom-1 right-1 p-2 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-lg transition-transform hover:scale-110"
                        title="Upload Logo"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* School Name & Meta Details */}
                  <div className="space-y-1 pb-1">
                    <div className="flex items-center space-x-2">
                      <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                        {tenant?.name || "Institution Campus"}
                      </h1>
                      <CheckCircle2 className="w-5 h-5 text-blue-600 flex-shrink-0" />
                    </div>

                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-md">
                        ID: {tenant?.code || "APEX-SCH"}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                        Session: {stats?.currentSession?.name || "2025-2026"}
                      </span>
                      <span className="text-xs text-slate-400">•</span>
                      <span className="text-xs text-slate-600 flex items-center space-x-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        <span>{tenant?.address || "Main Campus"}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Fast Actions */}
                <div className="flex items-center space-x-2.5 pb-1">
                  {/* ONLY ACCOUNTANT HAS ACCESS TO COLLECT FEE */}
                  {role === "ACCOUNTANT" && (
                    <button
                      onClick={() => setFeeModalOpen(true)}
                      className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Collect Fee Payment</span>
                    </button>
                  )}

                  {role === "PRINCIPAL" && (
                    <>
                      <button
                        onClick={() => setImportModalOpen(true)}
                        className="flex items-center space-x-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold shadow-2xs transition-colors"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                        <span>Import Excel</span>
                      </button>

                      <Link
                        href="/students"
                        className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors"
                      >
                        <Users className="w-4 h-4" />
                        <span>Student Directory</span>
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STAFF SPOTLIGHT SHOWCASE (Principal, Accountant, Teacher photos) */}
        {role !== "STUDENT" && role !== "SUPER_ADMIN" && staff.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Institutional Staff Profiles &amp; Department Leads
                </h3>
                <p className="text-xs text-slate-500">
                  Principal manages staff • Accountant holds exclusive fee collection desk authority
                </p>
              </div>

              {role === "PRINCIPAL" && (
                <Link
                  href="/users"
                  className="text-xs text-blue-600 hover:underline font-semibold"
                >
                  Manage All Staff →
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {staff.slice(0, 3).map((st: any) => (
                <div
                  key={st.id}
                  className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/80 flex items-center justify-between"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="relative group/avatar">
                      <div className="w-12 h-12 rounded-xl bg-slate-900 text-white font-bold flex items-center justify-center overflow-hidden border border-slate-200 shadow-xs">
                        {st.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={st.avatarUrl}
                            alt={st.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span>{st.name.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>

                      {role === "PRINCIPAL" && (
                        <button
                          onClick={() =>
                            setImageModal({
                              open: true,
                              title: `Update ${st.name} Photo`,
                              description: `Upload photo for ${st.role.toLowerCase()}`,
                              currentUrl: st.avatarUrl,
                              targetType: "USER_AVATAR",
                              targetId: st.id,
                            })
                          }
                          className="absolute -bottom-1 -right-1 p-1 bg-blue-600 text-white rounded-full shadow hover:scale-110 transition-transform"
                          title="Change Photo"
                        >
                          <Camera className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{st.name}</div>
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold mt-0.5 ${
                          st.role === "PRINCIPAL"
                            ? "bg-purple-100 text-purple-800"
                            : st.role === "ACCOUNTANT"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {st.role === "ACCOUNTANT" ? "Accountant (Fee Collector)" : st.role}
                      </span>
                    </div>
                  </div>

                  {st.role === "ACCOUNTANT" && role === "ACCOUNTANT" && (
                    <button
                      onClick={() => setFeeModalOpen(true)}
                      className="px-2.5 py-1 bg-emerald-600 text-white rounded text-[11px] font-semibold hover:bg-emerald-700"
                    >
                      Collect
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Calculating real-time database statistics...</span>
          </div>
        ) : (
          <>
            {/* 1. PRINCIPAL DASHBOARD VIEW */}
            {role === "PRINCIPAL" && stats && (
              <div className="space-y-6">
                {/* 4 Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Total Students */}
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Enrolled Students
                      </span>
                      <div className="text-2xl font-black text-slate-900 mt-1">
                        {stats.totalStudents}
                      </div>
                      <div className="text-[11px] text-emerald-600 font-medium mt-1">
                        {stats.activeStudents} active profiles
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Users className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Classes & Sections */}
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Classes / Sections
                      </span>
                      <div className="text-2xl font-black text-slate-900 mt-1">
                        {stats.totalClasses} / {stats.totalSections}
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium mt-1">
                        Configured curriculum
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <GraduationCap className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Fee Collected */}
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Total Fee Collected
                      </span>
                      <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
                        {formatCurrency(stats.financials.totalCollected)}
                      </div>
                      <div className="text-[11px] text-emerald-600 font-medium mt-1">
                        {stats.financials.collectionRate}% realized
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <CreditCard className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Pending Fees */}
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Pending Outstanding
                      </span>
                      <div className="text-2xl font-black text-rose-600 font-mono mt-1">
                        {formatCurrency(stats.financials.totalPending)}
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium mt-1">
                        Of {formatCurrency(stats.financials.totalExpected)} total
                      </div>
                    </div>
                    <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                      <TrendingUp className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {/* Grid: Class-Wise Student Roster & Recent Transactions */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Class-wise Student Count */}
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Class Distribution
                      </h3>
                      <Link
                        href="/classes"
                        className="text-xs text-blue-600 hover:underline font-semibold"
                      >
                        Manage Classes
                      </Link>
                    </div>

                    <div className="space-y-3">
                      {stats.classWiseStudents.map((c: any) => (
                        <div key={c.classId} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium">
                            <span className="text-slate-700">{c.className}</span>
                            <span className="text-slate-900 font-mono font-bold">
                              {c.studentCount} students
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                            <div
                              className="bg-blue-600 h-2 rounded-full"
                              style={{
                                width: `${
                                  stats.totalStudents > 0
                                    ? (c.studentCount / stats.totalStudents) * 100
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recent Transactions List */}
                  <div className="lg:col-span-2 p-5 bg-white rounded-xl border border-slate-200 shadow-card space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Recent Fee Transactions
                      </h3>
                      <Link
                        href="/payments"
                        className="text-xs text-blue-600 hover:underline font-semibold"
                      >
                        All Payments
                      </Link>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {stats.recentTransactions.map((tx: any) => (
                        <div
                          key={tx.id}
                          className="py-3 flex items-center justify-between hover:bg-slate-50 px-2 rounded-lg transition-colors"
                        >
                          <div className="flex items-center space-x-3">
                            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-xs">
                              {tx.paymentMethod.slice(0, 2)}
                            </div>
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                {tx.studentName} ({tx.className})
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {tx.receiptNumber} • {formatDate(tx.paidAt)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-3">
                            <span className="text-xs font-bold font-mono text-emerald-700">
                              {formatCurrency(tx.amount)}
                            </span>
                            <button
                              onClick={() => setSelectedReceipt(tx.receiptNumber)}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded"
                              title="Print Receipt"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Recent Excel Imports Banner */}
                {stats.recentImports && stats.recentImports.length > 0 && (
                  <div className="p-4 bg-slate-900 text-white rounded-xl flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-9 h-9 rounded-lg bg-slate-800 text-emerald-400 flex items-center justify-center font-bold">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold">
                          Latest Excel Import: {stats.recentImports[0].fileName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {stats.recentImports[0].successfulRows} students added successfully on{" "}
                          {formatDate(stats.recentImports[0].createdAt)}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => setImportModalOpen(true)}
                      className="text-xs font-semibold px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-lg"
                    >
                      New Import
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 2. ACCOUNTANT DASHBOARD VIEW */}
            {role === "ACCOUNTANT" && stats && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      Today&apos;s Collection
                    </span>
                    <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
                      {formatCurrency(stats.todayCollection)}
                    </div>
                  </div>

                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      Current Month Collection
                    </span>
                    <div className="text-2xl font-black text-blue-700 font-mono mt-1">
                      {formatCurrency(stats.monthlyCollection)}
                    </div>
                  </div>

                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      Total Outstanding Balance
                    </span>
                    <div className="text-2xl font-black text-rose-600 font-mono mt-1">
                      {formatCurrency(stats.totalOutstanding)}
                    </div>
                  </div>
                </div>

                {/* Defaulter List */}
                <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Defaulters &amp; Outstanding Fee Action List ({stats.defaultersCount})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Students with pending balances in active session
                      </p>
                    </div>
                    <button
                      onClick={() => setFeeModalOpen(true)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                    >
                      Quick Fee Collection
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Adm No</th>
                          <th className="py-2.5 px-3">Student Name</th>
                          <th className="py-2.5 px-3">Class - Sec</th>
                          <th className="py-2.5 px-3">Father&apos;s Name</th>
                          <th className="py-2.5 px-3">Mobile</th>
                          <th className="py-2.5 px-3 text-right">Outstanding</th>
                          <th className="py-2.5 px-3 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {stats.defaulterList.map((d: any) => (
                          <tr key={d.studentId} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono">{d.admissionNumber}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{d.studentName}</td>
                            <td className="py-2.5 px-3">
                              {d.className} - {d.sectionName}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">{d.fatherName}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-600">{d.mobile}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                              {formatCurrency(d.balanceAmount)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                onClick={() => setFeeModalOpen(true)}
                                className="px-2 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-[11px] font-semibold"
                              >
                                Pay
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 3. STUDENT PERSONAL DASHBOARD VIEW */}
            {role === "STUDENT" && studentData && (
              <div className="space-y-6">
                {/* Student Profile Banner */}
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-card">
                  <div className="h-28 bg-gradient-to-r from-blue-700 to-indigo-900 p-6 text-white flex items-end">
                    <span className="text-xs uppercase font-mono tracking-widest text-blue-200">
                      Student ID: {studentData.student.admissionNumber}
                    </span>
                  </div>
                  <div className="px-6 pb-6 -mt-10 flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div className="flex items-center space-x-4">
                      <div className="relative group/studentAvatar">
                        <div className="w-20 h-20 rounded-2xl bg-slate-900 text-white font-bold text-2xl flex items-center justify-center border-4 border-white shadow-md overflow-hidden">
                          {studentData.student.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={studentData.student.avatarUrl}
                              alt={studentData.student.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            studentData.student.name.slice(0, 2).toUpperCase()
                          )}
                        </div>

                        <button
                          onClick={() =>
                            setImageModal({
                              open: true,
                              title: "Update Student Photo",
                              description: "Upload a passport-size photo for student ID",
                              currentUrl: studentData.student.avatarUrl,
                              targetType: "STUDENT_AVATAR",
                              targetId: studentData.student.id,
                            })
                          }
                          className="absolute -bottom-1 -right-1 p-1.5 bg-blue-600 text-white rounded-full shadow hover:scale-110 transition-transform"
                          title="Change Photo"
                        >
                          <Camera className="w-3 h-3" />
                        </button>
                      </div>

                      <div>
                        <h2 className="text-xl font-bold text-slate-900">
                          {studentData.student.name}
                        </h2>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {studentData.classInfo.className} — {studentData.classInfo.sectionName} • Roll:{" "}
                          {studentData.classInfo.rollNumber}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-semibold px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md">
                        Session: {studentData.session.name}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Personal Fee Card */}
                <div className="p-6 bg-white rounded-xl border border-slate-200 shadow-card">
                  <h3 className="text-sm font-bold text-slate-900 mb-4">
                    My Academic Fee Obligation &amp; Payment Status
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Net Fee</div>
                      <div className="text-lg font-bold font-mono text-slate-900 mt-0.5">
                        {formatCurrency(studentData.feeSummary.netPayable)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Paid Amount</div>
                      <div className="text-lg font-bold font-mono text-emerald-600 mt-0.5">
                        {formatCurrency(studentData.feeSummary.paidAmount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Balance Due</div>
                      <div className="text-lg font-bold font-mono text-rose-600 mt-0.5">
                        {formatCurrency(studentData.feeSummary.balanceAmount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">Status</div>
                      <div className="mt-1">
                        <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs font-bold">
                          {studentData.feeSummary.status}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Receipts Available for Download */}
                <div className="p-6 bg-white rounded-xl border border-slate-200 shadow-card">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    My Payment Receipts ({studentData.payments.length})
                  </h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {studentData.payments.map((p: any) => (
                      <div key={p.id} className="py-3 flex items-center justify-between">
                        <div>
                          <div className="font-bold text-slate-900 font-mono">{p.receiptNumber}</div>
                          <div className="text-slate-500">
                            {formatDate(p.paidAt)} • via {p.paymentMethod}
                          </div>
                        </div>

                        <div className="flex items-center space-x-3">
                          <span className="font-bold font-mono text-slate-900">
                            {formatCurrency(p.amount)}
                          </span>
                          <button
                            onClick={() => setSelectedReceipt(p.receiptNumber)}
                            className="flex items-center space-x-1 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Download Receipt</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4. SUPER ADMIN DASHBOARD VIEW */}
            {role === "SUPER_ADMIN" && stats && (
              <div className="space-y-6">
                <div className="grid grid-cols-3 gap-4">
                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      Total Tenants (Schools)
                    </span>
                    <div className="text-3xl font-black text-slate-900 mt-1">
                      {stats.totalTenants}
                    </div>
                  </div>

                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      Active Subscriptions
                    </span>
                    <div className="text-3xl font-black text-emerald-600 mt-1">
                      {stats.activeSubscriptions}
                    </div>
                  </div>

                  <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      Total Users Across Platform
                    </span>
                    <div className="text-3xl font-black text-blue-600 mt-1">
                      {stats.totalUsers}
                    </div>
                  </div>
                </div>

                <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">
                    Managed SaaS Tenants
                  </h3>
                  <div className="divide-y divide-slate-100 text-xs">
                    {stats.tenants?.map((t: any) => (
                      <div key={t.id} className="py-3 flex items-center justify-between">
                        <div>
                          <div className="font-bold text-slate-900">{t.name}</div>
                          <div className="text-slate-500 font-mono">Code: {t.code} • Slug: {t.slug}</div>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-600 font-medium">
                            {t._count.students} students • {t._count.users} users
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Global Modals */}
        <FeeCollectionModal
          isOpen={feeModalOpen}
          onClose={() => setFeeModalOpen(false)}
          onSuccess={(receiptNo) => {
            fetchStats();
            setSelectedReceipt(receiptNo);
          }}
          activeSessionId={stats?.currentSession?.id}
        />

        <ReceiptModal
          receiptNumber={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />

        <StudentImportModal
          isOpen={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          onImportSuccess={fetchStats}
          activeSessionId={stats?.currentSession?.id}
        />

        <ImageUploadModal
          isOpen={imageModal.open}
          onClose={() => setImageModal({ ...imageModal, open: false })}
          title={imageModal.title}
          description={imageModal.description}
          currentImageUrl={imageModal.currentUrl}
          onImageSaved={handleImageSaved}
        />
      </div>
    </AppLayout>
  );
}
