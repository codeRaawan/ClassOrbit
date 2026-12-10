"use client";

import React, { useState, useRef } from "react";
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle,
  ArrowRight,
  RefreshCw,
  FileText,
  Check,
  AlertCircle,
} from "lucide-react";
import { ExcelImportRow } from "@/types";

interface StudentImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess: () => void;
  activeSessionId?: string;
}

export default function StudentImportModal({
  isOpen,
  onClose,
  onImportSuccess,
  activeSessionId,
}: StudentImportModalProps) {
  const [step, setStep] = useState<number>(1);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [parseResult, setParseResult] = useState<{
    fileName: string;
    rawHeaders: string[];
    columnMapping: Record<string, string>;
    parsedRows: ExcelImportRow[];
    stats: { totalRows: number; validRows: number; invalidRows: number };
  } | null>(null);
  const [importSummary, setImportSummary] = useState<{
    totalSubmitted: number;
    successfulImported: number;
    failedCount: number;
    failedRows: any[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    window.location.href = "/api/students/import/template";
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      await parseFile(selected);
    }
  };

  const parseFile = async (selectedFile: File) => {
    setUploading(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/students/import/parse", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to parse spreadsheet");
      }

      setParseResult(data);
      setStep(2); // Go to Preview & Validation step
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to process file");
    } finally {
      setUploading(false);
    }
  };

  const handleCommitImport = async () => {
    if (!parseResult) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      // Send valid rows to be committed atomically
      const validRows = parseResult.parsedRows.filter((r) => r.isValid);

      const res = await fetch("/api/students/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: validRows,
          fileName: parseResult.fileName,
          sessionId: activeSessionId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to complete bulk import");
      }

      setImportSummary(data.summary);
      setStep(3); // Summary step
      onImportSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || "Error saving records to database");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Bulk Excel Student Import
              </h3>
              <p className="text-xs text-slate-500">
                Validated 10-step spreadsheet onboarding engine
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

        {/* Wizard Steps Indicator */}
        <div className="px-6 py-2.5 bg-white border-b border-slate-100 flex items-center space-x-4 text-xs font-semibold">
          <span
            className={`flex items-center space-x-1.5 ${
              step >= 1 ? "text-blue-600" : "text-slate-400"
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-blue-100 flex items-center justify-center text-[10px]">
              1
            </span>
            <span>Upload & Parse</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span
            className={`flex items-center space-x-1.5 ${
              step >= 2 ? "text-blue-600" : "text-slate-400"
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-blue-100 flex items-center justify-center text-[10px]">
              2
            </span>
            <span>Validate & Preview</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
          <span
            className={`flex items-center space-x-1.5 ${
              step === 3 ? "text-blue-600" : "text-slate-400"
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-blue-100 flex items-center justify-center text-[10px]">
              3
            </span>
            <span>Import Summary</span>
          </span>
        </div>

        {/* Error Notification */}
        {errorMsg && (
          <div className="m-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* STEP 1: Upload & Parse */}
        {step === 1 && (
          <div className="p-8 space-y-6 overflow-y-auto">
            {/* Download Template Banner */}
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-blue-950">
                  Step 1: Download Standard Template
                </div>
                <div className="text-xs text-blue-800">
                  Get the official spreadsheet template with preconfigured columns and sample records.
                </div>
              </div>
              <button
                onClick={handleDownloadTemplate}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .XLSX</span>
              </button>
            </div>

            {/* Drop Zone */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-blue-50/20"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-slate-800">
                Click or drag & drop student spreadsheet
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Supports Excel (.xlsx, .xls) and CSV. Preserves leading zeros on phone numbers.
              </div>
              {uploading && (
                <div className="mt-4 flex items-center space-x-2 text-xs font-medium text-blue-600">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Reading and validating rows...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: Validate & Preview */}
        {step === 2 && parseResult && (
          <div className="p-6 space-y-4 overflow-y-auto flex-1">
            {/* Stats Bar */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] text-slate-500 font-semibold uppercase">Total Rows Found</div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">{parseResult.stats.totalRows}</div>
              </div>
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <div className="text-[10px] text-emerald-700 font-semibold uppercase">Valid Ready to Import</div>
                <div className="text-lg font-bold text-emerald-800 mt-0.5">{parseResult.stats.validRows}</div>
              </div>
              <div className="p-3 bg-rose-50 rounded-xl border border-rose-200">
                <div className="text-[10px] text-rose-700 font-semibold uppercase">Invalid / Duplicate Errors</div>
                <div className="text-lg font-bold text-rose-800 mt-0.5">{parseResult.stats.invalidRows}</div>
              </div>
            </div>

            {/* Preview Spreadsheet Table */}
            <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-[360px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 text-slate-600 font-semibold w-12 text-center">Row</th>
                    <th className="px-3 py-2 text-slate-600 font-semibold w-24">Status</th>
                    <th className="px-3 py-2 text-slate-600 font-semibold">Student Name</th>
                    <th className="px-3 py-2 text-slate-600 font-semibold">Father Name</th>
                    <th className="px-3 py-2 text-slate-600 font-semibold">Class - Sec</th>
                    <th className="px-3 py-2 text-slate-600 font-semibold">Mobile</th>
                    <th className="px-3 py-2 text-slate-600 font-semibold">Validation Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parseResult.parsedRows.map((r, idx) => (
                    <tr
                      key={idx}
                      className={r.isValid ? "hover:bg-slate-50" : "bg-rose-50/60 hover:bg-rose-50"}
                    >
                      <td className="px-3 py-2 font-mono text-center text-slate-400">{r.rowIdx}</td>
                      <td className="px-3 py-2">
                        {r.isValid ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            Valid
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-800">
                            Error
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">{r.studentName || "—"}</td>
                      <td className="px-3 py-2 text-slate-700">{r.fatherName || "—"}</td>
                      <td className="px-3 py-2 text-slate-800">
                        {r.className} - {r.sectionName}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">{r.mobile || "—"}</td>
                      <td className="px-3 py-2 text-[11px]">
                        {r.isValid ? (
                          <span className="text-emerald-700">All rules verified</span>
                        ) : (
                          <span className="text-rose-700 font-medium">
                            {r.errors?.join("; ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer Action Bar */}
            <div className="pt-2 flex items-center justify-between border-t border-slate-100">
              <button
                onClick={() => setStep(1)}
                className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
              >
                Choose Another File
              </button>

              <button
                onClick={handleCommitImport}
                disabled={parseResult.stats.validRows === 0 || committing}
                className="flex items-center space-x-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs"
              >
                {committing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Importing into Database...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Confirm Import ({parseResult.stats.validRows} Students)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Summary */}
        {step === 3 && importSummary && (
          <div className="p-8 space-y-6 text-center overflow-y-auto">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle className="w-9 h-9" />
            </div>

            <div>
              <h4 className="text-lg font-bold text-slate-900">
                Bulk Import Completed Successfully!
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Database transactional insertion finished. Students are now active in the directory.
              </p>
            </div>

            <div className="max-w-md mx-auto grid grid-cols-2 gap-4">
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200">
                <div className="text-xs text-emerald-700 font-semibold uppercase">Imported Records</div>
                <div className="text-2xl font-black text-emerald-800 mt-1">
                  {importSummary.successfulImported}
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-xs text-slate-600 font-semibold uppercase">Skipped / Failed</div>
                <div className="text-2xl font-black text-slate-700 mt-1">
                  {importSummary.failedCount}
                </div>
              </div>
            </div>

            <div className="pt-4">
              <button
                onClick={onClose}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm"
              >
                Close and View Student Roster
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
