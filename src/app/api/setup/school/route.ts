import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { createActivationRequestToken, getMachineFingerprint } from "@/lib/licensing";
import fs from "fs";
import path from "path";

export async function GET() {
  try {
    const tenant = await prisma.tenant.findFirst({
      include: {
        users: {
          where: { role: "PRINCIPAL" },
          select: { name: true, email: true },
        },
      },
    });

    const hardwareId = getMachineFingerprint();

    if (!tenant) {
      return NextResponse.json({
        success: true,
        isSetupCompleted: false,
        hardwareId,
      });
    }

    let activationRequestToken: string | null = null;
    if (tenant.activationStatus === "PENDING_APPROVAL") {
      activationRequestToken = createActivationRequestToken({
        schoolName: tenant.name,
        schoolCode: tenant.code,
        principalName: tenant.users[0]?.name || "Principal",
        principalEmail: tenant.users[0]?.email || tenant.email || "principal@school.com",
      });
    }

    return NextResponse.json({
      success: true,
      isSetupCompleted: true,
      hardwareId,
      activationRequestToken,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        code: tenant.code,
        logoUrl: tenant.logoUrl,
        activationStatus: tenant.activationStatus,
        superAdminApproved: tenant.superAdminApproved,
        principal: tenant.users[0] || null,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to check setup status" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      schoolName,
      schoolCode,
      address,
      phone,
      email,
      currency = "INR",
      currencySymbol = "₹",
      logoUrl,
      principalName,
      principalEmail,
      principalPassword,
    } = body;

    if (!schoolName || !schoolCode || !principalName || !principalEmail || !principalPassword) {
      return NextResponse.json(
        { success: false, error: "School name, code, principal name, email, and password are required" },
        { status: 400 }
      );
    }

    const cleanCode = schoolCode.trim().toUpperCase();
    const cleanPrincipalEmail = principalEmail.trim().toLowerCase();

    // Check if school already registered
    const existingTenant = await prisma.tenant.findFirst({
      where: { code: cleanCode },
    });

    if (existingTenant) {
      return NextResponse.json(
        { success: false, error: `School with code '${cleanCode}' is already registered.` },
        { status: 409 }
      );
    }

    const hardwareId = getMachineFingerprint();
    const passwordHash = await hashPassword(principalPassword);

    // Atomic creation of Tenant, Principal User, Default Session, Default Classes, Fee Categories
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create School Tenant in PENDING_APPROVAL state
      const tenant = await tx.tenant.create({
        data: {
          name: schoolName.trim(),
          code: cleanCode,
          slug: cleanCode.toLowerCase().replace(/[^a-z0-9]/g, "-"),
          address: address ? address.trim() : null,
          phone: phone ? phone.trim() : null,
          email: email ? email.trim() : cleanPrincipalEmail,
          currency: currency.toUpperCase(),
          currencySymbol,
          logoUrl: logoUrl || null,
          activationStatus: "PENDING_APPROVAL", // Awaiting Super Admin approval
          superAdminApproved: false,
          hardwareId,
        },
      });

      // 2. Create Principal Account (Strictly Principal only during initial setup)
      const principal = await tx.user.create({
        data: {
          tenantId: tenant.id,
          name: principalName.trim(),
          email: cleanPrincipalEmail,
          passwordHash,
          role: "PRINCIPAL",
          status: "ACTIVE",
        },
      });

      // 3. Create Default Academic Session
      const currentYear = new Date().getFullYear();
      const nextYear = currentYear + 1;
      const session = await tx.academicSession.create({
        data: {
          tenantId: tenant.id,
          name: `${currentYear}-${nextYear}`,
          startDate: new Date(`${currentYear}-04-01`),
          endDate: new Date(`${nextYear}-03-31`),
          isCurrent: true,
          status: "ACTIVE",
        },
      });

      // 4. Create Standard Classes and Sections
      const defaultClasses = ["Class 9", "Class 10", "Class 11", "Class 12"];
      for (let i = 0; i < defaultClasses.length; i++) {
        const c = await tx.class.create({
          data: {
            tenantId: tenant.id,
            name: defaultClasses[i],
            displayOrder: i + 1,
          },
        });

        // Default sections A and B
        await tx.section.createMany({
          data: [
            { tenantId: tenant.id, classId: c.id, name: "Section A", capacity: 40 },
            { tenantId: tenant.id, classId: c.id, name: "Section B", capacity: 40 },
          ],
        });
      }

      // 5. Create Default Fee Categories
      await tx.feeCategory.createMany({
        data: [
          { tenantId: tenant.id, name: "Tuition Fee", description: "Standard academic tuition" },
          { tenantId: tenant.id, name: "Admission Fee", description: "One-time enrollment charge" },
          { tenantId: tenant.id, name: "Annual Development Fee", description: "Campus facility maintenance" },
          { tenantId: tenant.id, name: "Examination Fee", description: "Term-end evaluation costs" },
        ],
      });

      return { tenant, principal, session };
    });

    // Generate cryptographic activation request token
    const activationRequestToken = createActivationRequestToken({
      schoolName,
      schoolCode: cleanCode,
      principalName,
      principalEmail: cleanPrincipalEmail,
    });

    // Write notification file for Super Admin approval
    try {
      const notifPayload = {
        notificationType: "NEW_SCHOOL_REGISTRATION_AWAITING_APPROVAL",
        timestamp: new Date().toISOString(),
        schoolName: result.tenant.name,
        schoolCode: result.tenant.code,
        principalName: result.principal.name,
        principalEmail: result.principal.email,
        hardwareId,
        activationRequestToken,
        instructionsForSuperAdmin: "Run: node scripts/superadmin-license.mjs approve <activationRequestToken>",
      };

      const notifPath = path.join(process.cwd(), `School_Activation_Request_${cleanCode}.json`);
      fs.writeFileSync(notifPath, JSON.stringify(notifPayload, null, 2), "utf-8");
      console.log(`🔔 NOTIFICATION: New school registered awaiting Super Admin approval: ${result.tenant.name} (${cleanCode})`);
      console.log(`   Activation Request Token: ${activationRequestToken}`);
    } catch (e) {
      console.error("Could not write notification file:", e);
    }

    return NextResponse.json({
      success: true,
      message: "School registered successfully. Awaiting Super Admin activation approval.",
      tenant: result.tenant,
      principal: {
        id: result.principal.id,
        name: result.principal.name,
        email: result.principal.email,
        role: result.principal.role,
      },
      activationRequestToken,
      hardwareId,
    });
  } catch (err: any) {
    console.error("Setup school error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to set up school" },
      { status: 500 }
    );
  }
}
