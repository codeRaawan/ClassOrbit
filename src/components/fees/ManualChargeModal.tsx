"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Sparkles,
  Tag,
  FileText,
  Clock,
  ArrowRight,
  ShieldCheck,
  Receipt,
  Edit3,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface ManualChargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    availableCredit?: number;
    enrollments?: any[];
  } | null;
  sessionId?: string;
  chargeToEdit?: any | null; // If passed, modal is in correction mode
  onSuccess: () => void;
  currencySymbol?: string;
}

const COMMON_CHARGE_PRESETS = [
  "Annual Examination Fee",
  "ID Card Replacement",
  "Library Late Fee",
  "Annual Sports Uniform & Kit",
  "Books & Stationery Pack",
  "Science & Robotics Workshop Fee",
  "School Picnic & Field Trip",
  "Late Admission Surcharge",
  "Miscellaneous School Charge",
];

export default function ManualChargeModal({
  isOpen,
  onClose,
  student,
  sessionId,
  chargeToEdit = null,
  onSuccess,
  currencySymbol = "₹",
}: ManualChargeModalProps) {
  const [categories, setCategories] = useState<any[]>([]);
  const [step, setStep] = useState<"form" | "preview">("form");

  // Form Fields
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [chargeType, setChargeType] = useState<"ONE_TIME" | "RECURRING">("ONE_TIME");
  const [feeMonth, setFeeMonth] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchCategories();
      if (chargeToEdit) {
        setTitle(chargeToEdit.chargeTitle || "");
        setCategoryId(chargeToEdit.categoryId || "");
        setAmount(String(chargeToEdit.baseAmount || ""));
        setChargeType(chargeToEdit.chargeType === "RECURRING" ? "RECURRING" : "ONE_TIME");
        setFeeMonth(chargeToEdit.feeMonth || "");
        setDueDate(chargeToEdit.dueDate ? chargeToEdit.dueDate.split("T")[0] : "");
        setDescription(chargeToEdit.notes || "");
        setReferenceNumber(chargeToEdit.referenceNumber || "");
        setCorrectionReason("");
      } else {
        resetForm();
      }
      setStep("form");
      setErrorMsg(null);
    }
  }, [isOpen, chargeToEdit]);

  const resetForm = () => {
    setTitle("");
    setCategoryId("");
    setAmount("");
    setChargeType("ONE_TIME");

    // Default feeMonth: Current month
    const curMonthName = new Date().toLocaleDateString("en-IN", { month: "long" });
    setFeeMonth(curMonthName);

    // Default dueDate: 15 days from now
    const d = new Date();
    d.setDate(d.getDate() + 15);
    setDueDate(d.toISOString().split("T")[0]);

    setDescription("");
    setReferenceNumber("");
    setCorrectionReason("");
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch("/api/fees/categories");
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
      }
    } catch (e) {
      console.error("Fetch categories failed:", e);
    }
  };

  if (!isOpen || !student) return null;

  const numAmount = Number(amount) || 0;
  const availableCredit = student.availableCredit || 0;
  const willApplyCredit = !chargeToEdit && availableCredit > 0 ? Math.min(availableCredit, numAmount) : 0;
  const remainingCashDue = Math.max(0, numAmount - willApplyCredit);

  const handleProceedToPreview = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg("Please provide a title for this charge.");
      return;
    }

    if (numAmount <= 0) {
      setErrorMsg("Charge amount must be greater than zero.");
      return;
    }

    if (chargeToEdit && !correctionReason.trim()) {
      setErrorMsg("A mandatory reason is required to correct this charge.");
      return;
    }

    setStep("preview");
  };

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const targetSessionId = sessionId || student.enrollments?.[0]?.sessionId;

      if (chargeToEdit) {
        // PUT update
        const res = await fetch(`/api/fees/charges/${chargeToEdit.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            amount: numAmount,
            dueDate: dueDate || null,
            feeMonth: feeMonth.trim() || null,
            notes: description.trim() || null,
            correctionReason: correctionReason.trim(),
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to update manual charge");
        }
      } else {
        // POST create
        const res = await fetch("/api/fees/charges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: student.id,
            sessionId: targetSessionId,
            title: title.trim(),
            categoryId: categoryId || undefined,
            amount: numAmount,
            chargeType,
            feeMonth: feeMonth.trim() || undefined,
            dueDate: dueDate || undefined,
            description: description.trim() || undefined,
            referenceNumber: referenceNumber.trim() || undefined,
            applyAdvanceCredit: true,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Failed to create manual charge");
        }
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred.");
      setStep("form");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              {chargeToEdit ? <Edit3 className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {chargeToEdit ? "Correct Manual Fee Charge" : "Add Individual Fee Charge"}
              </h3>
              <p className="text-[11px] text-slate-500">
                Student: <strong className="text-slate-700">{student.name}</strong> • Adm:{" "}
                <span className="font-mono">{student.admissionNumber}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2 shrink-0">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="p-6 overflow-y-auto space-y-4">
          {step === "form" ? (
            <form onSubmit={handleProceedToPreview} id="manualChargeForm" className="space-y-4">
              {/* Charge Title with Presets */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Charge Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Mid-Term Examination Fee"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-medium"
                />

                {/* Preset suggestions */}
                {!chargeToEdit && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {COMMON_CHARGE_PRESETS.slice(0, 5).map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setTitle(p)}
                        className="text-[10px] px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Category & Amount */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Fee Category (Optional)
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                  >
                    <option value="">General / Miscellaneous</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Charge Amount *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">
                      {currencySymbol}
                    </span>
                    <input
                      type="number"
                      required
                      min="1"
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Billing Period & Due Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Period / Month
                  </label>
                  <input
                    type="text"
                    value={feeMonth}
                    onChange={(e) => setFeeMonth(e.target.value)}
                    placeholder="e.g. November or Term 1"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Charge Type (One-Time vs Recurring) */}
              {!chargeToEdit && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Charge Frequency
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setChargeType("ONE_TIME")}
                      className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1 ${
                        chargeType === "ONE_TIME"
                          ? "bg-white text-blue-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <span>One-Time Charge (Default)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChargeType("RECURRING")}
                      className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center space-x-1 ${
                        chargeType === "RECURRING"
                          ? "bg-white text-blue-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <span>Recurring Charge</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Optional Reference Number */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reference / Challan Number (Optional)
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. SLIP-8842 or EXAM-01"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              {/* Description / Reason */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description / Remarks
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional context or notes regarding this charge..."
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 resize-none"
                />
              </div>

              {/* Correction Reason (Mandatory if editing) */}
              {chargeToEdit && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1.5">
                  <label className="block text-xs font-bold text-amber-950">
                    Reason for Correction *
                  </label>
                  <input
                    type="text"
                    required
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="e.g. Corrected typo in charge amount approved by Principal"
                    className="w-full text-xs px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[10px] text-amber-800">
                    Recorded in immutable audit logs.
                  </p>
                </div>
              )}
            </form>
          ) : (
            /* Confirmation Preview Step */
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2.5">
                <div className="flex items-center space-x-2 text-blue-900 font-bold text-xs uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Confirmation Preview</span>
                </div>

                <div className="divide-y divide-blue-100 text-xs text-blue-950">
                  <div className="py-1.5 flex justify-between">
                    <span className="text-slate-600">Student:</span>
                    <span className="font-bold">{student.name}</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-slate-600">Admission No:</span>
                    <span className="font-mono">{student.admissionNumber}</span>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-slate-600">Charge Title:</span>
                    <strong className="text-slate-900">{title}</strong>
                  </div>
                  <div className="py-1.5 flex justify-between">
                    <span className="text-slate-600">Period:</span>
                    <span>{feeMonth || "N/A"}</span>
                  </div>
                  {dueDate && (
                    <div className="py-1.5 flex justify-between">
                      <span className="text-slate-600">Due Date:</span>
                      <span>{dueDate}</span>
                    </div>
                  )}
                  {referenceNumber && (
                    <div className="py-1.5 flex justify-between">
                      <span className="text-slate-600">Reference:</span>
                      <span className="font-mono">{referenceNumber}</span>
                    </div>
                  )}
                  <div className="py-2 flex justify-between items-center text-sm font-black border-t-2 border-blue-200">
                    <span>Charge Amount:</span>
                    <span className="font-mono text-blue-700">
                      {formatCurrency(numAmount, currencySymbol)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Advance Credit Auto-Application Notice */}
              {willApplyCredit > 0 && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1 text-xs">
                  <div className="flex items-center space-x-1.5 text-emerald-900 font-bold">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    <span>Advance Credit Auto-Application</span>
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-relaxed">
                    Student has <strong>{formatCurrency(availableCredit, currencySymbol)}</strong> available credit.{" "}
                    <strong>{formatCurrency(willApplyCredit, currencySymbol)}</strong> will automatically be applied towards this charge upon creation.
                  </p>
                  <div className="pt-1 flex justify-between font-mono font-bold text-emerald-950 text-[11px]">
                    <span>Remaining Balance Due:</span>
                    <span>{formatCurrency(remainingCashDue, currencySymbol)}</span>
                  </div>
                </div>
              )}

              {chargeToEdit && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs space-y-1">
                  <span className="font-bold text-amber-900">Correction Reason:</span>
                  <p className="text-amber-800 italic">&quot;{correctionReason}&quot;</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end space-x-2 shrink-0">
          {step === "preview" ? (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep("form")}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1.5"
              >
                <span>{submitting ? "Saving..." : chargeToEdit ? "Confirm Correction" : "Confirm & Save Charge"}</span>
                <CheckCircle2 className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="manualChargeForm"
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1.5"
              >
                <span>Preview Confirmation</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
