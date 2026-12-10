"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  CreditCard,
  Plus,
  Printer,
  Download,
  Search,
  Filter,
  Receipt as ReceiptIcon,
  CheckCircle,
  Tag,
  Trash2,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import FeeCollectionModal from "@/components/fees/FeeCollectionModal";
import FeeWaiverModal from "@/components/fees/FeeWaiverModal";
import ReceiptModal from "@/components/fees/ReceiptModal";

export default function PaymentsPage() {
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [userRole, setUserRole] = useState<string>("");
  const [feeModalOpen, setFeeModalOpen] = useState(false);
  const [waiverModalOpen, setWaiverModalOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<string | null>(null);

  useEffect(() => {
    fetchPayments();
    fetchUserRole();
  }, []);

  const fetchUserRole = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const json = await res.json();
        setUserRole(json.user?.role || "");
      }
    } catch {}
  };

  const fetchPayments = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/fees/payments?limit=100");
      if (res.ok) {
        const json = await res.json();
        setPayments(json.payments || []);
      }
    } catch (e) {
      console.error("Fetch payments error:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleVoidPayment = async (p: any) => {
    const confirmed = confirm(
      `Are you sure you want to VOID and DELETE payment receipt "${p.receiptNumber}" (₹${p.amount}) for ${p.student.name}? This will restore the student's unpaid fee balance and delete the receipt record.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/fees/payments/${p.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to void payment");
        return;
      }
      alert(data.message || "Payment voided successfully");
      fetchPayments();
    } catch (e) {
      console.error("Void payment failed:", e);
      alert("Network error while voiding payment");
    }
  };

  const filteredPayments = payments.filter((p) => {
    const s = search.toLowerCase();
    return (
      p.receiptNumber.toLowerCase().includes(s) ||
      p.student.name.toLowerCase().includes(s) ||
      p.student.admissionNumber.toLowerCase().includes(s) ||
      p.paymentMethod.toLowerCase().includes(s)
    );
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Payments &amp; Fee Receipts
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Confirmed institutional financial transactions, immutable receipt logs and audit trail
            </p>
          </div>

          <div className="flex items-center space-x-2 self-start md:self-auto">
            {(userRole === "ACCOUNTANT" || userRole === "PRINCIPAL" || userRole === "SUPER_ADMIN") && (
              <button
                onClick={() => setWaiverModalOpen(true)}
                className="flex items-center space-x-1.5 px-3.5 py-2 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 rounded-lg text-xs font-semibold shadow-xs transition-colors"
              >
                <Tag className="w-4 h-4" />
                <span>Waive Fee / Concession</span>
              </button>
            )}

            {(userRole === "ACCOUNTANT" || userRole === "PRINCIPAL" || userRole === "SUPER_ADMIN") && (
              <button
                onClick={() => setFeeModalOpen(true)}
                className="flex items-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
              >
                <CreditCard className="w-4 h-4" />
                <span>Collect New Payment</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex items-center space-x-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by receipt number, student name, admission no, or method..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>

          <span className="text-xs text-slate-400 font-mono">
            {filteredPayments.length} transactions
          </span>
        </div>

        {/* Table */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Loading confirmed transactions...</span>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Receipt No</th>
                    <th className="py-3 px-4">Student Details</th>
                    <th className="py-3 px-4">Fee Month</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Payment Method</th>
                    <th className="py-3 px-4">Amount Paid</th>
                    <th className="py-3 px-4">Collected By</th>
                    <th className="py-3 px-4 text-center">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredPayments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-12 text-slate-400">
                        No transactions found matching active search.
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-blue-700">
                          {p.receiptNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{p.student.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {p.student.admissionNumber} • {p.student.enrollments?.[0]?.class.name || "Class"}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            {p.feeMonth || "Current"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {formatDate(p.paidAt)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-800">
                            {p.paymentMethod}
                          </span>
                          {p.transactionRef && (
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              {p.transactionRef}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-black text-sm text-slate-900">
                          {formatCurrency(p.amount)}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {p.collectedBy.name}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center space-x-1.5">
                            <button
                              onClick={() => setSelectedReceipt(p.receiptNumber)}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded text-xs font-semibold transition-colors"
                              title="Print official receipt"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print</span>
                            </button>
                            {(userRole === "ACCOUNTANT" || userRole === "PRINCIPAL" || userRole === "SUPER_ADMIN") && (
                              <button
                                onClick={() => handleVoidPayment(p)}
                                className="inline-flex items-center space-x-1 px-2 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded text-xs font-semibold transition-colors"
                                title="Void and delete payment receipt"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Void</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Global Modals */}
        <FeeCollectionModal
          isOpen={feeModalOpen}
          onClose={() => setFeeModalOpen(false)}
          onSuccess={(rNo) => {
            fetchPayments();
            setSelectedReceipt(rNo);
          }}
        />

        <FeeWaiverModal
          isOpen={waiverModalOpen}
          onClose={() => setWaiverModalOpen(false)}
          onSuccess={() => {
            fetchPayments();
          }}
        />

        <ReceiptModal
          receiptNumber={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      </div>
    </AppLayout>
  );
}
