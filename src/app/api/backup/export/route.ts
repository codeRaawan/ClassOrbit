import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { getAppConfig } from "@/lib/licensing";
import { prisma } from "@/lib/prisma";
import fs from "fs";
import path from "path";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "tenant:settings");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const config = getAppConfig();
    const dbPath = config?.databaseFile || path.join(process.cwd(), "prisma", "dev.db");

    if (!fs.existsSync(dbPath)) {
      return NextResponse.json(
        { success: false, error: "Database file not found on disk" },
        { status: 404 }
      );
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { code: true, name: true },
    });

    const fileBuffer = fs.readFileSync(dbPath);
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const schoolCode = (tenant?.code || "SCHOOL").toUpperCase();
    const filename = `ClassOrbit_Backup_${schoolCode}_${timestamp}.orbitbackup`;

    // Record audit log
    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.userId,
        action: "BACKUP_EXPORT",
        entityType: "DATABASE",
        entityId: tenantId,
        detailsJson: JSON.stringify({
          filename,
          sizeBytes: fileBuffer.length,
          exportedBy: user.email,
        }),
      },
    });

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(fileBuffer.length),
        "X-ClassOrbit-Backup-Code": schoolCode,
        "X-ClassOrbit-Backup-Date": new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.error("Backup export error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to export backup" },
      { status: 500 }
    );
  }
}
