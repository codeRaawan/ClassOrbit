"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Search,
  Filter,
  Download,
  Trash2,
  ArrowUpRight,
  Printer,
  Check,
  Edit2,
  X,
  SlidersHorizontal,
  ChevronRight,
  Eye,
} from "lucide-react";
import { StudentListItem } from "@/types";
import { formatCurrency } from "@/lib/utils";

interface ExcelTableProps {
  data: StudentListItem[];
  onRowClick?: (student: StudentListItem) => void;
  onDeleteStudent?: (student: StudentListItem) => void;
  onUpdateCell?: (studentId: string, field: string, value: string) => Promise<boolean>;
  onBulkArchive?: (studentIds: string[]) => void;
  onBulkPromote?: (studentIds: string[]) => void;
  onExportExcel?: () => void;
  onPrintList?: () => void;
  classes?: { id: string; name: string }[];
  selectedClassId?: string;
  onSelectClassId?: (classId: string) => void;
  selectedSectionId?: string;
  onSelectSectionId?: (sectionId: string) => void;
  selectedFeeStatus?: string;
  onSelectFeeStatus?: (status: string) => void;
  currencySymbol?: string;
}

export default function ExcelTable({
  data,
  onRowClick,
  onDeleteStudent,
  onUpdateCell,
  onBulkArchive,
  onBulkPromote,
  onExportExcel,
  onPrintList,
  classes = [],
  selectedClassId,
  onSelectClassId,
  selectedSectionId,
  onSelectSectionId,
  selectedFeeStatus,
  onSelectFeeStatus,
  currencySymbol = "₹",
}: ExcelTableProps) {
  // Sort State
  const [sortField, setSortField] = useState<string>("admissionNumber");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  // Selection State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Inline Cell Editing State
  const [editingCell, setEditingCell] = useState<{
    studentId: string;
    field: string;
    currentValue: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when editing starts
  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
    }
  }, [editingCell]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  // Toggle selection
  const handleToggleSelectAll = () => {
    if (selectedIds.size === data.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(data.map((d) => d.id)));
    }
  };

  const handleToggleRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  // Inline edit handlers
  const handleCellDoubleClick = (
    e: React.MouseEvent,
    student: StudentListItem,
    field: string,
    initialVal: string
  ) => {
    e.stopPropagation();
    if (!onUpdateCell) return;
    setEditingCell({
      studentId: student.id,
      field,
      currentValue: initialVal,
    });
  };

  const handleSaveCell = async () => {
    if (!editingCell || !onUpdateCell) {
      setEditingCell(null);
      return;
    }
    await onUpdateCell(editingCell.studentId, editingCell.field, editingCell.currentValue);
    setEditingCell(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSaveCell();
    } else if (e.key === "Escape") {
      setEditingCell(null);
    }
  };

  // Sorted data
  const sortedData = [...data].sort((a: any, b: any) => {
    let valA = a[sortField];
    let valB = b[sortField];

    if (sortField === "className") {
      valA = a.enrollment?.className || "";
      valB = b.enrollment?.className || "";
    } else if (sortField === "feeStatus") {
      valA = a.feeSummary?.status || "";
      valB = b.feeSummary?.status || "";
    } else if (sortField === "balanceAmount") {
      valA = a.feeSummary?.balanceAmount ?? 0;
      valB = b.feeSummary?.balanceAmount ?? 0;
    }

    if (valA < valB) return sortDirection === "asc" ? -1 : 1;
    if (valA > valB) return sortDirection === "asc" ? 1 : -1;
    return 0;
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col relative">
      {/* Excel Table Toolbar */}
      <div className="p-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
        {/* Filters */}
        <div className="flex items-center space-x-2">
          {/* Class Filter */}
          <select
            value={selectedClassId || ""}
            onChange={(e) => onSelectClassId?.(e.target.value)}
            className="text-xs bg-white border border-slate-300 rounded px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:border-blue-500 shadow-2xs"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Fee Status Filter */}
          <select
            value={selectedFeeStatus || ""}
            onChange={(e) => onSelectFeeStatus?.(e.target.value)}
            className="text-xs bg-white border border-slate-300 rounded px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:border-blue-500 shadow-2xs"
          >
            <option value="">All Fee Statuses</option>
            <option value="PAID">Paid in Full</option>
            <option value="PARTIAL">Partial Payment</option>
            <option value="UNPAID">Unpaid / Defaulter</option>
          </select>

          <span className="text-xs text-slate-400 font-mono pl-1">
            {data.length} records
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center space-x-2">
          <button
            onClick={onPrintList}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded transition-colors shadow-2xs"
            title="Print student roster"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span>Print</span>
          </button>

          <button
            onClick={onExportExcel}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded transition-colors shadow-2xs"
            title="Download formatted Excel sheet"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel Export</span>
          </button>
        </div>
      </div>

      {/* Spreadsheet Container with Sticky Headers */}
      <div className="overflow-x-auto max-h-[640px] relative excel-grid-container">
        <table className="w-full excel-grid text-left border-collapse">
          {/* Sticky Header Row */}
          <thead className="sticky top-0 z-20 shadow-xs">
            <tr className="bg-slate-100">
              {/* Checkbox column */}
              <th className="w-10 px-3 py-2.5 text-center bg-slate-100 border-r border-slate-200">
                <input
                  type="checkbox"
                  checked={data.length > 0 && selectedIds.size === data.length}
                  onChange={handleToggleSelectAll}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                />
              </th>

              {/* Admission Number */}
              <th
                onClick={() => handleSort("admissionNumber")}
                className="px-3 py-2.5 cursor-pointer hover:bg-slate-200/80 transition-colors border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider"
              >
                <div className="flex items-center justify-between">
                  <span>Adm No</span>
                  {sortField === "admissionNumber" ? (
                    sortDirection === "asc" ? <ChevronUp className="w-3 h-3 text-blue-600" /> : <ChevronDown className="w-3 h-3 text-blue-600" />
                  ) : (
                    <ChevronsUpDown className="w-3 h-3 text-slate-400" />
                  )}
                </div>
              </th>

              {/* Student Name */}
              <th
                onClick={() => handleSort("name")}
                className="px-3 py-2.5 cursor-pointer hover:bg-slate-200/80 transition-colors border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider min-w-[180px]"
              >
                <div className="flex items-center justify-between">
                  <span>Student Name (Double click edit)</span>
                  {sortField === "name" ? (
                    sortDirection === "asc" ? <ChevronUp className="w-3 h-3 text-blue-600" /> : <ChevronDown className="w-3 h-3 text-blue-600" />
                  ) : (
                    <ChevronsUpDown className="w-3 h-3 text-slate-400" />
                  )}
                </div>
              </th>

              {/* Class & Section */}
              <th
                onClick={() => handleSort("className")}
                className="px-3 py-2.5 cursor-pointer hover:bg-slate-200/80 transition-colors border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider"
              >
                <div className="flex items-center justify-between">
                  <span>Class & Sec</span>
                  {sortField === "className" ? (
                    sortDirection === "asc" ? <ChevronUp className="w-3 h-3 text-blue-600" /> : <ChevronDown className="w-3 h-3 text-blue-600" />
                  ) : (
                    <ChevronsUpDown className="w-3 h-3 text-slate-400" />
                  )}
                </div>
              </th>

              {/* Roll No */}
              <th className="px-3 py-2.5 border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider w-20">
                Roll No
              </th>

              {/* Father's Name */}
              <th className="px-3 py-2.5 border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider min-w-[150px]">
                Father&apos;s Name
              </th>

              {/* Mobile Phone */}
              <th className="px-3 py-2.5 border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider min-w-[130px]">
                Mobile
              </th>

              {/* Fee Status */}
              <th
                onClick={() => handleSort("feeStatus")}
                className="px-3 py-2.5 cursor-pointer hover:bg-slate-200/80 transition-colors border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider min-w-[120px]"
              >
                <div className="flex items-center justify-between">
                  <span>Fee Status</span>
                  {sortField === "feeStatus" ? (
                    sortDirection === "asc" ? <ChevronUp className="w-3 h-3 text-blue-600" /> : <ChevronDown className="w-3 h-3 text-blue-600" />
                  ) : (
                    <ChevronsUpDown className="w-3 h-3 text-slate-400" />
                  )}
                </div>
              </th>

              {/* Balance */}
              <th
                onClick={() => handleSort("balanceAmount")}
                className="px-3 py-2.5 cursor-pointer hover:bg-slate-200/80 transition-colors border-r border-slate-200 text-slate-700 font-semibold text-xs tracking-wider text-right"
              >
                <div className="flex items-center justify-end space-x-1">
                  <span>Balance</span>
                  {sortField === "balanceAmount" ? (
                    sortDirection === "asc" ? <ChevronUp className="w-3 h-3 text-blue-600" /> : <ChevronDown className="w-3 h-3 text-blue-600" />
                  ) : (
                    <ChevronsUpDown className="w-3 h-3 text-slate-400" />
                  )}
                </div>
              </th>

              {/* Actions */}
              <th className="px-3 py-2.5 text-center text-slate-700 font-semibold text-xs tracking-wider w-16">
                View
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-slate-100 font-mono text-xs">
            {sortedData.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-12 text-center text-slate-400 font-sans">
                  No student records found matching active filters.
                </td>
              </tr>
            ) : (
              sortedData.map((student) => {
                const isSelected = selectedIds.has(student.id);
                const en = student.enrollment;
                const fee = student.feeSummary;

                return (
                  <tr
                    key={student.id}
                    onClick={() => onRowClick?.(student)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? "bg-blue-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    {/* Row Checkbox */}
                    <td
                      onClick={(e) => handleToggleRow(student.id, e)}
                      className="px-3 py-2 text-center border-r border-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                      />
                    </td>

                    {/* Admission No */}
                    <td className="px-3 py-2 font-semibold text-slate-800 border-r border-slate-200 whitespace-nowrap">
                      {student.admissionNumber}
                    </td>

                    {/* Student Name (Inline Editable) */}
                    <td
                      onDoubleClick={(e) =>
                        handleCellDoubleClick(e, student, "name", student.name)
                      }
                      className={`px-3 py-2 border-r border-slate-200 font-sans font-medium text-slate-900 editable ${
                        editingCell?.studentId === student.id && editingCell?.field === "name"
                          ? "editing"
                          : ""
                      }`}
                    >
                      {editingCell?.studentId === student.id && editingCell?.field === "name" ? (
                        <div className="flex items-center px-1">
                          <input
                            ref={inputRef}
                            type="text"
                            value={editingCell.currentValue}
                            onChange={(e) =>
                              setEditingCell({ ...editingCell, currentValue: e.target.value })
                            }
                            onKeyDown={handleKeyDown}
                            onBlur={handleSaveCell}
                            className="w-full text-xs py-1 px-1.5 border-none outline-none font-sans font-medium text-slate-900 bg-white"
                          />
                          <button
                            onClick={handleSaveCell}
                            className="p-1 text-emerald-600 hover:text-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between group">
                          <span>{student.name}</span>
                          <Edit2 className="w-3 h-3 text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      )}
                    </td>

                    {/* Class & Section */}
                    <td className="px-3 py-2 border-r border-slate-200 font-sans whitespace-nowrap">
                      <span className="font-medium text-slate-800">
                        {en ? `${en.className} - ${en.sectionName}` : "Unassigned"}
                      </span>
                    </td>

                    {/* Roll Number (Inline Editable) */}
                    <td
                      onDoubleClick={(e) =>
                        handleCellDoubleClick(
                          e,
                          student,
                          "rollNumber",
                          en?.rollNumber || ""
                        )
                      }
                      className={`px-3 py-2 border-r border-slate-200 editable text-slate-600 ${
                        editingCell?.studentId === student.id &&
                        editingCell?.field === "rollNumber"
                          ? "editing"
                          : ""
                      }`}
                    >
                      {editingCell?.studentId === student.id &&
                      editingCell?.field === "rollNumber" ? (
                        <input
                          ref={inputRef}
                          type="text"
                          value={editingCell.currentValue}
                          onChange={(e) =>
                            setEditingCell({
                              ...editingCell,
                              currentValue: e.target.value,
                            })
                          }
                          onKeyDown={handleKeyDown}
                          onBlur={handleSaveCell}
                          className="w-full text-xs py-1 px-1.5 border-none outline-none bg-white font-mono"
                        />
                      ) : (
                        <span>{en?.rollNumber || "—"}</span>
                      )}
                    </td>

                    {/* Father's Name */}
                    <td className="px-3 py-2 border-r border-slate-200 font-sans text-slate-700">
                      {student.fatherName}
                    </td>

                    {/* Mobile Number */}
                    <td className="px-3 py-2 border-r border-slate-200 font-mono text-slate-700">
                      {student.mobile}
                    </td>

                    {/* Fee Status Badge */}
                    <td className="px-3 py-2 border-r border-slate-200 font-sans whitespace-nowrap">
                      {fee ? (
                        fee.status === "PAID" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Paid in Full
                          </span>
                        ) : fee.status === "PARTIAL" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            Partial Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            Unpaid
                          </span>
                        )
                      ) : (
                        <span className="text-slate-400 text-xs">No Fee</span>
                      )}
                    </td>

                    {/* Balance */}
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-mono font-medium text-slate-900 whitespace-nowrap">
                      {fee ? formatCurrency(fee.balanceAmount, currencySymbol) : "—"}
                    </td>

                    {/* View & Delete Action */}
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center space-x-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onRowClick?.(student);
                          }}
                          className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                          title="View complete profile drawer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteStudent?.(student);
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                          title="Delete student record"
                        >
                          <Trash2 className="w-4 h-4 text-rose-500" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Floating Sticky Bottom Bulk Action Bar (Excel style) */}
      {selectedIds.size > 0 && (
        <div className="no-print absolute bottom-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-5 py-2.5 rounded-xl shadow-2xl flex items-center space-x-4 border border-slate-700 z-30 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="text-xs font-medium">
            <span className="font-bold text-blue-400 mr-1">{selectedIds.size}</span>
            {selectedIds.size === 1 ? "student selected" : "students selected"}
          </div>

          <div className="h-4 w-px bg-slate-700" />

          {/* Promote / Transfer */}
          <button
            onClick={() => onBulkPromote?.(Array.from(selectedIds))}
            className="flex items-center space-x-1.5 text-xs font-semibold px-2.5 py-1 bg-blue-600 hover:bg-blue-500 rounded transition-colors"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>Promote Class</span>
          </button>

          {/* Delete */}
          <button
            onClick={() => onBulkArchive?.(Array.from(selectedIds))}
            className="flex items-center space-x-1.5 text-xs font-semibold px-2.5 py-1 bg-rose-600 hover:bg-rose-500 rounded transition-colors text-white"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>

          {/* Deselect */}
          <button
            onClick={() => setSelectedIds(new Set())}
            className="p-1 text-slate-400 hover:text-white rounded"
            title="Deselect all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
