"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  CreditCard,
  Check,
  AlertCircle,
  Receipt,
  User,
  Bus,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  Lock,
  ArrowRight,
  Info,
  ChevronRight,
  Layers,
  Settings2,
} from "lucide-react";
import { formatCurrency, ACADEMIC_MONTHS } from "@/lib/utils";

interface FeeCollectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (receiptNumber: string) => void;
  preselectedStudentId?: string | null;
  activeSessionId?: string;
  currencySymbol?: string;
}

export default function FeeCollectionModal({
  isOpen,
  onClose,
  onSuccess,
  preselectedStudentId,
  activeSessionId,
  currencySymbol = "₹",
}: FeeCollectionModalProps) {
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [allObligations, setAllObligations] = useState<any[]>([]);
  const [availableCredit, setAvailableCredit] = useState<number>(0);

  // Form Inputs
  const [amount, setAmount] = useState<string>("");
  const [receiptNumber, setReceiptNumber] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<string>("CASH");
  const [transactionRef, setTransactionRef] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  // Allocation Configuration
  const [allocationMode, setAllocationMode] = useState<"AUTO" | "MANUAL">("AUTO");
  const [manualAllocations, setManualAllocations] = useState<Record<string, string>>({});

  // Credit Usage Configuration
  const [useCredit, setUseCredit] = useState<boolean>(false);
  const [creditAmountToApply, setCreditAmountToApply] = useState<string>("");

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [loadingObligations, setLoadingObligations] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (preselectedStudentId) {
        setSelectedStudentId(preselectedStudentId);
        fetchStudentDetails(preselectedStudentId);
        loadObligations(preselectedStudentId);
      } else {
        fetchStudentsList();
      }
    } else {
      setSelectedStudentId("");
      setSelectedStudent(null);
      setAllObligations([]);
      setAvailableCredit(0);
      setAmount("");
      setReceiptNumber("");
      setTransactionRef("");
      setNotes("");
      setAllocationMode("AUTO");
      setManualAllocations({});
      setUseCredit(false);
      setCreditAmountToApply("");
      setErrorMsg(null);
    }
  }, [isOpen, preselectedStudentId]);

  const fetchStudentsList = async () => {
    try {
      const res = await fetch(`/api/students?limit=250&sessionId=${activeSessionId || ""}`);
      if (res.ok) {
        const data = await res.json();
        setStudents(data.data || []);
      }
    } catch (e) {
      console.error("Fetch students error:", e);
    }
  };

  const fetchStudentDetails = async (id: string) => {
    try {
      const res = await fetch(`/api/students/${id}`);
      if (res.ok) {
        const data = await res.json();
        if (data.student) {
          const s = data.student;
          setSelectedStudent({
            ...s,
            enrollment: s.enrollments?.[0]
              ? {
                  className: s.enrollments[0].class?.name,
                  sectionName: s.enrollments[0].section?.name,
                  rollNumber: s.enrollments[0].rollNumber,
                }
              : null,
          });
        }
      }
    } catch (e) {
      console.error("Fetch student details error:", e);
    }
  };

  const loadObligations = async (studentId: string) => {
    setLoadingObligations(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/fees/obligations?studentId=${studentId}&sessionId=${activeSessionId || ""}`
      );
      if (res.ok) {
        const data = await res.json();
        const obs: any[] = data.obligations || [];

        // Sort obligations by academic calendar order (April -> March)
        obs.sort((a, b) => {
          const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth) : 999;
          const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth) : 999;
          return idxA - idxB;
        });

        setAllObligations(obs);
        const credit = Number(data.availableCredit) || 0;
        setAvailableCredit(credit);

        // Prepopulate total outstanding into amount input for convenience
        const unpaidTotal = obs.reduce((sum, o) => sum + (o.balanceAmount || 0), 0);
        if (unpaidTotal > 0) {
          setAmount(String(unpaidTotal));
        } else {
          setAmount("");
        }

        // Initialize manual allocations map
        const initManual: Record<string, string> = {};
        obs.forEach((o) => {
          if (o.balanceAmount > 0) {
            initManual[o.id] = "";
          }
        });
        setManualAllocations(initManual);
      }
    } catch (e) {
      console.error("Load obligation error:", e);
    } finally {
      setLoadingObligations(false);
    }
  };

  const handleStudentSelect = (sId: string) => {
    setSelectedStudentId(sId);
    const stud = students.find((s) => s.id === sId) || null;
    setSelectedStudent(stud);

    if (sId) {
      loadObligations(sId);
    } else {
      setAllObligations([]);
      setAvailableCredit(0);
      setAmount("");
      setManualAllocations({});
    }
  };

  // Calculations for Dues and Balances
  const unpaidObligations = allObligations.filter((o) => o.balanceAmount > 0);
  const totalOutstanding = unpaidObligations.reduce((sum, o) => sum + (o.balanceAmount || 0), 0);

  const numCashReceived = Math.max(0, Number(amount) || 0);
  const numCreditToApply = useCredit
    ? Math.min(availableCredit, Math.max(0, Number(creditAmountToApply) || 0))
    : 0;

  // Manual Allocation calculations
  const totalManuallyAllocated = Object.entries(manualAllocations).reduce(
    (sum, [obId, val]) => {
      const num = Number(val) || 0;
      return sum + num;
    },
    0
  );

  // Distribution Simulation for Real-Time Allocation Preview
  interface PreviewItem {
    id: string;
    month: string;
    originalBalance: number;
    allocatedCredit: number;
    allocatedCash: number;
    remainingBalance: number;
  }

  let previewItems: PreviewItem[] = [];
  let advanceCreditRetained = 0;
  let remainingTotalOutstanding = 0;

  if (allocationMode === "AUTO") {
    let remCredit = numCreditToApply;
    let remCash = numCashReceived;

    previewItems = unpaidObligations.map((ob) => {
      const fromCredit = Math.min(remCredit, ob.balanceAmount);
      remCredit -= fromCredit;

      const afterCredit = ob.balanceAmount - fromCredit;
      const fromCash = Math.min(remCash, afterCredit);
      remCash -= fromCash;

      const remBalance = afterCredit - fromCash;

      return {
        id: ob.id,
        month: ob.feeMonth || "Annual/General",
        originalBalance: ob.balanceAmount,
        allocatedCredit: fromCredit,
        allocatedCash: fromCash,
        remainingBalance: remBalance,
      };
    });

    advanceCreditRetained = remCash; // Excess cash becomes advance credit
    remainingTotalOutstanding = previewItems.reduce((s, it) => s + it.remainingBalance, 0);
  } else {
    // Manual Mode Simulation
    let remCredit = numCreditToApply;
    previewItems = unpaidObligations.map((ob) => {
      const manualAmt = Math.max(0, Number(manualAllocations[ob.id]) || 0);
      const fromCredit = Math.min(remCredit, manualAmt);
      remCredit -= fromCredit;
      const fromCash = manualAmt - fromCredit;
      const remBalance = Math.max(0, ob.balanceAmount - manualAmt);

      return {
        id: ob.id,
        month: ob.feeMonth || "Annual/General",
        originalBalance: ob.balanceAmount,
        allocatedCredit: fromCredit,
        allocatedCash: fromCash,
        remainingBalance: remBalance,
      };
    });

    const totalCashUsedForObligations = previewItems.reduce((s, it) => s + it.allocatedCash, 0);
    advanceCreditRetained = Math.max(0, numCashReceived - totalCashUsedForObligations);
    remainingTotalOutstanding = previewItems.reduce((s, it) => s + it.remainingBalance, 0);
  }

  const handleManualAllocationChange = (obId: string, val: string) => {
    setManualAllocations((prev) => ({
      ...prev,
      [obId]: val,
    }));
  };

  const handleSetMaxForMonth = (obId: string, balance: number) => {
    setManualAllocations((prev) => ({
      ...prev,
      [obId]: String(balance),
    }));
  };

  const handleClearMonth = (obId: string) => {
    setManualAllocations((prev) => ({
      ...prev,
      [obId]: "",
    }));
  };

  const handleToggleUseCredit = (checked: boolean) => {
    setUseCredit(checked);
    if (checked && (!creditAmountToApply || Number(creditAmountToApply) <= 0)) {
      // Default to applying available credit up to total outstanding
      setCreditAmountToApply(String(Math.min(availableCredit, totalOutstanding)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    if (numCashReceived <= 0 && numCreditToApply <= 0) {
      setErrorMsg("Please enter a payment amount or select available credit to apply.");
      setSubmitting(false);
      return;
    }

    if (numCashReceived > 0 && !receiptNumber.trim()) {
      setErrorMsg("Receipt Number is mandatory. Please enter the physical receipt book serial number.");
      setSubmitting(false);
      return;
    }

    if (allocationMode === "MANUAL") {
      if (totalManuallyAllocated <= 0 && advanceCreditRetained <= 0) {
        setErrorMsg("Please allocate payment amounts to at least one outstanding month.");
        setSubmitting(false);
        return;
      }

      // Check if manual allocation exceeds available funds
      if (totalManuallyAllocated > numCashReceived + numCreditToApply) {
        setErrorMsg(
          `Allocated amount (${formatCurrency(totalManuallyAllocated, currencySymbol)}) exceeds total funds available (${formatCurrency(numCashReceived + numCreditToApply, currencySymbol)}).`
        );
        setSubmitting(false);
        return;
      }

      // Check per-obligation overflow
      for (const ob of unpaidObligations) {
        const allocated = Number(manualAllocations[ob.id]) || 0;
        if (allocated > ob.balanceAmount) {
          setErrorMsg(
            `Month ${ob.feeMonth}: Allocated amount (${formatCurrency(allocated, currencySymbol)}) cannot exceed balance due of ${formatCurrency(ob.balanceAmount, currencySymbol)}.`
          );
          setSubmitting(false);
          return;
        }
      }
    }

    try {
      let body: any = {
        studentId: selectedStudentId,
        sessionId: activeSessionId,
        receiptNumber: receiptNumber.trim(),
        amount: numCashReceived,
        paymentMethod,
        transactionRef: transactionRef || undefined,
        notes: notes || undefined,
        applyCreditAmount: numCreditToApply,
      };

      if (allocationMode === "AUTO") {
        body.autoAllocate = true;
      } else {
        body.autoAllocate = false;
        body.allocations = Object.entries(manualAllocations)
          .map(([obligationId, val]) => ({
            obligationId,
            amount: Number(val) || 0,
          }))
          .filter((a) => a.amount > 0);
      }

      const res = await fetch("/api/fees/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Payment recording failed");
      }

      onSuccess(data.receiptNumber || receiptNumber.trim());
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  const isTransportStudent =
    selectedStudent?.commuteMethod &&
    selectedStudent.commuteMethod !== "SELF" &&
    Number(selectedStudent.transportFee) > 0;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shadow-2xs">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Collect Monthly Fee &amp; Advance Allocation
              </h3>
              <p className="text-xs text-slate-500">
                Lump-sum multi-month distribution, advance credit ledger &amp; mandatory receipt serial
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center space-x-2 flex-shrink-0">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* 1. Student Identification: Locked Profile Card if preselected, or dropdown */}
          {preselectedStudentId ? (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center space-x-1">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>Student Master Profile (Locked)</span>
                </span>
                {selectedStudent?.admissionDate && (
                  <span className="text-[11px] text-slate-400">
                    Admitted:{" "}
                    {new Date(selectedStudent.admissionDate).toLocaleDateString("en-IN", {
                      month: "short",
                      year: "numeric",
                      day: "numeric",
                    })}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {selectedStudent?.name || "Loading student profile..."}
                  </div>
                  <div className="text-xs text-slate-600 font-mono mt-0.5">
                    Admission No: <strong>{selectedStudent?.admissionNumber || "—"}</strong>
                    {selectedStudent?.enrollment?.className && (
                      <span className="ml-2">
                        • {selectedStudent.enrollment.className}{" "}
                        {selectedStudent.enrollment.sectionName || ""}
                        {selectedStudent.enrollment.rollNumber && ` (Roll: ${selectedStudent.enrollment.rollNumber})`}
                      </span>
                    )}
                  </div>
                </div>

                {isTransportStudent ? (
                  <span className="px-2.5 py-1 bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold rounded-lg flex items-center space-x-1.5">
                    <Bus className="w-3.5 h-3.5 text-amber-700" />
                    <span>
                      {selectedStudent.commuteMethod.replace("_", " ")}: ₹
                      {selectedStudent.transportFee}/mo
                    </span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 bg-slate-200/80 text-slate-700 text-[11px] font-semibold rounded-md">
                    Self / Walking
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Student *
              </label>
              <select
                required
                value={selectedStudentId}
                onChange={(e) => handleStudentSelect(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white font-medium"
              >
                <option value="">-- Choose Student by Name / Admission No --</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admissionNumber}) — {s.enrollment?.className || "No Class"}{" "}
                    {s.enrollment?.sectionName || ""}
                    {s.commuteMethod && s.commuteMethod !== "SELF"
                      ? ` • [${s.commuteMethod.replace("_", " ")}: ₹${s.transportFee}/mo]`
                      : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 2. Outstanding Balance & Available Advance Credit Summary */}
          {selectedStudentId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Total Outstanding Card */}
              <div className="p-3 bg-rose-50/70 border border-rose-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-rose-700 tracking-wider block">
                    Current Outstanding Dues
                  </span>
                  <span className="text-base font-bold font-mono text-rose-900">
                    {formatCurrency(totalOutstanding, currencySymbol)}
                  </span>
                  <span className="text-[11px] text-rose-600 block">
                    {unpaidObligations.length} unpaid / partial billing month(s)
                  </span>
                </div>
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                  <Clock className="w-4 h-4" />
                </div>
              </div>

              {/* Advance Credit Ledger Card */}
              <div
                className={`p-3 rounded-xl border flex items-center justify-between transition-colors ${
                  availableCredit > 0
                    ? "bg-emerald-50/70 border-emerald-200"
                    : "bg-slate-50 border-slate-200 text-slate-400"
                }`}
              >
                <div>
                  <span
                    className={`text-[10px] uppercase font-bold tracking-wider block ${
                      availableCredit > 0 ? "text-emerald-700" : "text-slate-500"
                    }`}
                  >
                    Available Advance Credit
                  </span>
                  <span
                    className={`text-base font-bold font-mono ${
                      availableCredit > 0 ? "text-emerald-900" : "text-slate-600"
                    }`}
                  >
                    {formatCurrency(availableCredit, currencySymbol)}
                  </span>
                  <span
                    className={`text-[11px] block ${
                      availableCredit > 0 ? "text-emerald-600" : "text-slate-400"
                    }`}
                  >
                    {availableCredit > 0
                      ? "Ready to apply towards dues"
                      : "No unused advance credit"}
                  </span>
                </div>
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
                    availableCredit > 0
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200/60 text-slate-400"
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </div>
              </div>
            </div>
          )}

          {/* 3. Apply Available Credit Option (if credit > 0 and outstanding > 0) */}
          {selectedStudentId && availableCredit > 0 && totalOutstanding > 0 && (
            <div className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCredit}
                    onChange={(e) => handleToggleUseCredit(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                  />
                  <span className="text-xs font-bold text-emerald-950">
                    Apply student advance credit towards outstanding fees
                  </span>
                </label>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  Max: {formatCurrency(Math.min(availableCredit, totalOutstanding), currencySymbol)}
                </span>
              </div>

              {useCredit && (
                <div className="flex items-center space-x-2 pt-1.5 border-t border-emerald-100">
                  <span className="text-xs text-slate-600 font-medium">Credit Amount to Apply:</span>
                  <div className="relative w-36">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">
                      {currencySymbol}
                    </span>
                    <input
                      type="number"
                      step="any"
                      max={Math.min(availableCredit, totalOutstanding)}
                      min={0}
                      value={creditAmountToApply}
                      onChange={(e) => setCreditAmountToApply(e.target.value)}
                      className="w-full text-xs pl-6 pr-2 py-1.5 border border-emerald-300 rounded-lg focus:outline-none focus:border-emerald-500 font-mono font-bold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCreditAmountToApply(
                        String(Math.min(availableCredit, totalOutstanding))
                      )
                    }
                    className="text-[11px] px-2 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded font-semibold transition-colors"
                  >
                    Apply Max
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 4. Payment Amount & Receipt Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Receipt Number (Mandatory) *
              </label>
              <input
                type="text"
                required={numCashReceived > 0}
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                placeholder="e.g. 1042 or RCP-202"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono font-bold"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">
                Physical paper receipt book serial number
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Total Amount Received ({currencySymbol}) *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                  {currencySymbol}
                </span>
                <input
                  type="number"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono font-bold text-slate-900"
                />
              </div>
              <div className="flex items-center space-x-2 mt-1">
                <button
                  type="button"
                  onClick={() => setAmount(String(totalOutstanding))}
                  className="text-[10px] text-blue-600 hover:underline font-semibold"
                >
                  Pay Full Dues ({formatCurrency(totalOutstanding, currencySymbol)})
                </button>
                {unpaidObligations.length > 1 && (
                  <>
                    <span className="text-slate-300">•</span>
                    <button
                      type="button"
                      onClick={() => setAmount(String(unpaidObligations[0]?.balanceAmount || 0))}
                      className="text-[10px] text-blue-600 hover:underline font-semibold"
                    >
                      Pay 1st Month ({formatCurrency(unpaidObligations[0]?.balanceAmount || 0, currencySymbol)})
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 5. Allocation Strategy Selector (Auto vs Manual) */}
          {selectedStudentId && unpaidObligations.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>Payment Allocation Method</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  {allocationMode === "AUTO"
                    ? "Automatic oldest-due-first waterfall"
                    : "Custom allocation per billing month"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAllocationMode("AUTO")}
                  className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
                    allocationMode === "AUTO"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>Auto-Allocate (Oldest Due First)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAllocationMode("MANUAL")}
                  className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1.5 ${
                    allocationMode === "MANUAL"
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5 text-slate-600" />
                  <span>Manual Allocation by Month</span>
                </button>
              </div>
            </div>
          )}

          {/* 6. Manual Allocation Inputs (Only shown if MANUAL mode selected) */}
          {selectedStudentId && allocationMode === "MANUAL" && unpaidObligations.length > 0 && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  Distribute Payment Across Due Months
                </span>
                <span className="font-mono text-slate-500 text-[11px]">
                  Total Allocated:{" "}
                  <strong className="text-blue-700 font-bold">
                    {formatCurrency(totalManuallyAllocated, currencySymbol)}
                  </strong>{" "}
                  / {formatCurrency(numCashReceived + numCreditToApply, currencySymbol)}
                </span>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {unpaidObligations.map((ob) => {
                  const val = manualAllocations[ob.id] || "";
                  return (
                    <div
                      key={ob.id}
                      className="p-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{ob.feeMonth}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Outstanding:{" "}
                          <strong className="text-rose-600 font-semibold">
                            {formatCurrency(ob.balanceAmount, currencySymbol)}
                          </strong>
                          {Number(ob.transportAmount) > 0 && (
                            <span className="ml-1 text-amber-700">
                              (Bus: +₹{ob.transportAmount})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <div className="relative w-28">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                            {currencySymbol}
                          </span>
                          <input
                            type="number"
                            step="any"
                            value={val}
                            max={ob.balanceAmount}
                            min={0}
                            placeholder="0"
                            onChange={(e) =>
                              handleManualAllocationChange(ob.id, e.target.value)
                            }
                            className="w-full text-xs pl-6 pr-2 py-1 border border-slate-300 rounded focus:outline-none focus:border-blue-500 font-mono font-bold"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSetMaxForMonth(ob.id, ob.balanceAmount)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-semibold"
                        >
                          Full
                        </button>
                        {val && (
                          <button
                            type="button"
                            onClick={() => handleClearMonth(ob.id)}
                            className="px-1.5 py-1 text-rose-500 hover:text-rose-700 text-[10px] font-semibold"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 7. Real-Time Allocation Preview Card */}
          {selectedStudentId && (numCashReceived > 0 || numCreditToApply > 0) && (
            <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-blue-950 flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-700" />
                  <span>Allocation Distribution Preview</span>
                </span>
                <span className="text-[11px] font-mono text-blue-800">
                  Total Settlement:{" "}
                  <strong>{formatCurrency(numCashReceived + numCreditToApply, currencySymbol)}</strong>
                </span>
              </div>

              {/* Month-by-Month Allocation Table */}
              {previewItems.length > 0 ? (
                <div className="overflow-hidden border border-blue-200/80 rounded-lg bg-white">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-blue-100/50 text-[11px] text-blue-900 border-b border-blue-200 font-semibold">
                        <th className="py-1.5 px-3">Billing Month</th>
                        <th className="py-1.5 px-2 text-right">Due Before</th>
                        {numCreditToApply > 0 && (
                          <th className="py-1.5 px-2 text-right text-emerald-800">From Credit</th>
                        )}
                        <th className="py-1.5 px-2 text-right text-blue-800">From Cash</th>
                        <th className="py-1.5 px-3 text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                      {previewItems.map((it) => (
                        <tr key={it.id} className="hover:bg-slate-50">
                          <td className="py-1.5 px-3 font-sans font-bold text-slate-800">
                            {it.month}
                          </td>
                          <td className="py-1.5 px-2 text-right text-slate-600">
                            {formatCurrency(it.originalBalance, currencySymbol)}
                          </td>
                          {numCreditToApply > 0 && (
                            <td className="py-1.5 px-2 text-right text-emerald-700 font-semibold">
                              {it.allocatedCredit > 0
                                ? `+${formatCurrency(it.allocatedCredit, currencySymbol)}`
                                : "—"}
                            </td>
                          )}
                          <td className="py-1.5 px-2 text-right text-blue-700 font-semibold">
                            {it.allocatedCash > 0
                              ? `+${formatCurrency(it.allocatedCash, currencySymbol)}`
                              : "—"}
                          </td>
                          <td className="py-1.5 px-3 text-right font-bold">
                            {it.remainingBalance === 0 ? (
                              <span className="text-emerald-600">Paid ✓</span>
                            ) : (
                              <span className="text-rose-600">
                                {formatCurrency(it.remainingBalance, currencySymbol)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic p-2 bg-white rounded border border-blue-100">
                  No unpaid fee obligations exist. Entire amount will be saved as Advance Credit.
                </div>
              )}

              {/* Excess Amount Banner: Advance Credit to be Retained */}
              {advanceCreditRetained > 0 && (
                <div className="p-2.5 bg-emerald-100/70 border border-emerald-300 rounded-lg flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2 text-emerald-950 font-semibold">
                    <Sparkles className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                    <span>
                      Advance Credit Retained:{" "}
                      <strong className="font-mono text-emerald-900 font-bold">
                        {formatCurrency(advanceCreditRetained, currencySymbol)}
                      </strong>
                    </span>
                  </div>
                  <span className="text-[10px] text-emerald-800">
                    Deposited into student credit ledger for future months
                  </span>
                </div>
              )}

              {/* Net Balance After Collection */}
              <div className="flex items-center justify-between pt-1 border-t border-blue-200/80 text-xs">
                <span className="text-slate-600 font-medium">
                  Net Remaining Outstanding After Payment:
                </span>
                <span className="font-mono font-bold text-rose-700 text-sm">
                  {formatCurrency(remainingTotalOutstanding, currencySymbol)}
                </span>
              </div>
            </div>
          )}

          {/* 8. Payment Method */}
          {numCashReceived > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Payment Method *
              </label>
              <div className="grid grid-cols-4 gap-2">
                {["CASH", "UPI", "BANK_TRANSFER", "CHEQUE"].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`py-2 px-1 text-center rounded-lg text-xs font-semibold border transition-all ${
                      paymentMethod === m
                        ? "border-blue-600 bg-blue-50 text-blue-700 shadow-2xs"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {m.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 9. Reference / Cheque / UTR */}
          {numCashReceived > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reference / Cheque / UTR Number
                </label>
                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="e.g. UPI/492819284792 or CHQ-928172"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Lump-sum payment by father"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                !selectedStudentId ||
                (numCashReceived <= 0 && numCreditToApply <= 0) ||
                (numCashReceived > 0 && !receiptNumber.trim())
              }
              className="flex items-center space-x-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? "Processing Transaction..."
                  : numCashReceived > 0
                  ? `Confirm & Issue Receipt (${formatCurrency(numCashReceived, currencySymbol)})`
                  : `Apply Advance Credit (${formatCurrency(numCreditToApply, currencySymbol)})`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
