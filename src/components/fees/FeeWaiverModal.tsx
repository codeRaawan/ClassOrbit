"use client";

import React, { useState, useEffect } from "react";
import { X, Tag, Check, AlertCircle, IndianRupee, ShieldCheck, Calendar, Sparkles } from "lucide-react";
import { formatCurrency, ACADEMIC_MONTHS } from "@/lib/utils";

interface FeeWaiverModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  currencySymbol?: string;
}

export default function FeeWaiverModal({
  isOpen,
  onClose,
  onSuccess,
  currencySymbol = "₹",
}: FeeWaiverModalProps) {
  const [students, setStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [allObligations, setAllObligations] = useState<any[]>([]);
  const [obligation, setObligation] = useState<any>(null);
  const [waiverAmount, setWaiverAmount] = useState<string>("");
  const [concessionReason, setConcessionReason] = useState<string>("Sibling Concession");
  const [customReason, setCustomReason] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchStudents();
    } else {
      setSelectedStudentId("");
      setAllObligations([]);
      setObligation(null);
      setWaiverAmount("");
      setErrorMsg(null);
    }
  }, [isOpen]);

  const fetchStudents = async () => {
    try {
      const res = await fetch("/api/students?limit=200");
      if (res.ok) {
        const data = await res.json();
        setStudents(data.data || []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleStudentSelect = async (sId: string) => {
    setSelectedStudentId(sId);
    if (!sId) {
      setAllObligations([]);
      setObligation(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/fees/obligations?studentId=${sId}`);
      if (res.ok) {
        const data = await res.json();
        const obs: any[] = data.obligations || [];

        obs.sort((a, b) => {
          const idxA = a.feeMonth ? ACADEMIC_MONTHS.indexOf(a.feeMonth) : 999;
          const idxB = b.feeMonth ? ACADEMIC_MONTHS.indexOf(b.feeMonth) : 999;
          return idxA - idxB;
        });

        setAllObligations(obs);
        const firstUnpaid = obs.find((o) => o.status !== "PAID") || obs[0] || null;
        setObligation(firstUnpaid);

        if (firstUnpaid) {
          setWaiverAmount(String(firstUnpaid.discountAmount || ""));
          if (firstUnpaid.concessionReason) {
            setConcessionReason("Other / Custom");
            setCustomReason(firstUnpaid.concessionReason);
          }
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleObligationChange = (obId: string) => {
    const ob = allObligations.find((o) => o.id === obId) || null;
    setObligation(ob);
    if (ob) {
      setWaiverAmount(String(ob.discountAmount || ""));
      if (ob.concessionReason) {
        setConcessionReason("Other / Custom");
        setCustomReason(ob.concessionReason);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!obligation) {
      setErrorMsg("Please select a student and fee month obligation.");
      return;
    }

    const discount = Number(waiverAmount);
    if (isNaN(discount) || discount < 0) {
      setErrorMsg("Please enter a valid non-negative waiver amount.");
      return;
    }

    if (discount > obligation.baseAmount) {
      setErrorMsg(
        `Waiver amount cannot exceed gross fee (${formatCurrency(
          obligation.baseAmount,
          currencySymbol
        )})`
      );
      return;
    }

    const finalReason = concessionReason === "Other / Custom" ? customReason.trim() : concessionReason;
    if (!finalReason) {
      setErrorMsg("Please specify a reason or category for the fee waiver.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/fees/obligations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          obligationId: obligation.id,
          discountAmount: discount,
          concessionReason: finalReason,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to apply fee waiver");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to update fee waiver");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Fee Waiver &amp; Concession Management
              </h3>
              <p className="text-xs text-slate-500">
                Grant financial concessions, scholarships, or waive off monthly fees
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2 flex-shrink-0">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Select Student */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Select Student *
            </label>
            <select
              required
              value={selectedStudentId}
              onChange={(e) => handleStudentSelect(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-purple-500 bg-white"
            >
              <option value="">-- Choose Student --</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.admissionNumber}) — {s.enrollment?.className || "No Class"}
                </option>
              ))}
            </select>
          </div>

          {/* Select Fee Month Obligation */}
          {allObligations.length > 1 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 text-purple-600" />
                <span>Select Fee Month to Apply Concession / Waiver *</span>
              </label>
              <select
                value={obligation?.id || ""}
                onChange={(e) => handleObligationChange(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-purple-500 bg-white font-medium"
              >
                {allObligations.map((ob) => (
                  <option key={ob.id} value={ob.id}>
                    {ob.feeMonth || "Annual"} — Base: {currencySymbol}{ob.baseAmount} • Due: {currencySymbol}{ob.balanceAmount} ({ob.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Current Obligation Stats */}
          {loading ? (
            <div className="p-4 bg-slate-50 rounded-xl text-center text-xs text-slate-500">
              Loading student fee profile...
            </div>
          ) : obligation ? (
            <div className="p-3.5 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-purple-950">
                <span>Month: <strong>{obligation.feeMonth || "General"}</strong> • Structure: {obligation.structure?.name}</span>
                <span className="font-bold text-purple-700 uppercase text-[11px]">{obligation.status}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-2 border-t border-purple-100">
                <div>
                  <div className="text-[10px] text-purple-800 uppercase">Gross Fee</div>
                  <div className="text-xs font-bold text-slate-900 font-mono">
                    {formatCurrency(obligation.baseAmount, currencySymbol)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-purple-800 uppercase">Current Concession</div>
                  <div className="text-xs font-bold text-emerald-700 font-mono">
                    {formatCurrency(obligation.discountAmount, currencySymbol)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-purple-800 uppercase">Net Payable</div>
                  <div className="text-xs font-bold text-rose-700 font-mono">
                    {formatCurrency(obligation.netPayable, currencySymbol)}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Waiver Amount */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Concession / Waiver Amount ({currencySymbol}) *
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                {currencySymbol}
              </span>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={waiverAmount}
                onChange={(e) => setWaiverAmount(e.target.value)}
                placeholder="0.00"
                className="w-full text-xs pl-7 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-purple-500 font-mono font-bold"
              />
            </div>
            {obligation && (
              <div className="flex items-center space-x-2 mt-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setWaiverAmount(String(obligation.balanceAmount))}
                  className="text-purple-600 hover:underline font-medium"
                >
                  Waive 100% of Balance ({formatCurrency(obligation.balanceAmount, currencySymbol)})
                </button>
                <span className="text-slate-300">•</span>
                <button
                  type="button"
                  onClick={() => setWaiverAmount(String(Math.round(obligation.baseAmount * 0.25)))}
                  className="text-purple-600 hover:underline font-medium"
                >
                  25% Concession ({formatCurrency(Math.round(obligation.baseAmount * 0.25), currencySymbol)})
                </button>
                <span className="text-slate-300">•</span>
                <button
                  type="button"
                  onClick={() => setWaiverAmount(String(Math.round(obligation.baseAmount * 0.5)))}
                  className="text-purple-600 hover:underline font-medium"
                >
                  50% Concession ({formatCurrency(Math.round(obligation.baseAmount * 0.5), currencySymbol)})
                </button>
              </div>
            )}
          </div>

          {/* Concession Reason Category */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Concession Reason / Category *
            </label>
            <select
              value={concessionReason}
              onChange={(e) => setConcessionReason(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-purple-500 bg-white"
            >
              <option value="Sibling Concession">Sibling Concession (Brother / Sister enrolled)</option>
              <option value="Staff Ward Concession">Staff Ward Concession (Teacher / Staff child)</option>
              <option value="Merit / Academic Scholarship">Merit / Academic Scholarship</option>
              <option value="EWS / Financial Aid">EWS / Financial Hardship Concession</option>
              <option value="COVID / Relief Waiver">Special Management / Relief Waiver</option>
              <option value="Sports & Excellence">Sports / Cultural Excellence Concession</option>
              <option value="Transport Concession">Transport Fee Waiver / Concession</option>
              <option value="Other / Custom">Other / Custom Reason</option>
            </select>
          </div>

          {concessionReason === "Other / Custom" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Specify Custom Reason *
              </label>
              <input
                type="text"
                required
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="e.g. Single parent concession approved by Principal"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-purple-500"
              />
            </div>
          )}

          {/* Footer */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedStudentId || !obligation}
              className="flex items-center space-x-1.5 px-5 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{submitting ? "Applying..." : "Apply Concession"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
