"use client";

import React, { useState, useEffect, Suspense } from "react";
import AppLayout from "@/components/layout/AppLayout";
import ExcelTable from "@/components/excel-table/ExcelTable";
import StudentSlideOver from "@/components/students/StudentSlideOver";
import StudentFormModal from "@/components/students/StudentFormModal";
import StudentImportModal from "@/components/students/StudentImportModal";
import TransferPromotionModal from "@/components/students/TransferPromotionModal";
import FeeCollectionModal from "@/components/fees/FeeCollectionModal";
import ReceiptModal from "@/components/fees/ReceiptModal";
import { StudentListItem } from "@/types";
import {
  Users,
  Plus,
  FileSpreadsheet,
  Download,
  Filter,
  RefreshCw,
  Search,
} from "lucide-react";
import { useSearchParams } from "next/navigation";

function StudentsContent() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") || "";

  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [userRole, setUserRole] = useState<string>("");
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState(initialSearch);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [selectedFeeStatus, setSelectedFeeStatus] = useState("");

  // Modals & Panels
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [transferStudentIds, setTransferStudentIds] = useState<string[]>([]);
  const [feeStudentId, setFeeStudentId] = useState<string | null>(null);
  const [receiptNumber, setReceiptNumber] = useState<string | null>(null);

  useEffect(() => {
    fetchClassesAndSessions();
  }, []);

  useEffect(() => {
    fetchStudents();
  }, [search, selectedClassId, selectedSectionId, selectedFeeStatus]);

  const fetchClassesAndSessions = async () => {
    try {
      const [cRes, sRes, uRes] = await Promise.all([
        fetch("/api/classes"),
        fetch("/api/academic-sessions"),
        fetch("/api/auth/me"),
      ]);
      if (cRes.ok) {
        const cData = await cRes.json();
        setClasses(cData.classes || []);
      }
      if (sRes.ok) {
        const sData = await sRes.json();
        setSessions(sData.sessions || []);
      }
      if (uRes.ok) {
        const uData = await uRes.json();
        setUserRole(uData.user?.role || "");
      }
    } catch (e) {
      console.error("Fetch classes/sessions error:", e);
    }
  };

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (selectedClassId) params.append("classId", selectedClassId);
      if (selectedSectionId) params.append("sectionId", selectedSectionId);
      if (selectedFeeStatus) params.append("feeStatus", selectedFeeStatus);
      params.append("limit", "100");

      const res = await fetch(`/api/students?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setStudents(json.data || []);
      }
    } catch (e) {
      console.error("Fetch students error:", e);
    } finally {
      setLoading(false);
    }
  };

  // Inline cell editor callback
  const handleUpdateCell = async (studentId: string, field: string, value: string): Promise<boolean> => {
    try {
      const payload: any = { [field]: value };
      const res = await fetch(`/api/students/${studentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        // Optimistically update local data
        setStudents((prev) =>
          prev.map((s) => {
            if (s.id === studentId) {
              if (field === "name") return { ...s, name: value };
              if (field === "rollNumber" && s.enrollment) {
                return {
                  ...s,
                  enrollment: { ...s.enrollment, rollNumber: value },
                };
              }
            }
            return s;
          })
        );
        return true;
      }
      return false;
    } catch (e) {
      console.error("Update cell error:", e);
      return false;
    }
  };

  const handleSingleDelete = async (student: any) => {
    if (!student) return;
    const confirmed = confirm(
      `Are you sure you want to delete student "${student.name}" (Adm: ${student.admissionNumber})? This will remove all their enrollments and fee records.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/students/${student.id}?force=true`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to delete student");
        return;
      }
      if (selectedStudentId === student.id) {
        setSelectedStudentId(null);
      }
      fetchStudents();
    } catch (e) {
      console.error("Delete student failed:", e);
      alert("Network error while deleting student");
    }
  };

  const handleBulkArchive = async (ids: string[]) => {
    if (!confirm(`Are you sure you want to delete ${ids.length} selected students? This will remove all their records.`)) return;
    for (const id of ids) {
      await fetch(`/api/students/${id}?force=true`, { method: "DELETE" });
    }
    fetchStudents();
  };

  const handleBulkPromote = (ids: string[]) => {
    if (ids.length > 0) {
      setTransferStudentIds(ids);
    }
  };

  const handleExportExcel = () => {
    const params = new URLSearchParams();
    if (selectedClassId) params.append("classId", selectedClassId);
    window.location.href = `/api/students/export?${params.toString()}`;
  };

  const handlePrintList = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Student Information System
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Excel-inspired spreadsheet master table with inline cell editing and session isolation
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => setImportModalOpen(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Import Excel</span>
          </button>

          <button
            onClick={() => setFormModalOpen(true)}
            className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Student</span>
          </button>
        </div>
      </div>

      {/* Search & Quick Filter Bar */}
      <div className="flex items-center space-x-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, admission number, father, or phone..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
          />
        </div>

        <button
          onClick={() => {
            setSearch("");
            setSelectedClassId("");
            setSelectedSectionId("");
            setSelectedFeeStatus("");
          }}
          className="text-xs text-slate-500 hover:text-slate-800 font-medium px-2 py-1.5"
        >
          Reset Filters
        </button>
      </div>

      {/* Excel Spreadsheet Table */}
      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-slate-500">Loading student spreadsheet records...</span>
        </div>
      ) : (
        <ExcelTable
          data={students}
          onRowClick={(student) => setSelectedStudentId(student.id)}
          onUpdateCell={handleUpdateCell}
          onBulkArchive={handleBulkArchive}
          onBulkPromote={handleBulkPromote}
          onDeleteStudent={handleSingleDelete}
          onExportExcel={handleExportExcel}
          onPrintList={handlePrintList}
          classes={classes}
          selectedClassId={selectedClassId}
          onSelectClassId={setSelectedClassId}
          selectedSectionId={selectedSectionId}
          onSelectSectionId={setSelectedSectionId}
          selectedFeeStatus={selectedFeeStatus}
          onSelectFeeStatus={setSelectedFeeStatus}
        />
      )}

      {/* Slide-over Profile Drawer */}
      <StudentSlideOver
        studentId={selectedStudentId}
        onClose={() => setSelectedStudentId(null)}
        onOpenFeeCollection={(sId) => setFeeStudentId(sId)}
        onOpenReceipt={(rNo) => setReceiptNumber(rNo)}
        onOpenTransfer={(sId) => setTransferStudentIds([sId])}
        onStudentDeleted={fetchStudents}
        canCollectFee={userRole === "ACCOUNTANT" || userRole === "PRINCIPAL" || userRole === "SUPER_ADMIN"}
      />

      {/* Add Student Modal */}
      <StudentFormModal
        isOpen={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        onSuccess={fetchStudents}
        classes={classes}
      />

      {/* Excel Import Modal */}
      <StudentImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportSuccess={fetchStudents}
      />

      {/* Transfer / Promotion Modal */}
      <TransferPromotionModal
        isOpen={transferStudentIds.length > 0}
        onClose={() => setTransferStudentIds([])}
        onSuccess={fetchStudents}
        studentIds={transferStudentIds}
        studentName={
          transferStudentIds.length === 1
            ? students.find((s) => s.id === transferStudentIds[0])?.name
            : undefined
        }
        classes={classes}
        sessions={sessions}
      />

      {/* Fee Collection Modal */}
      <FeeCollectionModal
        isOpen={!!feeStudentId}
        onClose={() => setFeeStudentId(null)}
        onSuccess={(rNo) => {
          fetchStudents();
          setReceiptNumber(rNo);
        }}
        preselectedStudentId={feeStudentId}
      />

      {/* Receipt Modal */}
      <ReceiptModal
        receiptNumber={receiptNumber}
        onClose={() => setReceiptNumber(null)}
      />
    </div>
  );
}

export default function StudentsPage() {
  return (
    <AppLayout>
      <Suspense fallback={<div>Loading students...</div>}>
        <StudentsContent />
      </Suspense>
    </AppLayout>
  );
}
