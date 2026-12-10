import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyLicenseKey, getMachineFingerprint } from "@/lib/licensing";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { licenseKey, schoolCode } = body;

    if (!licenseKey) {
      return NextResponse.json(
        { success: false, error: "License key is required" },
        { status: 400 }
      );
    }

    // Find the school tenant
    const tenant = schoolCode
      ? await prisma.tenant.findUnique({ where: { code: schoolCode.trim().toUpperCase() } })
      : await prisma.tenant.findFirst({ orderBy: { createdAt: "desc" } });

    if (!tenant) {
      return NextResponse.json(
        { success: false, error: "No school registration found to activate" },
        { status: 404 }
      );
    }

    const currentHw = getMachineFingerprint();

    // Verify cryptographic digital signature using Super Admin Public Key
    const verification = verifyLicenseKey(licenseKey.trim(), tenant.code, currentHw);

    if (!verification.valid || !verification.payload) {
      return NextResponse.json(
        {
          success: false,
          error: `Activation failed: ${verification.error || "Cryptographic signature rejected."}`,
        },
        { status: 403 }
      );
    }

    const payload = verification.payload;
    const expiresAt =
      payload.validUntil === "PERPETUAL" ? null : new Date(payload.validUntil);

    // Unlock and approve tenant
    const updatedTenant = await prisma.tenant.update({
      where: { id: tenant.id },
      data: {
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        approvedAt: new Date(),
        licenseKey: licenseKey.trim(),
        licenseExpiresAt: expiresAt,
        maxStudents: payload.maxStudents || 1000,
        subscriptionStatus: "ACTIVE",
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        tenantId: tenant.id,
        action: "LICENSE_ACTIVATED",
        entityType: "TENANT",
        entityId: tenant.id,
        detailsJson: JSON.stringify({
          plan: payload.plan,
          maxStudents: payload.maxStudents,
          licenseId: payload.licenseId,
          validUntil: payload.validUntil,
          verifiedAt: new Date().toISOString(),
        }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `School '${tenant.name}' has been successfully approved and activated!`,
      tenant: {
        id: updatedTenant.id,
        name: updatedTenant.name,
        code: updatedTenant.code,
        activationStatus: updatedTenant.activationStatus,
        superAdminApproved: updatedTenant.superAdminApproved,
        plan: payload.plan,
        validUntil: payload.validUntil,
      },
    });
  } catch (err: any) {
    console.error("Activation error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to activate license" },
      { status: 500 }
    );
  }
}
