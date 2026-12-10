"use client";

import React, { useState, useEffect } from "react";
import { X, Printer, Download, CheckCircle, School, ShieldCheck, Bus, FileDown } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";

interface ReceiptModalProps {
  receiptNumber: string | null;
  onClose: () => void;
}

export default function ReceiptModal({ receiptNumber, onClose }: ReceiptModalProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);

  useEffect(() => {
    if (receiptNumber) {
      fetchReceipt(receiptNumber);
    } else {
      setData(null);
    }
  }, [receiptNumber]);

  const fetchReceipt = async (rNo: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/fees/receipts/${encodeURIComponent(rNo)}`);
      if (res.ok) {
        const json = await res.json();
        setData(json.receipt);
      }
    } catch (e) {
      console.error("Fetch receipt failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const getFullReceiptHtml = () => {
    const printContent = document.getElementById("printable-receipt");
    if (!printContent) return "";

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Fee Receipt - ${receiptNumber}</title>
    <style>
      @page { size: A4 portrait; margin: 10mm; }
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
      body { background: #fff; color: #0f172a; padding: 12px; font-size: 12px; line-height: 1.5; }
      .border { border: 1px solid #cbd5e1; }
      .border-b { border-bottom: 1px solid #e2e8f0; }
      .border-t { border-top: 1px solid #e2e8f0; }
      .rounded-xl { border-radius: 12px; }
      .rounded-lg { border-radius: 8px; }
      .rounded { border-radius: 4px; }
      .p-6 { padding: 24px; }
      .pb-4 { padding-bottom: 16px; }
      .pt-3 { padding-top: 12px; }
      .pt-6 { padding-top: 24px; }
      .py-2 { padding-top: 8px; padding-bottom: 8px; }
      .py-4 { padding-top: 16px; padding-bottom: 16px; }
      .px-2 { padding-left: 8px; padding-right: 8px; }
      .px-4 { padding-left: 16px; padding-right: 16px; }
      .py-0\\.5 { padding-top: 2px; padding-bottom: 2px; }
      .py-1\\.5 { padding-top: 6px; padding-bottom: 6px; }
      .p-2\\.5 { padding: 10px; }
      .mt-0\\.5 { margin-top: 2px; }
      .mt-1 { margin-top: 4px; }
      .mt-2 { margin-top: 8px; }
      .mt-4 { margin-top: 16px; }
      .mt-10 { margin-top: 40px; }
      .mb-1 { margin-bottom: 4px; }
      .ml-2 { margin-left: 8px; }
      .relative { position: relative; }
      .absolute { position: absolute; }
      .right-8 { right: 32px; }
      .top-16 { top: 64px; }
      .flex { display: flex; }
      .inline-block { display: inline-block; }
      .block { display: block; }
      .items-center { align-items: center; }
      .items-end { align-items: flex-end; }
      .justify-between { justify-content: space-between; }
      .space-x-1 > * + * { margin-left: 4px; }
      .space-x-3 > * + * { margin-left: 12px; }
      .space-y-1\\.5 > * + * { margin-top: 6px; }
      .grid { display: grid; }
      .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .gap-4 { gap: 16px; }
      .text-right { text-align: right; }
      .text-center { text-align: center; }
      .text-left { text-align: left; }
      .font-bold { font-weight: 700; }
      .font-black { font-weight: 900; }
      .font-semibold { font-weight: 600; }
      .font-medium { font-weight: 500; }
      .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      .text-xs { font-size: 11px; }
      .text-sm { font-size: 13px; }
      .text-base { font-size: 15px; }
      .text-lg { font-size: 17px; }
      .text-3xl { font-size: 24px; }
      .text-\\[10px\\] { font-size: 10px; }
      .text-\\[11px\\] { font-size: 11px; }
      .text-slate-900, .text-slate-950 { color: #0f172a; }
      .text-slate-800 { color: #1e293b; }
      .text-slate-700 { color: #334155; }
      .text-slate-600 { color: #475569; }
      .text-slate-500 { color: #64748b; }
      .text-slate-400 { color: #94a3b8; }
      .text-blue-700, .text-blue-600, .text-blue-800 { color: #1d4ed8; }
      .text-emerald-700, .text-emerald-800 { color: #047857; }
      .text-rose-600 { color: #e11d48; }
      .bg-slate-50 { background-color: #f8fafc; }
      .bg-blue-50 { background-color: #eff6ff; }
      .bg-blue-600 { background-color: #2563eb; color: #fff; }
      .w-12 { width: 48px; }
      .h-12 { height: 48px; }
      .w-36 { width: 144px; }
      .w-full { width: 100%; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      th, td { padding: 6px 0; }
      .divide-y > * + * { border-top: 1px solid #f1f5f9; }
      .uppercase { text-transform: uppercase; }
      .tracking-tight { letter-spacing: -0.025em; }
      .tracking-widest { letter-spacing: 0.1em; }
      .rotate-\\[-12deg\\] { transform: rotate(-12deg); }
      .select-none { user-select: none; }
      .pointer-events-none { pointer-events: none; }
      img { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>
    ${printContent.innerHTML}
  </body>
</html>`;
  };

  const handleSavePdf = async () => {
    const html = getFullReceiptHtml();
    if (!html) return;

    if (typeof window !== "undefined" && (window as any).electronAPI?.savePdf) {
      setSavingPdf(true);
      try {
        await (window as any).electronAPI.savePdf({
          title: `Receipt_${receiptNumber || "official"}`,
          html,
        });
      } catch (e) {
        console.error("Save PDF error:", e);
      } finally {
        setSavingPdf(false);
      }
      return;
    }

    // Web fallback: standard print dialog (which has Microsoft Print to PDF)
    handlePrint();
  };

  const handlePrint = () => {
    const html = getFullReceiptHtml();
    if (!html) {
      window.print();
      return;
    }

    const printWindow = window.open("", "_blank", "width=850,height=900");
    if (printWindow) {
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 400);
      return;
    }

    document.body.classList.add("printing-receipt");
    window.print();
    setTimeout(() => {
      document.body.classList.remove("printing-receipt");
    }, 1000);
  };

  if (!receiptNumber) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[95vh]">
        {/* Top Control Bar */}
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 no-print flex-shrink-0">
          <div>
            <span className="text-xs font-bold text-slate-800 font-mono">
              Receipt: {receiptNumber}
            </span>
            <span className="text-[11px] text-slate-500 ml-2 hidden sm:inline">
              (Preview &amp; Export)
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleSavePdf}
              disabled={savingPdf}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
              title="Save directly as PDF without printer dialog"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{savingPdf ? "Saving PDF..." : "Save PDF"}</span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
              title="Send to physical printer or print preview"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Paper */}
        <div className="p-8 overflow-y-auto flex-1 bg-white" id="printable-receipt">
          {loading || !data ? (
            <div className="p-12 text-center text-xs text-slate-500">
              Loading official receipt document...
            </div>
          ) : (
            <div className="border border-slate-300 rounded-xl p-6 relative">
              {/* Official Paid Watermark Stamp */}
              <div className="absolute right-8 top-16 border-4 border-emerald-600/30 text-emerald-700/40 font-black text-3xl px-4 py-1.5 rounded-lg rotate-[-12deg] pointer-events-none select-none tracking-widest uppercase">
                PAID &amp; VERIFIED
              </div>

              {/* Institution Header */}
              <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  {data.institution.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.institution.logoUrl}
                      alt={data.institution.name}
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
                      <School className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <h2 className="text-lg font-black text-slate-900 tracking-tight">
                      {data.institution.name}
                    </h2>
                    <p className="text-xs text-slate-500 max-w-sm">
                      {data.institution.address || "Main Institutional Campus"}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                      Phone: {data.institution.phone || "+91 98765 43210"} • Email: {data.institution.email || "accounts@school.com"}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest block">
                    Official Fee Receipt
                  </span>
                  <span className="text-sm font-bold font-mono text-blue-700 block mt-0.5">
                    {data.receiptNumber}
                  </span>
                  <span className="text-xs text-slate-500 block mt-0.5">
                    Date: {formatDate(data.issuedAt)}
                  </span>
                  {data.feeMonth && (
                    <span className="inline-block mt-1 px-2 py-0.5 bg-blue-50 text-blue-800 font-bold text-[11px] rounded border border-blue-200">
                      Billing Month: {data.feeMonth}
                    </span>
                  )}
                </div>
              </div>

              {/* Student Demographics Grid */}
              <div className="grid grid-cols-2 gap-4 py-4 border-b border-slate-200 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Student Name</div>
                  <div className="font-bold text-slate-900 text-sm">{data.student.name}</div>
                  <div className="text-slate-600 mt-1">Father: {data.student.fatherName}</div>
                  <div className="text-slate-600 font-mono">Mobile: {data.student.mobile}</div>
                  <div className="text-slate-600 mt-1 flex items-center space-x-1">
                    <Bus className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      Commute: <strong className="font-semibold text-slate-800">{data.student.commuteMethod?.replace("_", " ") || "SELF"}</strong>
                      {data.student.transportStop && <span> ({data.student.transportStop})</span>}
                      {Number(data.student.transportFee) > 0 && (
                        <span className="text-amber-800 font-bold ml-1">• ₹{data.student.transportFee}/mo</span>
                      )}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Academic Enrollment</div>
                  <div className="font-bold text-slate-900">
                    {data.student.className} — {data.student.sectionName}
                  </div>
                  <div className="text-slate-600 mt-1">
                    Admission No: <span className="font-mono font-semibold">{data.student.admissionNumber}</span>
                  </div>
                  <div className="text-slate-600">
                    Roll No: <span className="font-mono font-semibold">{data.student.rollNumber}</span> • Session: {data.student.sessionName}
                  </div>
                </div>
              </div>

              {/* Fee Breakdown Table / Multi-Month Allocation Breakdown */}
              <div className="py-4">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold text-[11px]">
                      <th className="py-2 text-left">Description / Allocated Billing Period</th>
                      <th className="py-2 text-right">Amount ({data.institution.currencySymbol})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {data.allocations && data.allocations.length > 0 ? (
                      data.allocations.map((al: any, i: number) => (
                        <tr key={i}>
                          <td className="py-2 text-slate-800">
                            <span className="font-bold">Fee Allocation — Month: {al.month}</span>
                            {al.balanceRemaining > 0 ? (
                              <span className="text-[10px] text-amber-600 ml-2">(Partial, Bal: {formatCurrency(al.balanceRemaining, data.institution.currencySymbol)})</span>
                            ) : (
                              <span className="text-[10px] text-emerald-600 ml-2">(Fully Cleared ✓)</span>
                            )}
                          </td>
                          <td className="py-2 text-right font-mono text-slate-900 font-bold">
                            {formatCurrency(al.amount, data.institution.currencySymbol)}
                          </td>
                        </tr>
                      ))
                    ) : data.breakdown.items.length > 0 ? (
                      data.breakdown.items.map((it: any, i: number) => (
                        <tr key={i}>
                          <td className="py-2 text-slate-800">{it.category} ({it.frequency})</td>
                          <td className="py-2 text-right font-mono text-slate-900">
                            {formatCurrency(it.amount, data.institution.currencySymbol)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td className="py-2 text-slate-800">{data.breakdown.structureName}</td>
                        <td className="py-2 text-right font-mono text-slate-900">
                          {formatCurrency(data.breakdown.baseAmount, data.institution.currencySymbol)}
                        </td>
                      </tr>
                    )}
                    {Number(data.metadata?.advanceCreditCreated || (data.advanceCredits?.[0]?.amount)) > 0 && (
                      <tr className="bg-emerald-50/60 text-emerald-900 font-semibold">
                        <td className="py-2 pl-2">
                          ★ Advance Credit Retained (Credited to Student Advance Ledger)
                        </td>
                        <td className="py-2 pr-2 text-right font-mono text-emerald-800">
                          + {formatCurrency(data.metadata?.advanceCreditCreated || data.advanceCredits[0].amount, data.institution.currencySymbol)}
                        </td>
                      </tr>
                    )}
                    {Number(data.metadata?.creditApplied) > 0 && (
                      <tr className="bg-blue-50/60 text-blue-900 font-semibold">
                        <td className="py-2 pl-2">
                          ⟲ Prior Advance Credit Applied Towards Obligations
                        </td>
                        <td className="py-2 pr-2 text-right font-mono text-blue-800">
                          - {formatCurrency(data.metadata.creditApplied, data.institution.currencySymbol)}
                        </td>
                      </tr>
                    )}
                    {Number(data.student.transportFee) > 0 && (!data.allocations || data.allocations.length === 0) && (
                      <tr className="text-amber-900 font-semibold bg-amber-50/40">
                        <td className="py-2 pl-2">
                          Monthly Commute &amp; Transport Fee ({data.student.commuteMethod?.replace("_", " ") || "Bus"})
                        </td>
                        <td className="py-2 pr-2 text-right font-mono">
                          {formatCurrency(data.student.transportFee, data.institution.currencySymbol)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Total Calculation Summary */}
              <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Gross Month / Session Fee</span>
                  <span className="font-mono">{formatCurrency(data.breakdown.baseAmount, data.institution.currencySymbol)}</span>
                </div>

                {data.breakdown.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount / Concession ({data.breakdown.concessionReason || "Scholarship"})</span>
                    <span className="font-mono">-{formatCurrency(data.breakdown.discountAmount, data.institution.currencySymbol)}</span>
                  </div>
                )}

                <div className="flex justify-between text-slate-800 font-medium">
                  <span>Net Payable Amount</span>
                  <span className="font-mono">{formatCurrency(data.breakdown.netPayable, data.institution.currencySymbol)}</span>
                </div>

                <div className="flex justify-between items-center text-sm font-bold text-slate-950 bg-slate-50 p-2.5 rounded-lg border border-slate-200 mt-2">
                  <span>AMOUNT PAID IN THIS RECEIPT</span>
                  <span className="text-base text-blue-700 font-mono">
                    {formatCurrency(data.amount, data.institution.currencySymbol)}
                  </span>
                </div>

                <div className="flex justify-between text-slate-600 pt-1 text-[11px]">
                  <span>Total Paid to Date: <strong className="font-mono">{formatCurrency(data.breakdown.totalPaidSoFar, data.institution.currencySymbol)}</strong></span>
                  <span>Remaining Outstanding Balance: <strong className="font-mono text-rose-600">{formatCurrency(data.breakdown.remainingBalance, data.institution.currencySymbol)}</strong></span>
                </div>
              </div>

              {/* Payment Method Details */}
              <div className="mt-4 p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs flex justify-between text-slate-600">
                <div>
                  Payment Mode: <span className="font-bold text-slate-900">{data.paymentMethod}</span>
                  {data.transactionRef && (
                    <span className="ml-2 font-mono text-slate-500">Ref: {data.transactionRef}</span>
                  )}
                </div>
                {data.notes && <div className="italic">Notes: {data.notes}</div>}
              </div>

              {/* Signatures Footer */}
              <div className="mt-10 pt-6 border-t border-slate-200 flex justify-between items-end text-xs text-slate-500">
                <div>
                  <div className="font-medium text-slate-800">Collected by: {data.issuedBy}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">System Generated Electronic Audit Copy</div>
                </div>

                <div className="text-center">
                  <div className="w-36 border-b border-slate-400 mb-1" />
                  <span className="text-[10px] font-semibold text-slate-500 uppercase">
                    Authorized Signatory
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
