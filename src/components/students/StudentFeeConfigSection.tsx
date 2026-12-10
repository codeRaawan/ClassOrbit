"use client";

import React, { useState, useEffect } from "react";
import {
  CreditCard,
  Plus,
  Edit2,
  Trash2,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Calendar,
  Layers,
  HelpCircle,
  X,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";

interface StudentFeeConfigSectionProps {
  studentId: string;
  sessionId?: string;
  currencySymbol?: string;
  onFeeStructureChanged?: () => void;
}

export default function StudentFeeConfigSection({
  studentId,
  sessionId,
  currencySymbol = "₹",
  onFeeStructureChanged,
}: StudentFeeConfigSectionProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [data, setData] = useState<any>(null);

  // Edit / Add Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [overrideType, setOverrideType] = useState<"CUSTOM_AMOUNT" | "EXEMPTION" | "ADDITIONAL_FEE">("CUSTOM_AMOUNT");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState("MONTHLY");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().split("T")[0]);
  const [effectiveTo, setEffectiveTo] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchFeeConfig();
  }, [studentId, sessionId]);

  const fetchFeeConfig = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/students/${studentId}/fee-overrides?sessionId=${sessionId || ""}`
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load fee configuration");
      }
      setData(json);
    } catch (err: any) {
      console.error("Fetch fee config error:", err);
      setErrorMsg(err.message || "Failed to load student fee configuration");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenOverrideModal = (item?: any, type: "CUSTOM_AMOUNT" | "EXEMPTION" | "ADDITIONAL_FEE" = "CUSTOM_AMOUNT") => {
    setEditingItem(item || null);
    setOverrideType(type);
    if (item) {
      setSelectedCategoryId(item.categoryId);
      setAmount(type === "EXEMPTION" ? "0" : String(item.assessedAmount || item.standardAmount || ""));
      setFrequency(item.frequency || "MONTHLY");
      setReason(item.reason || "");
      if (item.effectiveFrom) {
        setEffectiveFrom(item.effectiveFrom.split("T")[0]);
      } else {
        setEffectiveFrom(new Date().toISOString().split("T")[0]);
      }
      if (item.effectiveTo) {
        setEffectiveTo(item.effectiveTo.split("T")[0]);
      } else {
        setEffectiveTo("");
      }
    } else {
      setSelectedCategoryId(data?.availableCategories?.[0]?.id || "");
      setAmount("");
      setFrequency("MONTHLY");
      setReason("");
      setEffectiveFrom(new Date().toISOString().split("T")[0]);
      setEffectiveTo("");
    }
    setModalOpen(true);
  };

  const handleRestoreStandard = async (item: any) => {
    if (!item.overrideId) return;
    const confirmed = confirm(
      `Are you sure you want to restore the standard class fee for "${item.categoryName}"? Any active override will be removed for future billing cycles.`
    );
    if (!confirmed) return;

    setLoading(true);
    try {
      const res = await fetch(
        `/api/students/${studentId}/fee-overrides/${item.overrideId}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to restore standard fee");
      }
      setSuccessMsg(`Standard fee restored for ${item.categoryName}`);
      setTimeout(() => setSuccessMsg(null), 4000);
      await fetchFeeConfig();
      onFeeStructureChanged?.();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to restore standard fee");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const numAmount = overrideType === "EXEMPTION" ? 0 : Number(amount);
    if (overrideType !== "EXEMPTION" && (isNaN(numAmount) || numAmount < 0)) {
      setErrorMsg("Please enter a valid non-negative fee amount.");
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`/api/students/${studentId}/fee-overrides`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: data?.student?.session?.id || sessionId,
          categoryId: selectedCategoryId,
          overrideType,
          amount: numAmount,
          frequency,
          effectiveFrom,
          effectiveTo: effectiveTo || null,
          reason,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save fee customization");
      }

      setSuccessMsg("Student fee customization saved successfully!");
      setTimeout(() => setSuccessMsg(null), 4000);
      setModalOpen(false);
      await fetchFeeConfig();
      onFeeStructureChanged?.();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save fee override");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Loading student fee configuration &amp; class structure...
      </div>
    );
  }

  const assessment = data?.assessment;
  const items = assessment?.items || [];
  const student = data?.student;
  const netMonthlyDiff = (assessment?.studentCustomizedMonthly || 0) - (assessment?.classStandardMonthly || 0);

  return (
    <div className="space-y-4">
      {/* Messages */}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 1. Header Overview Cards */}
      <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Fee Structure Baseline
            </span>
            <h3 className="text-sm font-bold text-slate-900">
              {assessment?.structureName || "Class Standard Structure"}
            </h3>
            <p className="text-xs text-slate-500">
              Session: <strong>{student?.session?.name || "N/A"}</strong> • Class:{" "}
              <strong>{student?.class?.name} {student?.section?.name || ""}</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleOpenOverrideModal(null, "ADDITIONAL_FEE")}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Add Fee Head</span>
          </button>
        </div>

        {/* Financial Comparison Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-2 border-t border-slate-200">
          <div className="p-2 bg-white rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">
              Class Standard Monthly
            </span>
            <span className="text-sm font-bold font-mono text-slate-800">
              {formatCurrency(assessment?.classStandardMonthly || 0, currencySymbol)}
            </span>
          </div>

          <div className="p-2 bg-white rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">
              Student Monthly Custom
            </span>
            <span className="text-sm font-bold font-mono text-blue-700">
              {formatCurrency(assessment?.studentCustomizedMonthly || 0, currencySymbol)}
            </span>
          </div>

          <div className="p-2 bg-white rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">
              Monthly Transport ({student?.commuteMethod?.replace("_", " ") || "SELF"})
            </span>
            <span className="text-sm font-bold font-mono text-amber-800">
              +{formatCurrency(assessment?.monthlyTransportFee || 0, currencySymbol)}
            </span>
          </div>

          <div className="p-2 bg-white rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">
              Total Assessed Monthly
            </span>
            <span className="text-sm font-bold font-mono text-emerald-700">
              {formatCurrency(assessment?.totalNetMonthly || 0, currencySymbol)}
            </span>
            {netMonthlyDiff !== 0 && (
              <span className={`text-[10px] font-bold block ${netMonthlyDiff < 0 ? "text-emerald-600" : "text-blue-600"}`}>
                ({netMonthlyDiff < 0 ? "Savings: " : "Addition: "}
                {formatCurrency(Math.abs(netMonthlyDiff), currencySymbol)}/mo)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Fee Components Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-600" />
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Assessed Fee Heads &amp; Overrides ({items.length})
            </h4>
          </div>
          {assessment?.activeOverridesCount > 0 && (
            <span className="px-2 py-0.5 bg-blue-100 text-blue-800 text-[10px] font-bold rounded-full">
              {assessment.activeOverridesCount} Active Customization(s)
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/50 text-[11px] text-slate-500 border-b border-slate-200 font-semibold">
                <th className="py-2.5 px-3">Fee Component</th>
                <th className="py-2.5 px-2">Frequency</th>
                <th className="py-2.5 px-2 text-right">Standard</th>
                <th className="py-2.5 px-2 text-right">Assessed</th>
                <th className="py-2.5 px-2 text-right">Difference</th>
                <th className="py-2.5 px-2 text-center">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-xs text-slate-400">
                    No fee components found for this class structure.
                  </td>
                </tr>
              ) : (
                items.map((it: any) => {
                  const isStandard = it.overrideType === "STANDARD";
                  const isExempt = it.overrideType === "EXEMPTION";
                  const isCustom = it.overrideType === "CUSTOM_AMOUNT";
                  const isAdditional = it.overrideType === "ADDITIONAL_FEE";

                  return (
                    <tr key={it.categoryId} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{it.categoryName}</div>
                        {it.reason && (
                          <div className="text-[10px] text-slate-500 italic mt-0.5">
                            Reason: {it.reason}
                          </div>
                        )}
                        {it.effectiveFrom && !isStandard && (
                          <div className="text-[9px] text-slate-400 font-mono">
                            Effective: {new Date(it.effectiveFrom).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}
                            {it.effectiveTo && ` to ${new Date(it.effectiveTo).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}`}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-2 text-slate-600 font-medium">
                        {it.frequency}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono text-slate-500">
                        {formatCurrency(it.standardAmount, currencySymbol)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900">
                        {isExempt ? (
                          <span className="text-slate-400 line-through">₹0</span>
                        ) : (
                          formatCurrency(it.assessedAmount, currencySymbol)
                        )}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono text-[11px] font-bold">
                        {it.difference < 0 ? (
                          <span className="text-emerald-600">
                            -{formatCurrency(Math.abs(it.difference), currencySymbol)}
                          </span>
                        ) : it.difference > 0 ? (
                          <span className="text-blue-600">
                            +{formatCurrency(it.difference, currencySymbol)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-2 text-center">
                        {isStandard && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            STANDARD
                          </span>
                        )}
                        {isExempt && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            EXEMPTED
                          </span>
                        )}
                        {isCustom && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            OVERRIDE
                          </span>
                        )}
                        {isAdditional && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                            ADDITIONAL
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          {isStandard ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenOverrideModal(it, "CUSTOM_AMOUNT")}
                                className="px-2 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 rounded text-[10px] font-semibold border border-slate-200 transition-colors"
                              >
                                Override
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenOverrideModal(it, "EXEMPTION")}
                                className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[10px] font-semibold border border-rose-200 transition-colors"
                              >
                                Exempt
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenOverrideModal(it, it.overrideType)}
                                className="p-1 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                title="Edit customization"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRestoreStandard(it)}
                                className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                                title="Restore standard class fee"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Modal for Customizing / Exempting / Adding Fee Head */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingItem
                      ? `Customize: ${editingItem.categoryName}`
                      : "Add Student-Specific Fee Head"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Applies strictly to this student for eligible future billing cycles
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitOverride} className="p-6 space-y-4">
              {/* Type Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customization Type *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setOverrideType("CUSTOM_AMOUNT")}
                    className={`py-2 px-2 text-center rounded-lg text-xs font-semibold border transition-all ${
                      overrideType === "CUSTOM_AMOUNT"
                        ? "border-blue-600 bg-blue-50 text-blue-700 shadow-2xs font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Custom Amount
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideType("EXEMPTION");
                      setAmount("0");
                    }}
                    className={`py-2 px-2 text-center rounded-lg text-xs font-semibold border transition-all ${
                      overrideType === "EXEMPTION"
                        ? "border-rose-600 bg-rose-50 text-rose-700 shadow-2xs font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Exempt (₹0)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverrideType("ADDITIONAL_FEE")}
                    className={`py-2 px-2 text-center rounded-lg text-xs font-semibold border transition-all ${
                      overrideType === "ADDITIONAL_FEE"
                        ? "border-purple-600 bg-purple-50 text-purple-700 shadow-2xs font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Additional Fee
                  </button>
                </div>
              </div>

              {/* Fee Category */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fee Category Head *
                </label>
                {editingItem ? (
                  <input
                    type="text"
                    disabled
                    value={editingItem.categoryName}
                    className="w-full text-xs px-3 py-2 border border-slate-200 bg-slate-100 rounded-lg font-bold text-slate-800"
                  />
                ) : (
                  <select
                    value={selectedCategoryId}
                    onChange={(e) => setSelectedCategoryId(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                  >
                    {(data?.availableCategories || []).map((cat: any) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Fee Amount (disabled if EXEMPTION) */}
              {overrideType !== "EXEMPTION" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Student-Specific Amount ({currencySymbol}) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      {currencySymbol}
                    </span>
                    <input
                      type="number"
                      step="any"
                      required
                      min={0}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="e.g. 800"
                      className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono font-bold"
                    />
                  </div>
                  {editingItem?.standardAmount > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Original class standard:{" "}
                      <strong className="font-mono">
                        {formatCurrency(editingItem.standardAmount, currencySymbol)}
                      </strong>
                    </p>
                  )}
                </div>
              )}

              {/* Frequency */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Billing Frequency *
                </label>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="ONE_TIME">One-Time</option>
                </select>
              </div>

              {/* Effective Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Effective From *
                  </label>
                  <input
                    type="date"
                    required
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expiry Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={effectiveTo}
                    onChange={(e) => setEffectiveTo(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              {/* Reason */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason for Customization (Mandatory for Audit Trail) *
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Staff ward fee reduction, Sports scholarship, etc."
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Before and After Comparison Preview */}
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5 text-xs">
                <span className="text-[10px] uppercase font-bold text-blue-900 tracking-wider block">
                  Live Fee Impact Preview
                </span>
                <div className="flex justify-between text-slate-700">
                  <span>Standard Fee:</span>
                  <span className="font-mono">{formatCurrency(editingItem?.standardAmount || 0, currencySymbol)}</span>
                </div>
                <div className="flex justify-between text-slate-900 font-bold">
                  <span>Assessed Fee:</span>
                  <span className="font-mono text-blue-700">
                    {overrideType === "EXEMPTION" ? "₹0 (Exempt)" : formatCurrency(Number(amount) || 0, currencySymbol)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-blue-200/80 pt-1 text-[11px] font-semibold">
                  <span>Monthly Difference:</span>
                  <span className="font-mono text-emerald-700 font-bold">
                    {formatCurrency((overrideType === "EXEMPTION" ? 0 : Number(amount) || 0) - (editingItem?.standardAmount || 0), currencySymbol)}
                  </span>
                </div>
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{submitting ? "Saving..." : "Save Customization"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
