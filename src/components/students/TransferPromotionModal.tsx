"use client";

import React, { useState } from "react";
import { X, ArrowUpRight, ArrowRightLeft, AlertCircle, Check } from "lucide-react";

interface TransferPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  studentId?: string | null;
  studentIds?: string[];
  studentName?: string;
  classes: { id: string; name: string; sections: { id: string; name: string }[] }[];
  sessions: { id: string; name: string }[];
  activeSessionId?: string;
}

export default function TransferPromotionModal({
  isOpen,
  onClose,
  onSuccess,
  studentId,
  studentIds,
  studentName,
  classes = [],
  sessions = [],
  activeSessionId,
}: TransferPromotionModalProps) {
  const isBulk = studentIds && studentIds.length > 0;
  const effectiveIds = isBulk ? studentIds : studentId ? [studentId] : [];

  const [actionType, setActionType] = useState<"TRANSFER_SECTION" | "PROMOTE_CLASS">("PROMOTE_CLASS");
  const [targetSessionId, setTargetSessionId] = useState(sessions[0]?.id || "");
  const [targetClassId, setTargetClassId] = useState(classes[0]?.id || "");
  const [targetSectionId, setTargetSectionId] = useState(classes[0]?.sections[0]?.id || "");
  const [rollNumber, setRollNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen || effectiveIds.length === 0) return null;

  const selectedClassObj = classes.find((c) => c.id === targetClassId);
  const availableSections = selectedClassObj?.sections || [];

  const handleClassChange = (newClassId: string) => {
    setTargetClassId(newClassId);
    const cls = classes.find((c) => c.id === newClassId);
    if (cls && cls.sections.length > 0) {
      setTargetSectionId(cls.sections[0].id);
    } else {
      setTargetSectionId("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (isBulk) {
        // Bulk Promotion API
        const res = await fetch("/api/students/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "PROMOTE",
            studentIds: effectiveIds,
            targetSessionId,
            targetClassId,
            targetSectionId,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Bulk promotion failed");
        }
      } else {
        const payload = {
          actionType,
          targetSessionId: actionType === "PROMOTE_CLASS" ? targetSessionId : undefined,
          targetClassId: actionType === "PROMOTE_CLASS" ? targetClassId : undefined,
          targetSectionId,
          rollNumber: rollNumber || undefined,
        };

        const res = await fetch(`/api/students/${effectiveIds[0]}/transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Action failed");
        }
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to process transfer/promotion");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              {actionType === "PROMOTE_CLASS" ? (
                <ArrowUpRight className="w-5 h-5" />
              ) : (
                <ArrowRightLeft className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isBulk
                  ? `Bulk Promote ${effectiveIds.length} Students`
                  : actionType === "PROMOTE_CLASS"
                  ? "Promote Student to New Class"
                  : "Section Transfer"}
              </h3>
              <p className="text-xs text-slate-500">
                {isBulk
                  ? `Promoting ${effectiveIds.length} selected students to next session`
                  : `Target: ${studentName || "Selected Student"}`}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab selection (hidden in bulk promote) */}
        {!isBulk && (
          <div className="flex border-b border-slate-200 bg-slate-50/50">
            <button
              onClick={() => setActionType("PROMOTE_CLASS")}
              className={`flex-1 py-2.5 text-xs font-semibold border-b-2 text-center transition-colors ${
                actionType === "PROMOTE_CLASS"
                  ? "border-blue-600 text-blue-600 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Academic Promotion
            </button>
            <button
              onClick={() => setActionType("TRANSFER_SECTION")}
              className={`flex-1 py-2.5 text-xs font-semibold border-b-2 text-center transition-colors ${
                actionType === "TRANSFER_SECTION"
                  ? "border-blue-600 text-blue-600 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Section Transfer
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {actionType === "PROMOTE_CLASS" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Academic Session *
                </label>
                <select
                  required
                  value={targetSessionId}
                  onChange={(e) => setTargetSessionId(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Promote to Class *
                </label>
                <select
                  required
                  value={targetClassId}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {actionType === "PROMOTE_CLASS" ? "Target Section *" : "Transfer to Section *"}
            </label>
            <select
              required
              value={targetSectionId}
              onChange={(e) => setTargetSectionId(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
            >
              {availableSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Roll Number (Optional)
            </label>
            <input
              type="text"
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              placeholder="e.g. 1005"
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
            />
          </div>

          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-800">
            <strong>System Safeguard:</strong> Historical enrollments and past fee receipts are preserved intact. A new session enrollment row will be recorded atomically.
          </div>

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
              disabled={submitting}
              className="flex items-center space-x-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{submitting ? "Processing..." : "Confirm & Save"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
