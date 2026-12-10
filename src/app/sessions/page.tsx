"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  Calendar,
  Plus,
  CheckCircle,
  Clock,
  Check,
  X,
  AlertCircle,
  Layers,
} from "lucide-react";
import { formatDate } from "@/lib/utils";

export default function AcademicSessionsPage() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [addModal, setAddModal] = useState(false);

  // Form states
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isCurrent, setIsCurrent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchSessions();
  }, []);

  const fetchSessions = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/academic-sessions");
      if (res.ok) {
        const json = await res.json();
        setSessions(json.sessions || []);
      }
    } catch (e) {
      console.error("Fetch sessions failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/academic-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          startDate,
          endDate,
          isCurrent,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create academic session");
      }

      setAddModal(false);
      setName("");
      setStartDate("");
      setEndDate("");
      setIsCurrent(false);
      fetchSessions();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to create session");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMakeActive = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/academic-sessions/${sessionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCurrent: true }),
      });
      if (res.ok) {
        fetchSessions();
        window.location.reload();
      }
    } catch (e) {
      console.error("Set active session failed:", e);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Academic Session Management
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Configure school calendar years, terms, and active working session
            </p>
          </div>

          <button
            onClick={() => {
              const currentYear = new Date().getFullYear();
              setName(`${currentYear + 1}-${currentYear + 2}`);
              setStartDate(`${currentYear + 1}-04-01`);
              setEndDate(`${currentYear + 2}-03-31`);
              setIsCurrent(false);
              setErrorMsg(null);
              setAddModal(true);
            }}
            className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>New Academic Session</span>
          </button>
        </div>

        {/* Sessions List */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Loading academic sessions...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {sessions.map((s) => (
              <div
                key={s.id}
                className={`bg-white rounded-2xl border p-6 flex flex-col justify-between shadow-card transition-all ${
                  s.isCurrent ? "border-blue-500 ring-2 ring-blue-500/20" : "border-slate-200"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center space-x-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold ${
                          s.isCurrent ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        <Calendar className="w-5 h-5" />
                      </div>
                      <h3 className="text-base font-bold text-slate-900">{s.name}</h3>
                    </div>

                    {s.isCurrent ? (
                      <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-xs font-semibold flex items-center space-x-1">
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Active Session</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-medium">
                        {s.status}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 text-xs text-slate-600 border-t border-slate-100 pt-3">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Duration:</span>
                      <span className="font-medium text-slate-800">
                        {formatDate(s.startDate)} — {formatDate(s.endDate)}
                      </span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-slate-400">Enrolled Students:</span>
                      <span className="font-bold font-mono text-slate-900">
                        {s._count.enrollments}
                      </span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-slate-400">Fee Structures:</span>
                      <span className="font-bold font-mono text-slate-900">
                        {s._count.structures}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100">
                  {s.isCurrent ? (
                    <div className="text-center text-xs font-medium text-emerald-700 bg-emerald-50 py-1.5 rounded-lg border border-emerald-200">
                      ✓ System Default Active Session
                    </div>
                  ) : (
                    <button
                      onClick={() => handleMakeActive(s.id)}
                      className="w-full py-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-lg border border-blue-200 transition-colors"
                    >
                      Make Active Session
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add Session Modal */}
        {addModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">
                  Create New Academic Session
                </h3>
                <button
                  onClick={() => setAddModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {errorMsg && (
                <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleCreateSession} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Academic Year Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. 2026-2027"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Start Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      End Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="flex items-center space-x-2 pt-2">
                  <input
                    type="checkbox"
                    id="isCurrentCheckbox"
                    checked={isCurrent}
                    onChange={(e) => setIsCurrent(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <label htmlFor="isCurrentCheckbox" className="text-xs font-medium text-slate-700">
                    Set as active session immediately
                  </label>
                </div>

                <div className="pt-2 flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setAddModal(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                  >
                    {submitting ? "Saving..." : "Create Session"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
