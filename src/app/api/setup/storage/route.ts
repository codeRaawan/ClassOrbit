import { NextRequest, NextResponse } from "next/server";
import { getAppConfig, saveAppConfig, getDefaultStorageDirectory } from "@/lib/licensing";
import fs from "fs";
import path from "path";

export async function GET() {
  const config = getAppConfig();
  const defaultDir = getDefaultStorageDirectory();

  return NextResponse.json({
    success: true,
    isConfigured: !!config,
    currentDirectory: config?.storageDirectory || defaultDir,
    defaultDirectory: defaultDir,
    databaseFile: config?.databaseFile || path.join(defaultDir, "classorbit.db"),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { storageDirectory } = body;

    const targetDir = storageDirectory ? storageDirectory.trim() : getDefaultStorageDirectory();

    // Verify or create folder
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // Test write permission
    const testFile = path.join(targetDir, ".write_test");
    fs.writeFileSync(testFile, "test", "utf-8");
    fs.unlinkSync(testFile);

    const config = saveAppConfig(targetDir);

    return NextResponse.json({
      success: true,
      message: `Database storage location set to: ${targetDir}`,
      config,
    });
  } catch (err: any) {
    console.error("Storage config error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to configure storage directory" },
      { status: 500 }
    );
  }
}
