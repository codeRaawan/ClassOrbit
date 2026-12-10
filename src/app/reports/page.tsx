"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  TrendingUp,
  Download,
  Printer,
  Calendar,
  AlertTriangle,
  CreditCard,
  DollarSign,
  PieChart as PieIcon,
  BarChart3,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";

const COLORS = ["#2563EB", "#16A34A", "#F59E0B", "#8B5CF6"];

export default function ReportsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchFinancialReports();
  }, []);

  const fetchFinancialReports = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reports/financial");
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (e) {
      console.error("Fetch financial reports error:", e);
    } finally {
      setLoading(false);
    }
  };

  const summary = data?.summary;
  const paymentMethods = data?.paymentMethods || [];
  const monthlyTrends = data?.monthlyTrends || [];
  const defaulters = data?.defaulters || [];

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Financial Reports &amp; Analytics
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Live institutional accounting metrics, revenue realization, collection methods, and defaulters
            </p>
          </div>

          <button
            onClick={() => window.print()}
            className="no-print flex items-center space-x-1.5 px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs self-start md:self-auto"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print Financial Statement</span>
          </button>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Aggregating live ledger records...</span>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Top Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Expected Gross Revenue
                </span>
                <div className="text-2xl font-black text-slate-900 font-mono mt-1">
                  {formatCurrency(summary.totalExpected)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  Across {summary.totalStudentsWithObligations} enrolled students
                </div>
              </div>

              <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Realized Collection
                </span>
                <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
                  {formatCurrency(summary.totalCollected)}
                </div>
                <div className="text-[11px] text-emerald-600 font-medium mt-1">
                  {summary.collectionRate}% collection rate
                </div>
              </div>

              <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Total Outstanding Balance
                </span>
                <div className="text-2xl font-black text-rose-600 font-mono mt-1">
                  {formatCurrency(summary.totalPending)}
                </div>
                <div className="text-[11px] text-rose-600 font-medium mt-1">
                  {defaulters.length} accounts with due balance
                </div>
              </div>

              <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card">
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Paid In Full Ratio
                </span>
                <div className="text-2xl font-black text-blue-700 mt-1">
                  {summary.paidInFullCount} / {summary.totalStudentsWithObligations}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {summary.partialCount} partial • {summary.unpaidCount} unpaid
                </div>
              </div>
            </div>

            {/* Charts Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Monthly Collections Trend */}
              <div className="lg:col-span-2 p-5 bg-white rounded-xl border border-slate-200 shadow-card space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Collection Timeline
                    </h3>
                    <p className="text-xs text-slate-500">Realized monthly cashflow</p>
                  </div>
                  <BarChart3 className="w-5 h-5 text-slate-400" />
                </div>

                <div className="h-64 w-full">
                  {monthlyTrends.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyTrends}>
                        <XAxis dataKey="month" stroke="#64748B" fontSize={12} tickLine={false} />
                        <YAxis stroke="#64748B" fontSize={12} tickLine={false} />
                        <Tooltip
                          formatter={(value: any) => [formatCurrency(Number(value)), "Collected"]}
                          contentStyle={{
                            backgroundColor: "#1E293B",
                            color: "#fff",
                            borderRadius: "8px",
                            fontSize: "12px",
                          }}
                        />
                        <Bar dataKey="collected" fill="#2563EB" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No monthly trend records available yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Payment Methods Breakdown */}
              <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Payment Channels
                    </h3>
                    <p className="text-xs text-slate-500">Method distribution</p>
                  </div>
                  <PieIcon className="w-5 h-5 text-slate-400" />
                </div>

                <div className="space-y-3 pt-2">
                  {paymentMethods.map((pm: any, i: number) => {
                    const total = summary.totalCollected || 1;
                    const pct = Math.round((pm.amount / total) * 100);
                    return (
                      <div key={pm.method} className="space-y-1">
                        <div className="flex justify-between text-xs font-medium">
                          <span className="text-slate-700">{pm.method.replace("_", " ")}</span>
                          <span className="font-mono text-slate-900 font-bold">
                            {formatCurrency(pm.amount)} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div
                            className="h-2 rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: COLORS[i % COLORS.length],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Defaulter Roster */}
            <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-card space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Defaulters List ({defaulters.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Students with outstanding dues in the active academic session
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Adm No</th>
                      <th className="py-2.5 px-3">Student Name</th>
                      <th className="py-2.5 px-3">Class - Sec</th>
                      <th className="py-2.5 px-3">Parent / Guardian</th>
                      <th className="py-2.5 px-3">Contact</th>
                      <th className="py-2.5 px-3 text-right">Net Fee</th>
                      <th className="py-2.5 px-3 text-right">Paid</th>
                      <th className="py-2.5 px-3 text-right">Outstanding Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {defaulters.map((d: any) => (
                      <tr key={d.obligationId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-blue-700">{d.admissionNumber}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">{d.studentName}</td>
                        <td className="py-2.5 px-3">
                          {d.className} - {d.sectionName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{d.fatherName}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">{d.mobile}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                          {formatCurrency(d.netPayable)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                          {formatCurrency(d.paidAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                          {formatCurrency(d.balanceAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
