"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  User,
  Calendar,
  Phone,
  MapPin,
  GraduationCap,
  CreditCard,
  History,
  FileText,
  Printer,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowUpRight,
  Camera,
  Bus,
  Trash2,
  Sparkles,
  Tag,
  Plus,
  Edit3,
  AlertTriangle,
} from "lucide-react";
import { StudentListItem } from "@/types";
import { formatCurrency, formatDate, ACADEMIC_MONTHS } from "@/lib/utils";
import ImageUploadModal from "@/components/common/ImageUploadModal";
import StudentFeeConfigSection from "./StudentFeeConfigSection";
import ManualChargeModal from "@/components/fees/ManualChargeModal";

interface StudentSlideOverProps {
  studentId: string | null;
  onClose: () => void;
  onOpenFeeCollection?: (studentId: string) => void;
  onOpenReceipt?: (receiptNumber: string) => void;
  onOpenTransfer?: (studentId: string) => void;
  onStudentDeleted?: () => void;
  currencySymbol?: string;
  canCollectFee?: boolean;
}

export default function StudentSlideOver({
  studentId,
  onClose,
  onOpenFeeCollection,
  onOpenReceipt,
  onOpenTransfer,
  onStudentDeleted,
  currencySymbol = "₹",
  canCollectFee = false,
}: StudentSlideOverProps) {
  const [student, setStudent] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState<"profile" | "academics" | "feeConfig" | "fees">("profile");
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [manualChargeModalOpen, setManualChargeModalOpen] = useState(false);
  const [chargeToEdit, setChargeToEdit] = useState<any | null>(null);

  const handleCancelManualCharge = async (chargeId: string, chargeTitle: string) => {
    const reason = prompt(
      `Enter a mandatory cancellation reason for "${chargeTitle}":`
    );
    if (!reason || !reason.trim()) {
      if (reason !== null) {
        alert("A cancellation reason is required to cancel a manual charge.");
      }
      return;
    }

    try {
      const res = await fetch(`/api/fees/charges/${chargeId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to cancel manual charge");
        return;
      }
      alert("Manual charge cancelled successfully");
      if (student?.id) {
        fetchStudentDetails(student.id);
      }
    } catch (e) {
      console.error("Cancel manual charge failed:", e);
      alert("Network error while cancelling manual charge");
    }
  };

  useEffect(() => {
    if (studentId) {
      fetchStudentDetails(studentId);
    } else {
      setStudent(null);
    }
  }, [studentId]);

  const fetchStudentDetails = async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/students/${id}`);
      if (res.ok) {
        const data = await res.json();
        setStudent(data.student);
      }
    } catch (err) {
      console.error("Fetch student failed:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteStudent = async () => {
    if (!student) return;
    const confirmed = confirm(
      `Are you sure you want to permanently delete student "${student.name}" (Adm No: ${student.admissionNumber})? This will delete their enrollments, fee records, and user account.`
    );
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const res = await fetch(`/api/students/${student.id}?force=true`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to delete student");
        return;
      }
      onClose();
      onStudentDeleted?.();
    } catch (e) {
      console.error("Delete student failed:", e);
      alert("Network error while deleting student");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleVoidPayment = async (paymentId: string, receiptNumber: string, amount: number) => {
    const confirmed = confirm(
      `Are you sure you want to VOID and DELETE payment receipt "${receiptNumber}" (₹${amount})? This will restore the student's unpaid fee balance and delete the receipt.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/fees/payments/${paymentId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to void payment");
        return;
      }
      alert(data.message || "Payment voided successfully");
      fetchStudentDetails(student.id);
      onStudentDeleted?.(); // triggers list refresh
    } catch (e) {
      console.error("Void payment failed:", e);
      alert("Network error while voiding payment");
    }
  };

  if (!studentId) return null;

  const currentEnrollment = student?.enrollments?.[0];
  const activeObligation = student?.obligations?.[0];

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity duration-200"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-xl bg-white shadow-2xl flex flex-col border-l border-slate-200">
          {/* Header Bar */}
          <div className="h-14 px-6 border-b border-slate-200 flex items-center justify-between bg-white z-10">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Student Master Profile
            </span>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {loading || !student ? (
            <div className="flex-1 flex items-center justify-center p-8">
              <div className="flex flex-col items-center space-y-3">
                <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs text-slate-500">Loading student details...</span>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              {/* LinkedIn-Style Profile Banner Card */}
              <div className="relative bg-gradient-to-r from-blue-700 via-blue-800 to-indigo-900 h-28 px-6 pt-4 text-white">
                <div className="text-[11px] font-medium text-blue-200 uppercase tracking-widest">
                  Admission No: {student.admissionNumber}
                </div>
              </div>

              {/* Profile Header Avatar & Identity */}
              <div className="px-6 pb-4 -mt-10 border-b border-slate-200">
                <div className="flex items-end justify-between">
                  <div className="relative group w-20 h-20 rounded-xl bg-white p-1 shadow-md">
                    {student.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={student.avatarUrl}
                        alt={student.name}
                        className="w-full h-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-slate-900 rounded-lg flex items-center justify-center text-white font-bold text-2xl uppercase">
                        {student.name.slice(0, 2)}
                      </div>
                    )}
                    <button
                      onClick={() => setShowPhotoModal(true)}
                      title="Update student photo"
                      className="absolute -bottom-1 -right-1 p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-md border-2 border-white transition-transform hover:scale-110"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </div>

                    <div className="flex items-center space-x-2">
                      {canCollectFee && (
                        <button
                          onClick={() => onOpenFeeCollection?.(student.id)}
                          className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Collect Fee</span>
                        </button>
                      )}
                      <button
                        onClick={() => onOpenTransfer?.(student.id)}
                        className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Promote / Transfer</span>
                      </button>
                      <button
                        onClick={handleDeleteStudent}
                        disabled={isDeleting}
                        className="flex items-center space-x-1 px-2.5 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                        title="Delete student permanently"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        <span>{isDeleting ? "Deleting..." : "Delete"}</span>
                      </button>
                    </div>
                </div>

                <div className="mt-3">
                  <h2 className="text-xl font-bold text-slate-900">{student.name}</h2>
                  <div className="flex items-center space-x-2 mt-1 flex-wrap gap-y-1">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                      {currentEnrollment ? `${currentEnrollment.class.name} - ${currentEnrollment.section.name}` : "Unassigned"}
                    </span>
                    <span className="text-xs text-slate-500">
                      Roll No: {currentEnrollment?.rollNumber || "—"}
                    </span>
                    <span className="text-slate-300">•</span>
                    <span className="text-xs text-slate-500">
                      Session: {currentEnrollment?.session.name || "N/A"}
                    </span>
                    {Number(student.availableCredit) > 0 && (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <Sparkles className="w-3 h-3 text-emerald-600" />
                        <span>Advance Credit: {formatCurrency(student.availableCredit, currencySymbol)}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabs Bar */}
              <div className="flex border-b border-slate-200 px-6 bg-slate-50/60">
                <button
                  onClick={() => setActiveTab("profile")}
                  className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
                    activeTab === "profile"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Personal & Demographics
                </button>
                <button
                  onClick={() => setActiveTab("academics")}
                  className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
                    activeTab === "academics"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Academic History ({student.enrollments.length})
                </button>
                <button
                  onClick={() => setActiveTab("feeConfig")}
                  className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
                    activeTab === "feeConfig"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Fee Configuration {student.feeOverrides && student.feeOverrides.length > 0 && `(${student.feeOverrides.length})`}
                </button>
                <button
                  onClick={() => setActiveTab("fees")}
                  className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors ${
                    activeTab === "fees"
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Fees & Receipts ({student.payments.length})
                </button>
              </div>

              {/* Tab Contents */}
              <div className="p-6 space-y-6">
                {/* 1. Demographics Tab */}
                {activeTab === "profile" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                        <div className="text-[11px] text-slate-500 uppercase font-semibold">Father&apos;s Name</div>
                        <div className="text-sm font-medium text-slate-800 mt-0.5">{student.fatherName}</div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                        <div className="text-[11px] text-slate-500 uppercase font-semibold">Mother&apos;s Name</div>
                        <div className="text-sm font-medium text-slate-800 mt-0.5">{student.motherName || "—"}</div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                        <div className="text-[11px] text-slate-500 uppercase font-semibold">Mobile Number</div>
                        <div className="text-sm font-mono font-medium text-slate-800 mt-0.5 flex items-center space-x-1.5">
                          <Phone className="w-3.5 h-3.5 text-blue-600" />
                          <span>{student.mobile}</span>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                        <div className="text-[11px] text-slate-500 uppercase font-semibold">Date of Birth</div>
                        <div className="text-sm font-medium text-slate-800 mt-0.5">{formatDate(student.dob)}</div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                        <div className="text-[11px] text-slate-500 uppercase font-semibold">Gender</div>
                        <div className="text-sm font-medium text-slate-800 mt-0.5">{student.gender || "—"}</div>
                      </div>

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                        <div className="text-[11px] text-slate-500 uppercase font-semibold">Admission Date</div>
                        <div className="text-sm font-medium text-slate-800 mt-0.5">{formatDate(student.admissionDate)}</div>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                      <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center space-x-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>Residential Address</span>
                      </div>
                      <div className="text-sm text-slate-800 mt-1">{student.address}</div>
                    </div>

                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                      <div className="text-[11px] text-slate-500 uppercase font-semibold flex items-center space-x-1">
                        <span>Commute &amp; Transport Mode</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-800 mt-1 flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-xs font-bold">
                          {student.commuteMethod || "SELF"}
                        </span>
                        {student.transportStop && (
                          <span className="text-xs text-slate-500 font-normal">Stop: {student.transportStop}</span>
                        )}
                        {student.transportFee > 0 && (
                          <span className="text-xs font-mono text-emerald-700 font-bold">• ₹{student.transportFee}/mo</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. Academic Enrollment History (Retained forever per database rule) */}
                {activeTab === "academics" && (
                  <div className="space-y-4">
                    <div className="text-xs text-slate-500">
                      Permanent student identity preserved across all academic years and class promotions.
                    </div>

                    <div className="space-y-3">
                      {student.enrollments.map((en: any, idx: number) => (
                        <div
                          key={en.id}
                          className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between"
                        >
                          <div className="flex items-center space-x-3">
                            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center font-bold text-sm">
                              {idx + 1}
                            </div>
                            <div>
                              <div className="text-sm font-semibold text-slate-900">
                                {en.class.name} — {en.section.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                Session: {en.session.name} • Roll No: {en.rollNumber || "—"}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              en.status === "ACTIVE"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {en.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3. Fee Configuration & Overrides */}
                {activeTab === "feeConfig" && (
                  <StudentFeeConfigSection
                    studentId={student.id}
                    sessionId={currentEnrollment?.sessionId}
                    currencySymbol={currencySymbol}
                    onFeeStructureChanged={() => fetchStudentDetails(student.id)}
                  />
                )}

                {/* 4. Fees & Payment History */}
                {activeTab === "fees" && (() => {
                  const activeObligations = (student.obligations || []).filter((o: any) => !o.isCancelled);
                  const sortedObligations = [...activeObligations].sort((a, b) => {
                    const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth) : 999;
                    const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth) : 999;
                    return idxA - idxB;
                  });

                  const manualCharges = sortedObligations.filter(
                    (o) => o.obligationType === "MANUAL_CHARGE"
                  );
                  const regularObligations = sortedObligations.filter(
                    (o) => o.obligationType !== "MANUAL_CHARGE"
                  );

                  const totalNet = sortedObligations.reduce((sum, o) => sum + (o.netPayable || 0), 0);
                  const totalPaid = sortedObligations.reduce((sum, o) => sum + (o.paidAmount || 0), 0);
                  const totalDue = sortedObligations.reduce((sum, o) => sum + (o.balanceAmount || 0), 0);

                  return (
                    <div className="space-y-5">
                      {/* Overall Session Fee Summary */}
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                          <span className="text-xs font-bold text-slate-800">
                            Fee Summary ({sortedObligations.length} Total Charges)
                          </span>
                          <div className="flex items-center space-x-2">
                            <button
                              onClick={() => {
                                setChargeToEdit(null);
                                setManualChargeModalOpen(true);
                              }}
                              className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded text-xs font-semibold shadow-2xs flex items-center space-x-1 transition-colors"
                              title="Add manual charge or one-time fee"
                            >
                              <Plus className="w-3 h-3 text-blue-600" />
                              <span>+ Add Manual Charge</span>
                            </button>
                            {canCollectFee && totalDue > 0 && (
                              <button
                                onClick={() => onOpenFeeCollection?.(student.id)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-2xs transition-colors"
                              >
                                + Collect Fee
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-center pt-2 border-t border-slate-200">
                          <div>
                            <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Net Due</div>
                            <div className="text-sm font-bold text-slate-800 font-mono">
                              {formatCurrency(totalNet, currencySymbol)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500 uppercase font-semibold">Paid So Far</div>
                            <div className="text-sm font-bold text-emerald-600 font-mono">
                              {formatCurrency(totalPaid, currencySymbol)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Outstanding</div>
                            <div className="text-sm font-bold text-rose-600 font-mono">
                              {formatCurrency(totalDue, currencySymbol)}
                            </div>
                          </div>
                          <div className="bg-emerald-50/80 rounded-lg p-1 border border-emerald-100">
                            <div className="text-[10px] text-emerald-700 uppercase font-semibold">Advance Credit</div>
                            <div className="text-sm font-bold text-emerald-700 font-mono">
                              {formatCurrency(student.availableCredit || 0, currencySymbol)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Advance Credit Ledger (if any credit exists) */}
                      {student.advanceCredits && student.advanceCredits.length > 0 && (
                        <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-200">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center space-x-1.5">
                              <Sparkles className="w-4 h-4 text-emerald-600" />
                              <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                                Advance Credit Ledger
                              </h4>
                            </div>
                            <span className="text-xs font-bold text-emerald-800 font-mono">
                              Available: {formatCurrency(student.availableCredit || 0, currencySymbol)}
                            </span>
                          </div>
                          <div className="space-y-1.5 mt-2">
                            {student.advanceCredits.map((c: any) => (
                              <div
                                key={c.id}
                                className="text-xs flex items-center justify-between p-2.5 bg-white rounded-lg border border-emerald-100 shadow-2xs"
                              >
                                <div>
                                  <div className="font-semibold text-slate-800">
                                    Credit Deposit: {formatCurrency(c.amount, currencySymbol)}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Deposited: {formatDate(c.createdAt)}
                                    {c.utilizedAmount > 0 && (
                                      <span className="ml-2 text-slate-600">
                                        • Utilized: {formatCurrency(c.utilizedAmount, currencySymbol)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      c.status === "ACTIVE"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : c.status === "EXHAUSTED"
                                        ? "bg-slate-100 text-slate-600"
                                        : "bg-rose-100 text-rose-800"
                                    }`}
                                  >
                                    {c.status}
                                  </span>
                                  <div className="text-xs font-bold font-mono text-emerald-700 mt-0.5">
                                    Bal: {formatCurrency(c.balanceAmount, currencySymbol)}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Section A: Individual Manual Charges & One-Time Fees */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center space-x-1.5">
                            <Tag className="w-3.5 h-3.5 text-blue-600" />
                            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                              Manual Charges &amp; One-Time Fees ({manualCharges.length})
                            </h4>
                          </div>
                          <button
                            onClick={() => {
                              setChargeToEdit(null);
                              setManualChargeModalOpen(true);
                            }}
                            className="text-xs text-blue-600 hover:text-blue-700 font-semibold flex items-center space-x-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Charge</span>
                          </button>
                        </div>

                        {manualCharges.length === 0 ? (
                          <div className="p-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                            No manual charges or one-time fees applied. Click &quot;Add Charge&quot; to apply examination, kit, or activity fees.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {manualCharges.map((ch: any) => (
                              <div
                                key={ch.id}
                                className="p-3 bg-white rounded-xl border border-slate-200 hover:border-blue-300 transition-colors shadow-2xs"
                              >
                                <div className="flex items-start justify-between">
                                  <div>
                                    <div className="flex items-center space-x-2">
                                      <span className="font-bold text-slate-900 text-xs">
                                        {ch.chargeTitle || ch.notes || "Manual Fee Charge"}
                                      </span>
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                        {ch.category?.name || "General"}
                                      </span>
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                                        {ch.chargeType === "ONE_TIME" ? "One-Time" : (ch.feeMonth || "Monthly")}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-1 flex items-center space-x-2">
                                      {ch.referenceNumber && (
                                        <span>Ref: #{ch.referenceNumber}</span>
                                      )}
                                      {ch.dueDate && (
                                        <span>Due: {formatDate(ch.dueDate)}</span>
                                      )}
                                      {ch.notes && (
                                        <span className="italic text-slate-600">&ldquo;{ch.notes}&rdquo;</span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center space-x-2">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        ch.status === "PAID"
                                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                          : ch.status === "PARTIAL"
                                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                                          : "bg-rose-50 text-rose-700 border border-rose-200"
                                      }`}
                                    >
                                      {ch.status}
                                    </span>

                                    {/* Action buttons on unpaid charges */}
                                    {ch.paidAmount === 0 ? (
                                      <div className="flex items-center space-x-1 pl-1 border-l border-slate-200">
                                        <button
                                          onClick={() => {
                                            setChargeToEdit(ch);
                                            setManualChargeModalOpen(true);
                                          }}
                                          title="Correct manual charge"
                                          className="p-1 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors"
                                        >
                                          <Edit3 className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          onClick={() =>
                                            handleCancelManualCharge(ch.id, ch.chargeTitle || "Manual Charge")
                                          }
                                          title="Cancel manual charge"
                                          className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 font-medium italic pl-1 border-l border-slate-200">
                                        Locked
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 font-mono">
                                  <div>
                                    Payable: <strong className="text-slate-800">{formatCurrency(ch.netPayable, currencySymbol)}</strong>
                                  </div>
                                  <div>
                                    Paid: <strong className="text-emerald-700">{formatCurrency(ch.paidAmount, currencySymbol)}</strong>
                                  </div>
                                  <div>
                                    Due: <strong className="text-rose-600">{formatCurrency(ch.balanceAmount, currencySymbol)}</strong>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Section B: Regular Month-by-Month Schedules */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                            Regular Fee Schedules ({regularObligations.length})
                          </h4>
                          <span className="text-[11px] text-slate-400">Class Structure</span>
                        </div>

                        {regularObligations.length === 0 ? (
                          <div className="p-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                            No regular fee schedules configured for this session.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {regularObligations.map((ob: any) => (
                              <div
                                key={ob.id}
                                className="p-3 bg-white rounded-xl border border-slate-200 hover:border-blue-300 transition-colors shadow-2xs"
                              >
                                <div className="flex items-center justify-between text-xs">
                                  <div className="flex items-center space-x-2">
                                    <span className="font-bold text-slate-900">
                                      {ob.feeMonth || "Annual"}
                                    </span>
                                    {Number(ob.transportAmount) > 0 && (
                                      <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                        <Bus className="w-2.5 h-2.5 text-amber-600" />
                                        <span>+ ₹{ob.transportAmount} Bus</span>
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      ob.status === "PAID"
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : ob.status === "PARTIAL"
                                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                                        : "bg-rose-50 text-rose-700 border border-rose-200"
                                    }`}
                                  >
                                    {ob.status}
                                  </span>
                                </div>

                                {ob.itemsJson && (() => {
                                  try {
                                    const items = JSON.parse(ob.itemsJson);
                                    const overrides = items.filter((it: any) => it.overrideType && it.overrideType !== "STANDARD");
                                    if (overrides.length > 0) {
                                      return (
                                        <div className="mt-1 flex flex-wrap gap-1">
                                          {overrides.map((ov: any, oIdx: number) => (
                                            <span
                                              key={oIdx}
                                              className="inline-flex items-center text-[9px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-medium"
                                            >
                                              {ov.categoryName}: {ov.overrideType === "EXEMPTION" ? "Exempt (₹0)" : `₹${ov.assessedAmount}`}
                                            </span>
                                          ))}
                                        </div>
                                      );
                                    }
                                  } catch (e) {
                                    return null;
                                  }
                                  return null;
                                })()}

                                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600 font-mono">
                                  <div>
                                    Payable: <strong className="text-slate-800">{formatCurrency(ob.netPayable, currencySymbol)}</strong>
                                  </div>
                                  <div>
                                    Paid: <strong className="text-emerald-700">{formatCurrency(ob.paidAmount, currencySymbol)}</strong>
                                  </div>
                                  <div>
                                    Due: <strong className="text-rose-600">{formatCurrency(ob.balanceAmount, currencySymbol)}</strong>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Payment Transactions & Receipts */}
                      <div>
                      <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider mb-2">
                        Payment History ({student.payments.length})
                      </h4>

                      {student.payments.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4 text-center">
                          No payments recorded yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {student.payments.map((p: any) => (
                            <div
                              key={p.id}
                              className="p-3 bg-white rounded-lg border border-slate-200 hover:border-blue-300 transition-colors flex items-center justify-between"
                            >
                              <div>
                                <div className="text-xs font-semibold text-slate-900 font-mono">
                                  {p.receiptNumber}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {formatDate(p.paidAt)} • via {p.paymentMethod}
                                </div>
                              </div>

                              <div className="flex items-center space-x-2">
                                <span className="font-bold text-sm text-slate-900 font-mono mr-1">
                                  {formatCurrency(p.amount, currencySymbol)}
                                </span>
                                <button
                                  onClick={() => onOpenReceipt?.(p.receiptNumber)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                  title="View and print official receipt"
                                >
                                  <Printer className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleVoidPayment(p.id, p.receiptNumber, p.amount)}
                                  className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                                  title="Void and delete payment receipt"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
              </div>
            </div>
          )}

          {student && (
            <>
              <ImageUploadModal
                isOpen={showPhotoModal}
                onClose={() => setShowPhotoModal(false)}
                title={`Update Photo: ${student.name}`}
                description="Upload student profile photo (PNG, JPG, WebP) or paste an image URL"
                currentImageUrl={student.avatarUrl}
                onImageSaved={async (newUrl) => {
                  await fetch(`/api/students/${student.id}`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ avatarUrl: newUrl }),
                  });
                  await fetchStudentDetails(student.id);
                  setShowPhotoModal(false);
                }}
              />

              <ManualChargeModal
                isOpen={manualChargeModalOpen}
                onClose={() => {
                  setManualChargeModalOpen(false);
                  setChargeToEdit(null);
                }}
                student={student}
                sessionId={currentEnrollment?.sessionId}
                chargeToEdit={chargeToEdit}
                currencySymbol={currencySymbol}
                onSuccess={() => {
                  fetchStudentDetails(student.id);
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
