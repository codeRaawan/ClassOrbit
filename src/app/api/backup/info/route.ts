import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { getAppConfig, getDefaultStorageDirectory } from "@/lib/licensing";
import { prisma } from "@/lib/prisma";
import fs from "fs";
import path from "path";

export async function GET(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "tenant:settings");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const config = getAppConfig();
    const defaultDir = getDefaultStorageDirectory();
    const dbPath = config?.databaseFile || path.join(process.cwd(), "prisma", "dev.db");

    let fileExists = false;
    let fileSizeBytes = 0;
    let lastModified: string | null = null;

    if (fs.existsSync(dbPath)) {
      fileExists = true;
      const stats = fs.statSync(dbPath);
      fileSizeBytes = stats.size;
      lastModified = stats.mtime.toISOString();
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        _count: {
          select: {
            students: true,
            payments: true,
            receipts: true,
            users: true,
          },
        },
      },
    });

    return NextResponse.json({
      success: true,
      databaseFile: dbPath,
      exists: fileExists,
      sizeBytes: fileSizeBytes,
      sizeFormatted: `${(fileSizeBytes / 1024).toFixed(1)} KB`,
      lastModified,
      counts: tenant?._count || null,
      schoolCode: tenant?.code || "SCHOOL",
      schoolName: tenant?.name || "ClassOrbit Institution",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch backup info" },
      { status: 500 }
    );
  }
}
