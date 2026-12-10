import { NextRequest, NextResponse } from "next/server";
import { requireAuth, enforceTenantIsolation } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAuth(req, "class:manage");
  if (errorResponse) return errorResponse;

  const tenantId = enforceTenantIsolation(user);

  try {
    const body = await req.json();
    const { classId, name, capacity = 40 } = body;

    if (!classId || !name) {
      return NextResponse.json(
        { success: false, error: "Class ID and Section name are required" },
        { status: 400 }
      );
    }

    // Verify class belongs to tenant
    const cls = await prisma.class.findFirst({
      where: { id: classId, tenantId },
    });
    if (!cls) {
      return NextResponse.json(
        { success: false, error: "Class not found in this institution" },
        { status: 404 }
      );
    }

    const cleanName = name.trim();

    // Check duplicate
    const existing = await prisma.section.findFirst({
      where: { classId, name: cleanName },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Section '${cleanName}' already exists in this class` },
        { status: 409 }
      );
    }

    const section = await prisma.section.create({
      data: {
        tenantId,
        classId,
        name: cleanName,
        capacity: Number(capacity) || 40,
      },
    });

    return NextResponse.json({ success: true, section });
  } catch (err: unknown) {
    console.error("Create section error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to create section" },
      { status: 500 }
    );
  }
}
