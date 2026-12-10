import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { getAppConfig } from "@/lib/licensing";
import { prisma } from "@/lib/prisma";
import fs from "fs";
import path from "path";

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "tenant:settings");
  if (errorResponse) return errorResponse;

  if (user.role !== "PRINCIPAL" && user.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { success: false, error: "Only the Principal can restore the school database" },
      { status: 403 }
    );
  }

  const tenantId = enforceTenantIsolation(user);

  try {
    const formData = await req.formData();
    const file = formData.get("backupFile") as File | null;

    if (!file) {
      return NextResponse.json(
        { success: false, error: "No backup file provided" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Validate SQLite Magic Header (First 16 bytes: "SQLite format 3\0")
    const magicHeader = buffer.slice(0, 16).toString("utf-8");
    if (!magicHeader.startsWith("SQLite format 3")) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid backup file: File is corrupted or not a valid ClassOrbit SQLite database backup.",
        },
        { status: 400 }
      );
    }

    const config = getAppConfig();
    const dbPath = config?.databaseFile || path.join(process.cwd(), "prisma", "dev.db");

    // Create an emergency pre-restore safety copy if live database exists
    if (fs.existsSync(dbPath)) {
      const safetyCopy = `${dbPath}.pre_restore_${Date.now()}.bak`;
      try {
        fs.copyFileSync(dbPath, safetyCopy);
      } catch (err) {
        console.warn("Could not create emergency safety backup:", err);
      }
    }

    // Write restored database file
    fs.writeFileSync(dbPath, buffer);

    return NextResponse.json({
      success: true,
      message: "Database successfully restored from backup! Application state is restored.",
      restoredFileName: file.name,
      fileSizeBytes: buffer.length,
    });
  } catch (err: any) {
    console.error("Backup restore error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to restore backup" },
      { status: 500 }
    );
  }
}
