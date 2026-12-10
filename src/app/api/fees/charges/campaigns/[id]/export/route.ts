import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);
  const campaignId = params.id;

  const campaign = await prisma.bulkFeeAdjustment.findFirst({
    where: { id: campaignId, tenantId },
    include: {
      class: true,
      section: true,
      category: true,
      session: true,
      createdByUser: {
        select: { name: true, role: true },
      },
    },
  });

  if (!campaign) {
    return NextResponse.json(
      { success: false, error: "Campaign not found" },
      { status: 404 }
    );
  }

  let auditRecords: any[] = [];
  if (campaign.resultsJson) {
    try {
      auditRecords = JSON.parse(campaign.resultsJson);
    } catch {
      auditRecords = [];
    }
  }

  // Build CSV content
  const headers = [
    "Admission Number",
    "Student Name",
    "Class",
    "Section",
    "Charge Title",
    "Amount (INR)",
    "Billing Month",
    "Due Date",
    "Status",
    "Reason / Remarks",
    "Obligation ID",
  ];

  const escapeCsv = (val: any) => {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = auditRecords.map((r) => [
    escapeCsv(r.admissionNumber || ""),
    escapeCsv(r.studentName || ""),
    escapeCsv(r.className || campaign.class?.name || ""),
    escapeCsv(r.sectionName || campaign.section?.name || "All Sections"),
    escapeCsv(campaign.title),
    escapeCsv(r.amount !== undefined ? r.amount : campaign.amount),
    escapeCsv(campaign.feeMonth || "N/A"),
    escapeCsv(campaign.dueDate ? new Date(campaign.dueDate).toISOString().split("T")[0] : "N/A"),
    escapeCsv(r.status || "SUCCESS"),
    escapeCsv(r.reason || ""),
    escapeCsv(r.obligationId || ""),
  ]);

  const csvContent = [headers.map(escapeCsv).join(","), ...rows.map((row) => row.join(","))].join("\r\n");

  const safeFilename = `Bulk_Charge_${campaign.title.replace(/[^a-zA-Z0-9]/g, "_")}_${new Date().toISOString().split("T")[0]}.csv`;

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
    },
  });
}
