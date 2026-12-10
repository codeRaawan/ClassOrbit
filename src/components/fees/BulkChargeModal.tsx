"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  Users,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Sparkles,
  Download,
  Filter,
  ArrowRight,
  ShieldAlert,
  Search,
  Check,
  Receipt,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface BulkChargeModalProps {
  isOpen: boolean;
  onClose: () => void;
  classes: any[];
  sessions: any[];
  categories: any[];
  onSuccess: () => void;
  currencySymbol?: string;
}

const COMMON_BULK_PRESETS = [
  "Annual Examination Fee",
  "Mid-Term Examination Fee",
  "Annual Sports & Physical Education Charge",
  "Science & Computer Lab Maintenance Fee",
  "Annual Magazine & Library Fee",
  "School Day & Cultural Activity Fee",
  "Class Excursion / Picnic Fee",
];

export default function BulkChargeModal({
  isOpen,
  onClose,
  classes,
  sessions,
  categories,
  onSuccess,
  currencySymbol = "₹",
}: BulkChargeModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1 Form fields
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [sections, setSections] = useState<any[]>([]);
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [chargeType, setChargeType] = useState<"ONE_TIME" | "RECURRING">("ONE_TIME");
  const [feeMonth, setFeeMonth] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [description, setDescription] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");

  // Step 2 Review & Exclusions
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  // Step 4 Execution Results
  const [submitting, setSubmitting] = useState(false);
  const [executionResult, setExecutionResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (sessions.length > 0 && !sessionId) {
        const cur = sessions.find((s) => s.isCurrent) || sessions[0];
        setSessionId(cur.id);
      }
      if (classes.length > 0 && !classId) {
        setClassId(classes[0].id);
      }
      setStep(1);
      setErrorMsg(null);
      setExecutionResult(null);

      // Default feeMonth: current month
      const curMonthName = new Date().toLocaleDateString("en-IN", { month: "long" });
      setFeeMonth(curMonthName);

      // Default dueDate: 20 days ahead
      const d = new Date();
      d.setDate(d.getDate() + 20);
      setDueDate(d.toISOString().split("T")[0]);
    }
  }, [isOpen, sessions, classes]);

  // Load sections when classId changes
  useEffect(() => {
    if (classId) {
      const selectedCls = classes.find((c) => c.id === classId);
      setSections(selectedCls?.sections || []);
      setSectionId("");
    }
  }, [classId, classes]);

  if (!isOpen) return null;

  const numAmount = Number(amount) || 0;

  // Step 1 -> Step 2: Fetch eligible students preview
  const handleProceedToReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg("Please provide a title for this bulk charge campaign.");
      return;
    }

    if (numAmount <= 0) {
      setErrorMsg("Charge amount must be greater than zero.");
      return;
    }

    setLoadingStudents(true);
    try {
      const q = new URLSearchParams({
        sessionId,
        classId,
        ...(sectionId ? { sectionId } : {}),
        title: title.trim(),
        ...(feeMonth ? { feeMonth: feeMonth.trim() } : {}),
      });

      const res = await fetch(`/api/fees/charges/bulk?${q.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load student preview");
      }

      const list: any[] = data.students || [];
      setStudents(list);

      // By default, select all students who are NOT already charged
      const initSelected = new Set<string>();
      list.forEach((s) => {
        if (!s.alreadyCharged) {
          initSelected.add(s.studentId);
        }
      });
      setSelectedStudentIds(initSelected);
      setStep(2);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to preview students");
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleToggleStudent = (sId: string) => {
    const updated = new Set(selectedStudentIds);
    if (updated.has(sId)) {
      updated.delete(sId);
    } else {
      updated.add(sId);
    }
    setSelectedStudentIds(updated);
  };

  const handleSelectAll = () => {
    const all = new Set<string>();
    students.forEach((s) => {
      if (!s.alreadyCharged) all.add(s.studentId);
    });
    setSelectedStudentIds(all);
  };

  const handleDeselectAll = () => {
    setSelectedStudentIds(new Set());
  };

  // Step 3 -> Step 4: Execute Bulk Charge
  const handleExecuteBulkCharge = async () => {
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const excludedIds = students
        .filter((s) => !selectedStudentIds.has(s.studentId))
        .map((s) => s.studentId);

      const res = await fetch("/api/fees/charges/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          classId,
          sectionId: sectionId || undefined,
          studentIds: Array.from(selectedStudentIds),
          excludedStudentIds: excludedIds,
          title: title.trim(),
          categoryId: categoryId || undefined,
          amount: numAmount,
          chargeType,
          feeMonth: feeMonth.trim() || undefined,
          dueDate: dueDate || undefined,
          description: description.trim() || undefined,
          referenceNumber: referenceNumber.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to apply bulk charge");
      }

      setExecutionResult(data);
      setStep(4);
      onSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || "Bulk charge execution failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const filteredStudents = students.filter((s) => {
    if (!studentSearch.trim()) return true;
    const term = studentSearch.toLowerCase();
    return (
      s.name.toLowerCase().includes(term) ||
      s.admissionNumber.toLowerCase().includes(term) ||
      s.rollNumber.toLowerCase().includes(term)
    );
  });

  const selectedCount = selectedStudentIds.size;
  const totalExpectedRevenue = selectedCount * numAmount;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Bulk Fee Charge Campaign
              </h3>
              <p className="text-[11px] text-slate-500">
                Step {step} of 4 • Apply one-time or recurring charges across classes or sections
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

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {/* STEP 1: CAMPAIGN CONFIGURATION */}
          {step === 1 && (
            <form onSubmit={handleProceedToReview} id="bulkStep1Form" className="space-y-4">
              {/* Target Class & Section */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Academic Session *
                  </label>
                  <select
                    value={sessionId}
                    onChange={(e) => setSessionId(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.isCurrent ? "(Current)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Class *
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white font-semibold"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Section
                  </label>
                  <select
                    value={sectionId}
                    onChange={(e) => setSectionId(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                  >
                    <option value="">All Sections</option>
                    {sections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        Section {sec.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Title & Presets */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Charge Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Annual Examination Fee 2026"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-medium"
                />

                <div className="mt-1.5 flex flex-wrap gap-1">
                  {COMMON_BULK_PRESETS.map((p, idx) => (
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
                    Charge Amount Per Student *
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

              {/* Reference & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reference / Circular Code
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="e.g. CIR-2026-EXAM"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Description / Purpose
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. Approved by board for lab materials"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </form>
          )}

          {/* STEP 2: STUDENT REVIEW & EXCLUSIONS */}
          {step === 2 && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 bg-blue-50 border border-blue-200 rounded-xl">
                <div>
                  <span className="text-xs font-bold text-blue-950 block">
                    Review Eligible Students ({students.length} Enrolled)
                  </span>
                  <span className="text-[11px] text-blue-800">
                    Selected for charge: <strong>{selectedCount}</strong> • Excluded:{" "}
                    <strong>{students.length - selectedCount}</strong>
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">
                    Total Expected Revenue
                  </span>
                  <span className="text-base font-black text-blue-700 font-mono">
                    {formatCurrency(totalExpectedRevenue, currencySymbol)}
                  </span>
                </div>
              </div>

              {/* Search & Bulk Toggle Controls */}
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Filter students by name or admission no..."
                    className="w-full text-xs pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex items-center space-x-1.5 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-semibold text-[11px]"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={handleDeselectAll}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-semibold text-[11px]"
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              {/* Student Checklist Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
                {filteredStudents.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-xs">
                    No matching students found.
                  </div>
                ) : (
                  filteredStudents.map((s) => {
                    const isSelected = selectedStudentIds.has(s.studentId);
                    return (
                      <div
                        key={s.studentId}
                        onClick={() => {
                          if (!s.alreadyCharged) handleToggleStudent(s.studentId);
                        }}
                        className={`p-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                          s.alreadyCharged
                            ? "bg-slate-50/70 text-slate-400 cursor-not-allowed"
                            : isSelected
                            ? "bg-blue-50/40 hover:bg-blue-50/70"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center space-x-2.5">
                          <input
                            type="checkbox"
                            disabled={s.alreadyCharged}
                            checked={isSelected}
                            onChange={() => handleToggleStudent(s.studentId)}
                            className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                          />
                          <div>
                            <div className="font-semibold text-slate-900 flex items-center space-x-1.5">
                              <span>{s.name}</span>
                              <span className="font-mono text-[10px] text-slate-500">
                                ({s.admissionNumber})
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Class {s.className} • Section {s.sectionName} • Roll {s.rollNumber}
                            </div>
                          </div>
                        </div>

                        <div>
                          {s.alreadyCharged ? (
                            <span className="text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded">
                              Already Charged
                            </span>
                          ) : (
                            <span className="font-mono font-bold text-slate-800">
                              {formatCurrency(numAmount, currencySymbol)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* STEP 3: CONFIRMATION SUMMARY */}
          {step === 3 && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2">
                <div className="flex items-center space-x-2 text-amber-950 font-bold text-xs uppercase tracking-wider">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>Confirm Bulk Charge Execution</span>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  You are about to apply <strong>{title}</strong> of{" "}
                  <strong>{formatCurrency(numAmount, currencySymbol)}</strong> each to{" "}
                  <strong>{selectedCount}</strong> students in{" "}
                  <strong>{classes.find((c) => c.id === classId)?.name}</strong>
                  {sectionId ? ` (Section ${sections.find((s) => s.id === sectionId)?.name})` : " (All Sections)"}.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 divide-y divide-slate-100 text-xs">
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Campaign Title:</span>
                  <strong className="text-slate-900">{title}</strong>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Per-Student Charge:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCurrency(numAmount, currencySymbol)}
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Target Students Selected:</span>
                  <span className="font-bold text-blue-700">{selectedCount} Students</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-slate-600">Billing Period:</span>
                  <span>{feeMonth || "N/A"}</span>
                </div>
                {dueDate && (
                  <div className="py-2 flex justify-between">
                    <span className="text-slate-600">Due Date:</span>
                    <span>{dueDate}</span>
                  </div>
                )}
                <div className="py-2.5 flex justify-between items-center text-sm font-black border-t-2 border-slate-200">
                  <span>TOTAL EXPECTED CHARGE REVENUE:</span>
                  <span className="font-mono text-blue-700 text-base">
                    {formatCurrency(totalExpectedRevenue, currencySymbol)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: EXECUTION RESULTS & AUDIT EXPORT */}
          {step === 4 && executionResult && (
            <div className="space-y-4 animate-in fade-in">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                <div className="flex items-center space-x-2 text-emerald-950 font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Bulk Charge Completed Successfully</span>
                </div>
                <p className="text-xs text-emerald-900">
                  {executionResult.message}
                </p>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Applied</div>
                  <div className="text-lg font-black text-emerald-600 font-mono">
                    {executionResult.summary?.appliedCount || 0}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Skipped</div>
                  <div className="text-lg font-black text-amber-600 font-mono">
                    {executionResult.summary?.skippedCount || 0}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Failed</div>
                  <div className="text-lg font-black text-rose-600 font-mono">
                    {executionResult.summary?.failedCount || 0}
                  </div>
                </div>
              </div>

              {/* Export Button */}
              {executionResult.campaign?.id && (
                <div className="flex justify-end pt-2">
                  <a
                    href={`/api/fees/charges/campaigns/${executionResult.campaign.id}/export`}
                    download
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Audit Report (CSV)</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end space-x-2 shrink-0">
          {step === 1 && (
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
                form="bulkStep1Form"
                disabled={loadingStudents}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1.5"
              >
                <span>{loadingStudents ? "Loading..." : "Review Students"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50"
              >
                Back
              </button>
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setStep(3)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1.5"
              >
                <span>Proceed to Confirm ({selectedCount})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 3 && (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(2)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50"
              >
                Back to Review
              </button>
              <button
                type="button"
                disabled={submitting || selectedCount === 0}
                onClick={handleExecuteBulkCharge}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1.5"
              >
                <span>{submitting ? "Processing..." : "Execute Bulk Charge"}</span>
                <CheckCircle2 className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 4 && (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
            >
              Done &amp; Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
