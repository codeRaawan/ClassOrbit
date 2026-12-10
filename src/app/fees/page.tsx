"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  Receipt,
  Plus,
  Layers,
  CreditCard,
  IndianRupee,
  X,
  AlertCircle,
  Tag,
  Calendar,
  Check,
  Edit3,
  Filter,
  Trash2,
  Clock,
  History,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Info,
  ArrowRight,
  Users,
  Download,
  Search,
  Sparkles,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import BulkChargeModal from "@/components/fees/BulkChargeModal";
import ManualChargeModal from "@/components/fees/ManualChargeModal";

export default function FeeManagementPage() {
  const [mainTab, setMainTab] = useState<"schedules" | "charges">("schedules");
  const [chargeSubTab, setChargeSubTab] = useState<"log" | "campaigns">("log");

  const [structures, setStructures] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClassFilter, setSelectedClassFilter] = useState("ALL");

  // Manual & Bulk Charges State
  const [charges, setCharges] = useState<any[]>([]);
  const [chargesSummary, setChargesSummary] = useState({
    totalCount: 0,
    totalAmount: 0,
    totalPaid: 0,
    totalBalance: 0,
  });
  const [chargesLoading, setChargesLoading] = useState(false);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [chargeClassFilter, setChargeClassFilter] = useState("ALL");
  const [chargeStatusFilter, setChargeStatusFilter] = useState("ALL");
  const [chargeSearch, setChargeSearch] = useState("");
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [selectedChargeForEdit, setSelectedChargeForEdit] = useState<any | null>(null);

  // Modals
  const [structureModal, setStructureModal] = useState(false);
  const [categoryModal, setCategoryModal] = useState(false);
  const [editingStructureId, setEditingStructureId] = useState<string | null>(null);

  // Versioning state for Edit
  const [editingHasObligations, setEditingHasObligations] = useState(false);
  const [editingLatestVersionNum, setEditingLatestVersionNum] = useState(1);
  const [structEffectiveFrom, setStructEffectiveFrom] = useState("");
  const [structChangeReason, setStructChangeReason] = useState("");
  const [originalTotalFee, setOriginalTotalFee] = useState(0);

  // Version History Modal
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedStructureHistory, setSelectedStructureHistory] = useState<any>(null);
  const [structureVersions, setStructureVersions] = useState<any[]>([]);

  // Category form state
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");

  // Structure form state
  const [structName, setStructName] = useState("");
  const [structClassId, setStructClassId] = useState("");
  const [structSessionId, setStructSessionId] = useState("");
  const [structDueDay, setStructDueDay] = useState("10");
  const [structItems, setStructItems] = useState<{ categoryId: string; amount: string; frequency: string }[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (mainTab === "charges") {
      fetchCharges();
      fetchCampaigns();
    }
  }, [mainTab, chargeClassFilter, chargeStatusFilter]);

  const fetchCharges = async () => {
    setChargesLoading(true);
    try {
      const params = new URLSearchParams();
      if (chargeClassFilter !== "ALL") params.set("classId", chargeClassFilter);
      if (chargeStatusFilter !== "ALL") params.set("status", chargeStatusFilter);
      if (chargeSearch.trim()) params.set("search", chargeSearch.trim());

      const res = await fetch(`/api/fees/charges?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCharges(data.charges || []);
        if (data.summary) {
          setChargesSummary(data.summary);
        }
      }
    } catch (err) {
      console.error("Fetch charges failed:", err);
    } finally {
      setChargesLoading(false);
    }
  };

  const fetchCampaigns = async () => {
    setCampaignsLoading(true);
    try {
      const res = await fetch("/api/fees/charges/campaigns");
      if (res.ok) {
        const data = await res.json();
        setCampaigns(data.campaigns || []);
      }
    } catch (err) {
      console.error("Fetch campaigns failed:", err);
    } finally {
      setCampaignsLoading(false);
    }
  };

  const handleCancelCharge = async (ch: any) => {
    const reason = prompt(
      `Enter a mandatory cancellation reason for "${ch.chargeTitle || "Manual Charge"}":`
    );
    if (!reason || !reason.trim()) {
      if (reason !== null) {
        alert("A cancellation reason is required to cancel this charge.");
      }
      return;
    }

    try {
      const res = await fetch(`/api/fees/charges/${ch.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to cancel charge");
        return;
      }
      alert("Charge cancelled successfully");
      fetchCharges();
    } catch (e) {
      console.error("Cancel charge failed:", e);
      alert("Network error while cancelling charge");
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [sRes, cRes, clsRes, sessRes] = await Promise.all([
        fetch("/api/fees/structures"),
        fetch("/api/fees/categories"),
        fetch("/api/classes"),
        fetch("/api/academic-sessions"),
      ]);

      if (sRes.ok) {
        const sData = await sRes.json();
        setStructures(sData.structures || []);
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        setCategories(cData.categories || []);
      }
      if (clsRes.ok) {
        const clsData = await clsRes.json();
        setClasses(clsData.classes || []);
      }
      if (sessRes.ok) {
        const sessData = await sessRes.json();
        setSessions(sessData.sessions || []);
      }
    } catch (e) {
      console.error("Fetch fee data failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/fees/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: catName, description: catDesc }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create category");
      }
      setCategoryModal(false);
      setCatName("");
      setCatDesc("");
      fetchData();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to create fee category");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreateStructure = () => {
    setEditingStructureId(null);
    setStructName("");
    setStructClassId(classes[0]?.id || "");
    setStructSessionId(sessions[0]?.id || "");
    setStructDueDay("10");
    setStructItems(
      categories.length > 0
        ? [{ categoryId: categories[0].id, amount: "30000", frequency: "ANNUAL" }]
        : []
    );
    setErrorMsg(null);
    setStructureModal(true);
  };

  const handleOpenEditStructure = (st: any) => {
    setEditingStructureId(st.id);
    setStructName(st.name);
    setStructClassId(st.classId);
    setStructSessionId(st.sessionId);
    setStructDueDay(String(st.dueDay || 10));
    setOriginalTotalFee(st.totalAmount || 0);

    const hasObligations = (st._count?.obligations || 0) > 0;
    setEditingHasObligations(hasObligations);

    const latestVersion = st.versions?.[0]?.versionNumber || 1;
    setEditingLatestVersionNum(latestVersion);

    // Default effective date: 1st of next month in YYYY-MM-DD
    const nextMonth = new Date();
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    nextMonth.setDate(1);
    const defaultEff = nextMonth.toISOString().split("T")[0];
    setStructEffectiveFrom(defaultEff);
    setStructChangeReason("");

    const activeItems =
      st.versions && st.versions.length > 0 && st.versions[0].items
        ? st.versions[0].items
        : st.items;

    setStructItems(
      activeItems.map((it: any) => ({
        categoryId: it.categoryId,
        amount: String(it.amount),
        frequency: it.frequency,
      }))
    );
    setErrorMsg(null);
    setStructureModal(true);
  };

  const handleOpenHistory = async (st: any) => {
    setSelectedStructureHistory(st);
    setHistoryModalOpen(true);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/fees/structures/${st.id}/versions`);
      const data = await res.json();
      if (res.ok && data.success) {
        setStructureVersions(data.versions || []);
      } else {
        alert(data.error || "Failed to load version history");
      }
    } catch (err) {
      console.error("Failed to load fee structure versions:", err);
      alert("Failed to load fee structure versions");
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleAddStructureItem = () => {
    if (categories.length > 0) {
      setStructItems([
        ...structItems,
        { categoryId: categories[0].id, amount: "1000", frequency: "ANNUAL" },
      ]);
    }
  };

  const handleRemoveStructureItem = (index: number) => {
    setStructItems(structItems.filter((_, i) => i !== index));
  };

  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    if (structItems.length === 0) {
      setErrorMsg("Please add at least one fee category line item");
      setSubmitting(false);
      return;
    }

    if (editingStructureId && editingHasObligations) {
      if (!structEffectiveFrom) {
        setErrorMsg("Please specify the Effective From date for this fee revision");
        setSubmitting(false);
        return;
      }
      if (!structChangeReason.trim()) {
        setErrorMsg("Please specify the reason for revising this active fee structure");
        setSubmitting(false);
        return;
      }
    }

    try {
      const itemsPayload = structItems.map((it) => ({
        categoryId: it.categoryId,
        amount: Number(it.amount) || 0,
        frequency: it.frequency,
      }));

      const url = editingStructureId
        ? `/api/fees/structures/${editingStructureId}`
        : "/api/fees/structures";
      const method = editingStructureId ? "PUT" : "POST";

      const payload = editingStructureId
        ? {
            name: structName,
            dueDay: Number(structDueDay) || 10,
            items: itemsPayload,
            ...(editingHasObligations
              ? {
                  effectiveFrom: structEffectiveFrom,
                  changeReason: structChangeReason.trim(),
                }
              : {}),
          }
        : {
            name: structName,
            classId: structClassId,
            sessionId: structSessionId,
            dueDay: Number(structDueDay) || 10,
            items: itemsPayload,
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save fee structure");
      }

      setStructureModal(false);
      setEditingStructureId(null);
      fetchData();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save fee structure");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStructure = async (st: any) => {
    const confirmed = confirm(
      `Are you sure you want to delete fee structure "${st.name}" for ${st.class?.name || "this class"}? This will remove all unpaid fee obligations associated with this structure.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/fees/structures/${st.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to delete fee structure");
        return;
      }
      fetchData();
    } catch (e) {
      console.error("Delete fee structure failed:", e);
      alert("Network error while deleting fee structure");
    }
  };

  const filteredStructures = structures.filter((st) => {
    if (selectedClassFilter === "ALL") return true;
    return st.classId === selectedClassFilter;
  });

  const currentTotalFee = structItems.reduce(
    (sum, it) => sum + (Number(it.amount) || 0),
    0
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              {mainTab === "schedules" ? "Fee Structure Management" : "Manual Charges & Bulk Adjustments"}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {mainTab === "schedules"
                ? "Class-wise schedules, multi-category items, due dates, installments and automatic allocation"
                : "Individual one-time fee additions, class-wide bulk adjustments, examination charges, and campaign audit trails"}
            </p>
          </div>

          <div className="flex items-center space-x-2.5">
            {mainTab === "schedules" ? (
              <>
                <button
                  onClick={() => {
                    setCatName("");
                    setCatDesc("");
                    setErrorMsg(null);
                    setCategoryModal(true);
                  }}
                  className="flex items-center space-x-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs"
                >
                  <Tag className="w-3.5 h-3.5 text-blue-600" />
                  <span>New Category</span>
                </button>

                <button
                  onClick={handleOpenCreateStructure}
                  className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Fee Structure</span>
                </button>
              </>
            ) : (
              <button
                onClick={() => setBulkModalOpen(true)}
                className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs"
              >
                <Users className="w-4 h-4" />
                <span>+ Create Bulk Charge</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200">
          <button
            onClick={() => setMainTab("schedules")}
            className={`pb-3 px-4 text-xs font-bold flex items-center space-x-2 border-b-2 transition-colors ${
              mainTab === "schedules"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Class Fee Schedules &amp; Versioning</span>
          </button>
          <button
            onClick={() => setMainTab("charges")}
            className={`pb-3 px-4 text-xs font-bold flex items-center space-x-2 border-b-2 transition-colors ${
              mainTab === "charges"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>Manual Charges &amp; Bulk Adjustments</span>
          </button>
        </div>

        {/* Tab 1: Class Fee Schedules */}
        {mainTab === "schedules" && (
          <div className="space-y-6">

        {/* Class Filter Bar */}
        <div className="flex items-center space-x-2 overflow-x-auto pb-1 text-xs">
          <span className="text-xs font-bold text-slate-500 uppercase flex items-center space-x-1 mr-1">
            <Filter className="w-3.5 h-3.5" />
            <span>Class Filter:</span>
          </span>
          <button
            onClick={() => setSelectedClassFilter("ALL")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
              selectedClassFilter === "ALL"
                ? "bg-blue-600 text-white shadow-2xs font-bold"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            All Classes ({structures.length})
          </button>
          {classes.map((cls) => {
            const count = structures.filter((s) => s.classId === cls.id).length;
            return (
              <button
                key={cls.id}
                onClick={() => setSelectedClassFilter(cls.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  selectedClassFilter === cls.id
                    ? "bg-blue-600 text-white shadow-2xs font-bold"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {cls.name} ({count})
              </button>
            );
          })}
        </div>

        {/* Existing Fee Structures Grid */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Loading fee structures and categories...</span>
          </div>
        ) : filteredStructures.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-xs">
            No fee structures configured for the selected class. Click &quot;Create Fee Structure&quot; above to set one up.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredStructures.map((st) => {
              const displayItems =
                st.versions && st.versions.length > 0 && st.versions[0].items
                  ? st.versions[0].items
                  : st.items;
              const displayTotal =
                st.versions && st.versions.length > 0
                  ? st.versions[0].totalAmount
                  : st.totalAmount;
              const latestVerNum =
                st.versions && st.versions.length > 0
                  ? st.versions[0].versionNumber
                  : 1;

              return (
                <div
                  key={st.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center space-x-2">
                          <h3 className="text-base font-bold text-slate-900">{st.name}</h3>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            {st.class.name}
                          </span>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                            v{latestVerNum}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          Academic Session: {st.session.name}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-xs font-bold text-slate-400 uppercase">Total Fee</div>
                        <div className="text-lg font-black text-blue-700 font-mono">
                          {formatCurrency(displayTotal)}
                        </div>
                      </div>
                    </div>

                    {/* Line Items */}
                    <div className="mt-4 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                        <span>Fee Item Breakdown ({displayItems.length})</span>
                        {st.versions && st.versions.length > 1 && (
                          <span className="text-[10px] font-bold text-purple-600 lowercase bg-purple-50 px-1.5 py-0.5 rounded">
                            {st.versions.length} versions
                          </span>
                        )}
                      </div>

                      <div className="divide-y divide-slate-100 text-xs">
                        {displayItems.map((it: any) => (
                          <div key={it.id} className="py-2 flex justify-between items-center">
                            <span className="text-slate-800 font-medium">
                              {it.category?.name || "Fee Item"}{" "}
                              <span className="text-[10px] text-slate-400">({it.frequency})</span>
                            </span>
                            <span className="font-mono font-semibold text-slate-900">
                              {formatCurrency(it.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <div className="flex items-center space-x-3">
                      <span>Due: Day {st.dueDay}</span>
                      <span>•</span>
                      <span className="font-semibold text-blue-600">
                        {st._count?.obligations || 0} Enrolled Students
                      </span>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => handleOpenHistory(st)}
                        className="flex items-center space-x-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                        title="View fee structure version history and item diffs"
                      >
                        <Layers className="w-3.5 h-3.5 text-blue-600" />
                        <span>History</span>
                      </button>
                      <button
                        onClick={() => handleOpenEditStructure(st)}
                        className="flex items-center space-x-1 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Schedule</span>
                      </button>
                      <button
                        onClick={() => handleDeleteStructure(st)}
                        className="flex items-center space-x-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-bold transition-colors"
                        title="Delete fee structure"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Categories Bar */}
        <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Configured Fee Categories ({categories.length})
            </h3>
            <button
              onClick={() => setCategoryModal(true)}
              className="text-xs text-blue-600 hover:underline font-semibold"
            >
              + Add Category
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 flex items-center space-x-1.5"
              >
                <Tag className="w-3 h-3 text-slate-400" />
                <span>{cat.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    )}

    {/* Tab 2: Manual Charges & Bulk Adjustments */}
    {mainTab === "charges" && (
      <div className="space-y-6">
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Charges Logged
              </span>
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <Tag className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-2">
              {chargesSummary.totalCount}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Across all active student ledgers
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Amount Assessed
              </span>
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-indigo-700 mt-2">
              {formatCurrency(chargesSummary.totalAmount)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Net payable manual fees
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Collected So Far
              </span>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-600 mt-2">
              {formatCurrency(chargesSummary.totalPaid)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Via direct receipts &amp; advance credits
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Outstanding Due
              </span>
              <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-rose-600 mt-2">
              {formatCurrency(chargesSummary.totalBalance)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Pending collection
            </div>
          </div>
        </div>

        {/* Sub-Tabs: Individual Charges Log vs Bulk Campaigns */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setChargeSubTab("log")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                chargeSubTab === "log"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              Individual Charges Log ({charges.length})
            </button>
            <button
              onClick={() => setChargeSubTab("campaigns")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                chargeSubTab === "campaigns"
                  ? "bg-slate-900 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              Bulk Campaigns History ({campaigns.length})
            </button>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setBulkModalOpen(true)}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Users className="w-3.5 h-3.5" />
              <span>+ Create Bulk Charge</span>
            </button>
          </div>
        </div>

        {/* Sub-Tab 1: Individual Charges Log */}
        {chargeSubTab === "log" && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center space-x-3 flex-1 min-w-[280px]">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search student, adm no, or charge title..."
                    value={chargeSearch}
                    onChange={(e) => setChargeSearch(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && fetchCharges()}
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500 text-xs"
                  />
                </div>
                <button
                  onClick={fetchCharges}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg"
                >
                  Search
                </button>
              </div>

              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Class:</span>
                <select
                  value={chargeClassFilter}
                  onChange={(e) => setChargeClassFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>

                <span className="text-[11px] font-bold text-slate-400 uppercase ml-2">Status:</span>
                <select
                  value={chargeStatusFilter}
                  onChange={(e) => setChargeStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="UNPAID">Unpaid</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="PAID">Paid</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
            </div>

            {/* Charges Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              {chargesLoading ? (
                <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center space-y-2">
                  <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <span>Loading charges log...</span>
                </div>
              ) : charges.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500">
                  No manual charges match the selected filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider font-semibold">
                      <tr>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Charge Details</th>
                        <th className="px-4 py-3">Billing Type</th>
                        <th className="px-4 py-3">Due Date</th>
                        <th className="px-4 py-3 text-right">Payable</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Due</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-normal">
                      {charges.map((ch) => {
                        const isPaid = (ch.paidAmount || 0) > 0;
                        const isCancelled = ch.isCancelled;

                        return (
                          <tr key={ch.id} className="hover:bg-slate-50/60 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">
                                {ch.student?.name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Adm: {ch.student?.admissionNumber} • {ch.student?.enrollments?.[0]?.class?.name} - {ch.student?.enrollments?.[0]?.section?.name}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-800">
                                {ch.chargeTitle || ch.notes || "Manual Fee Charge"}
                              </div>
                              <div className="flex items-center space-x-1.5 mt-0.5">
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                  {ch.category?.name || "General"}
                                </span>
                                {ch.referenceNumber && (
                                  <span className="text-[10px] text-slate-500 font-mono">
                                    Ref: #{ch.referenceNumber}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span className="text-slate-600">
                                {ch.chargeType === "ONE_TIME" ? "One-Time" : (ch.feeMonth || "Monthly")}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-600">
                              {ch.dueDate ? formatDate(ch.dueDate) : "—"}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                              {formatCurrency(ch.netPayable)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-600">
                              {formatCurrency(ch.paidAmount)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-rose-600">
                              {formatCurrency(ch.balanceAmount)}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {isCancelled ? (
                                <span
                                  title={ch.cancellationReason || "Cancelled"}
                                  className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 cursor-help"
                                >
                                  CANCELLED
                                </span>
                              ) : (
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
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {!isPaid && !isCancelled ? (
                                <div className="flex items-center justify-end space-x-1">
                                  <button
                                    onClick={() => {
                                      setSelectedChargeForEdit(ch);
                                      setManualModalOpen(true);
                                    }}
                                    title="Correct unpaid charge"
                                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleCancelCharge(ch)}
                                    title="Cancel unpaid charge"
                                    className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : isPaid ? (
                                <span className="text-[10px] text-slate-400 font-medium italic">
                                  Locked (Paid)
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 font-medium italic">
                                  Voided
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sub-Tab 2: Bulk Campaigns History */}
        {chargeSubTab === "campaigns" && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              {campaignsLoading ? (
                <div className="p-12 text-center text-xs text-slate-500 flex flex-col items-center space-y-2">
                  <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <span>Loading campaigns history...</span>
                </div>
              ) : campaigns.length === 0 ? (
                <div className="p-12 text-center text-xs text-slate-500">
                  No bulk charge campaigns recorded yet. Click &quot;+ Create Bulk Charge&quot; to launch your first class-wide adjustment.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wider font-semibold">
                      <tr>
                        <th className="px-4 py-3">Campaign &amp; Category</th>
                        <th className="px-4 py-3">Target Scope</th>
                        <th className="px-4 py-3">Fee / Month</th>
                        <th className="px-4 py-3">Created Date</th>
                        <th className="px-4 py-3 text-right">Expected Total</th>
                        <th className="px-4 py-3 text-center">Applied</th>
                        <th className="px-4 py-3 text-center">Skipped</th>
                        <th className="px-4 py-3 text-right">Export</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-normal">
                      {campaigns.map((camp) => (
                        <tr key={camp.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{camp.title}</div>
                            <div className="flex items-center space-x-1.5 mt-0.5">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                {camp.category?.name || "General"}
                              </span>
                              {camp.referenceNumber && (
                                <span className="text-[10px] text-slate-500 font-mono">
                                  Ref: #{camp.referenceNumber}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-800">
                              {camp.class?.name || "All Classes"}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {camp.section?.name ? `Section ${camp.section.name}` : "All Sections"}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono font-semibold text-slate-900">
                              {formatCurrency(camp.amount)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {camp.chargeType === "ONE_TIME" ? "One-Time" : (camp.feeMonth || "Monthly")}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">
                            {formatDate(camp.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(camp.totalExpectedAmount)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {camp.appliedCount} / {camp.targetCount}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {camp.skippedCount > 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                {camp.skippedCount}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">0</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <a
                              href={`/api/fees/charges/campaigns/${camp.id}/export`}
                              download
                              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                            >
                              <Download className="w-3.5 h-3.5 text-blue-600" />
                              <span>CSV</span>
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    )}

        {/* New Category Modal */}
        {categoryModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">Add Fee Category</h3>
                <button
                  onClick={() => setCategoryModal(false)}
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

              <form onSubmit={handleCreateCategory} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="e.g. Transportation / Bus Fee"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="e.g. Route-based fleet transport service"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="pt-2 flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setCategoryModal(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                  >
                    {submitting ? "Saving..." : "Create Category"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Structure Modal (Create or Edit) */}
        {structureModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingStructureId ? "Edit Class Fee Schedule" : "Configure Class Fee Structure"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editingStructureId
                      ? "Adjust fee line items, due days, and installment amounts"
                      : "Create custom fee schedule for a class and session"}
                  </p>
                </div>
                <button
                  onClick={() => setStructureModal(false)}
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

              <form onSubmit={handleSaveStructure} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Structure Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={structName}
                    onChange={(e) => setStructName(e.target.value)}
                    placeholder="e.g. Class 10 Regular Session 2025-26"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                {!editingStructureId ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Academic Session *
                      </label>
                      <select
                        required
                        value={structSessionId}
                        onChange={(e) => setStructSessionId(e.target.value)}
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
                        Target Class *
                      </label>
                      <select
                        required
                        value={structClassId}
                        onChange={(e) => setStructClassId(e.target.value)}
                        className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs flex items-center justify-between text-blue-900">
                    <span className="font-semibold">Target Class:</span>
                    <span className="font-bold">
                      {classes.find((c) => c.id === structClassId)?.name || "Current Class"}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Due Day of Month (1 - 31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={structDueDay}
                    onChange={(e) => setStructDueDay(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                {/* Historical Fee Integrity Protection Banner & Versioning Fields */}
                {editingStructureId && editingHasObligations && (
                  <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-xl space-y-3">
                    <div className="flex items-start space-x-2.5">
                      <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-xs font-bold text-amber-900">
                          Historical Fee Integrity Protection Active
                        </h4>
                        <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                          This fee schedule already has generated student obligations. Modifying these amounts will <strong>not</strong> retroactively overwrite past months, paid receipts, or ledger entries. Instead, a new structure version (<strong>v{editingLatestVersionNum + 1}</strong>) will be created.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-amber-950 mb-1">
                          Effective From Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={structEffectiveFrom}
                          onChange={(e) => setStructEffectiveFrom(e.target.value)}
                          className="w-full text-xs px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 font-medium"
                        />
                        <span className="text-[10px] text-amber-700 mt-0.5 block">
                          Fee revisions apply starting from this date
                        </span>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-amber-950 mb-1">
                          Reason for Revision *
                        </label>
                        <input
                          type="text"
                          required
                          value={structChangeReason}
                          onChange={(e) => setStructChangeReason(e.target.value)}
                          placeholder="e.g. Mid-term fee increment approved by board"
                          className="w-full text-xs px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                        <span className="text-[10px] text-amber-700 mt-0.5 block">
                          Recorded in version audit history
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Line Items Builder */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="block text-xs font-bold text-slate-800">
                        Line Items Breakdown
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Adjust individual fee components for this class
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddStructureItem}
                      className="text-xs text-blue-600 font-semibold hover:underline"
                    >
                      + Add Item
                    </button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {structItems.map((it, idx) => (
                      <div key={idx} className="flex items-center space-x-2">
                        <select
                          value={it.categoryId}
                          onChange={(e) => {
                            const updated = [...structItems];
                            updated[idx].categoryId = e.target.value;
                            setStructItems(updated);
                          }}
                          className="flex-1 text-xs px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>

                        <select
                          value={it.frequency}
                          onChange={(e) => {
                            const updated = [...structItems];
                            updated[idx].frequency = e.target.value;
                            setStructItems(updated);
                          }}
                          className="w-24 text-xs px-2 py-1.5 border border-slate-300 rounded-md bg-white text-slate-600"
                        >
                          <option value="ANNUAL">Annual</option>
                          <option value="MONTHLY">Monthly</option>
                          <option value="QUARTERLY">Quarterly</option>
                          <option value="ONE_TIME">One Time</option>
                        </select>

                        <div className="relative">
                          <span className="absolute left-2 top-1.5 text-xs text-slate-400 font-bold">₹</span>
                          <input
                            type="number"
                            placeholder="Amount"
                            value={it.amount}
                            onChange={(e) => {
                              const updated = [...structItems];
                              updated[idx].amount = e.target.value;
                              setStructItems(updated);
                            }}
                            className="w-28 text-xs pl-5 pr-2 py-1.5 border border-slate-300 rounded-md font-mono font-bold"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveStructureItem(idx)}
                          className="p-1 text-rose-500 hover:text-rose-700 rounded"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Aggregate Total Banner */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between mt-3">
                    <span className="text-xs font-bold text-slate-600 uppercase">
                      Calculated Class Total
                    </span>
                    <span className="text-base font-black text-blue-700 font-mono">
                      {formatCurrency(currentTotalFee)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setStructureModal(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                  >
                    {submitting
                      ? "Saving..."
                      : editingStructureId
                      ? editingHasObligations
                        ? `Publish New Version (v${editingLatestVersionNum + 1})`
                        : "Update Fee Schedule"
                      : "Save Structure"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Version History Modal */}
        {historyModalOpen && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Fee Schedule Version History
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {selectedStructureHistory?.name} • Class: {selectedStructureHistory?.class?.name} • Session: {selectedStructureHistory?.session?.name}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setHistoryModalOpen(false);
                    setSelectedStructureHistory(null);
                    setStructureVersions([]);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5">
                {historyLoading ? (
                  <div className="py-12 flex flex-col items-center justify-center space-y-2">
                    <div className="w-7 h-7 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs text-slate-500">Loading version records and item diffs...</span>
                  </div>
                ) : structureVersions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    No version history found for this fee structure.
                  </div>
                ) : (
                  structureVersions.map((ver: any) => {
                    const isLatest = ver.versionNumber === structureVersions[0]?.versionNumber;
                    const statusColor =
                      ver.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : ver.status === "SUPERSEDED"
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : ver.status === "DRAFT"
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-slate-100 text-slate-600 border-slate-200";

                    return (
                      <div
                        key={ver.id}
                        className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3"
                      >
                        {/* Version Card Header */}
                        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                          <div className="space-y-1">
                            <div className="flex items-center space-x-2">
                              <span className="font-bold text-sm text-slate-900">
                                Version {ver.versionNumber}
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border ${statusColor}`}
                              >
                                {ver.status}
                              </span>
                              {isLatest && (
                                <span className="text-[10px] bg-blue-50 text-blue-700 font-semibold px-1.5 py-0.5 rounded border border-blue-200">
                                  Current Baseline
                                </span>
                              )}
                            </div>
                            <div className="flex items-center space-x-3 text-[11px] text-slate-500">
                              <span className="flex items-center space-x-1">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                <span>
                                  Effective:{" "}
                                  <strong>
                                    {new Date(ver.effectiveFrom).toLocaleDateString()}
                                  </strong>{" "}
                                  to{" "}
                                  <strong>
                                    {ver.effectiveTo
                                      ? new Date(ver.effectiveTo).toLocaleDateString()
                                      : "Present (Ongoing)"}
                                  </strong>
                                </span>
                              </span>
                              <span>•</span>
                              <span>
                                {ver._count?.obligations || 0} student obligations linked
                              </span>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="text-base font-black text-slate-900 font-mono">
                              {formatCurrency(ver.totalAmount)}
                            </div>
                            {ver.totalDifference !== undefined && ver.totalDifference !== 0 && (
                              <div
                                className={`text-[11px] font-bold flex items-center justify-end space-x-0.5 ${
                                  ver.totalDifference > 0
                                    ? "text-rose-600"
                                    : "text-emerald-600"
                                }`}
                              >
                                {ver.totalDifference > 0 ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : (
                                  <TrendingDown className="w-3 h-3" />
                                )}
                                <span>
                                  {ver.totalDifference > 0 ? "+" : ""}
                                  {formatCurrency(ver.totalDifference)} vs v
                                  {ver.previousVersionNumber}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Audit meta & Change reason */}
                        <div className="text-xs bg-slate-50 rounded-lg p-2.5 space-y-1 border border-slate-100">
                          <div className="text-slate-700">
                            <strong className="text-slate-800">Revision Reason:</strong>{" "}
                            <span className="text-slate-600">
                              {ver.changeReason || "Baseline initial configuration"}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Created by {ver.createdByUser?.name || "System"} on{" "}
                            {new Date(ver.createdAt).toLocaleDateString()}
                          </div>
                        </div>

                        {/* Line Items Breakdown & Comparison */}
                        {ver.comparisons && ver.comparisons.length > 0 ? (
                          <div className="space-y-1.5 pt-1">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                              Line Item Changes
                            </div>
                            <div className="divide-y divide-slate-100 text-xs border border-slate-100 rounded-lg overflow-hidden">
                              {ver.comparisons.map((c: any, cIdx: number) => (
                                <div
                                  key={cIdx}
                                  className="px-3 py-2 flex items-center justify-between hover:bg-slate-50/50"
                                >
                                  <div className="space-y-0.5">
                                    <span className="font-semibold text-slate-800">
                                      {c.categoryName}
                                    </span>
                                    <span className="text-[10px] text-slate-400 ml-1.5">
                                      ({c.frequency})
                                    </span>
                                  </div>

                                  <div className="flex items-center space-x-3 font-mono">
                                    {c.isNew ? (
                                      <span className="text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">
                                        New Head
                                      </span>
                                    ) : c.isRemoved ? (
                                      <span className="text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded">
                                        Removed
                                      </span>
                                    ) : c.previousAmount !== c.currentAmount ? (
                                      <span className="text-[11px] text-slate-400 line-through">
                                        {formatCurrency(c.previousAmount)}
                                      </span>
                                    ) : null}

                                    <span className="font-bold text-slate-900">
                                      {formatCurrency(c.currentAmount)}
                                    </span>

                                    {c.difference !== 0 && !c.isNew && !c.isRemoved && (
                                      <span
                                        className={`text-[11px] font-bold ${
                                          c.difference > 0
                                            ? "text-rose-600"
                                            : "text-emerald-600"
                                        }`}
                                      >
                                        {c.difference > 0 ? "+" : ""}
                                        {formatCurrency(c.difference)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5 pt-1">
                            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                              Fee Items ({ver.items?.length || 0})
                            </div>
                            <div className="divide-y divide-slate-100 text-xs border border-slate-100 rounded-lg overflow-hidden">
                              {ver.items?.map((it: any) => (
                                <div
                                  key={it.id}
                                  className="px-3 py-2 flex items-center justify-between"
                                >
                                  <span className="font-semibold text-slate-800">
                                    {it.category?.name || "Fee Head"} ({it.frequency})
                                  </span>
                                  <span className="font-mono font-bold text-slate-900">
                                    {formatCurrency(it.amount)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setHistoryModalOpen(false);
                    setSelectedStructureHistory(null);
                    setStructureVersions([]);
                  }}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50"
                >
                  Close History
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Bulk Charge Modal */}
        <BulkChargeModal
          isOpen={bulkModalOpen}
          onClose={() => setBulkModalOpen(false)}
          classes={classes}
          sessions={sessions}
          categories={categories}
          onSuccess={() => {
            fetchCharges();
            fetchCampaigns();
          }}
        />

        {/* Manual Charge Correction Modal */}
        {selectedChargeForEdit && (
          <ManualChargeModal
            isOpen={manualModalOpen}
            onClose={() => {
              setManualModalOpen(false);
              setSelectedChargeForEdit(null);
            }}
            student={selectedChargeForEdit.student}
            sessionId={selectedChargeForEdit.sessionId}
            chargeToEdit={selectedChargeForEdit}
            onSuccess={() => {
              fetchCharges();
            }}
          />
        )}
      </div>
    </AppLayout>
  );
}
