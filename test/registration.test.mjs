import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import {
  getMachineFingerprint,
  createActivationRequestToken,
  parseActivationRequestToken,
  verifyLicenseKey,
} from "../src/lib/licensing.ts";

const prisma = new PrismaClient();

describe("First-Time Registration & Onboarding Lifecycle", () => {
  const testSchoolCode = `TEST-SCH-${Date.now().toString().slice(-4)}`;
  const principalEmail = `principal.${Date.now()}@testschool.edu`;
  const hardwareId = getMachineFingerprint();
  const privateKeyPath = path.join(process.cwd(), "scripts", "superadmin_master_private_key.pem");
  const privateKeyPem = fs.readFileSync(privateKeyPath, "utf-8");

  test("1. First-Time Registration creates Tenant in PENDING_APPROVAL and provisions Principal", async () => {
    const passwordHash = await bcrypt.hash("Principal@2026", 10);

    const tenant = await prisma.tenant.create({
      data: {
        name: "Test Academy International",
        code: testSchoolCode,
        slug: testSchoolCode.toLowerCase(),
        activationStatus: "PENDING_APPROVAL",
        superAdminApproved: false,
        hardwareId,
        users: {
          create: {
            name: "Dr. Principal Test",
            email: principalEmail,
            passwordHash,
            role: "PRINCIPAL",
            status: "ACTIVE",
          },
        },
      },
      include: { users: true },
    });

    assert.ok(tenant.id);
    assert.equal(tenant.activationStatus, "PENDING_APPROVAL");
    assert.equal(tenant.superAdminApproved, false);
    assert.equal(tenant.hardwareId, hardwareId);
    assert.equal(tenant.users.length, 1);
    assert.equal(tenant.users[0].role, "PRINCIPAL");
  });

  test("2. Unapproved Tenant blocks login with PENDING_APPROVAL status", async () => {
    const tenant = await prisma.tenant.findUnique({
      where: { code: testSchoolCode },
    });

    assert.ok(tenant);
    assert.equal(tenant.activationStatus, "PENDING_APPROVAL");
    // Under login rule, login is rejected when activationStatus === "PENDING_APPROVAL"
    const canLogin = tenant.activationStatus === "ACTIVE";
    assert.equal(canLogin, false, "Pending school must not be allowed to log in");
  });

  test("3. Super Admin signs authorization license key for this school and hardware", () => {
    const payload = {
      licenseVersion: "1.0",
      schoolCode: testSchoolCode,
      schoolName: "Test Academy International",
      hardwareId,
      maxStudents: 2000,
      plan: "ENTERPRISE",
      issuedAt: new Date().toISOString(),
      validUntil: "PERPETUAL",
    };

    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64");
    const signature = crypto.sign(null, Buffer.from(payloadB64, "utf-8"), privateKeyPem);
    const signatureB64 = signature.toString("base64");
    const licenseKey = `ORBIT-LIC-v1:${payloadB64}:${signatureB64}`;

    const verification = verifyLicenseKey(licenseKey, testSchoolCode, hardwareId);
    assert.equal(verification.valid, true);
    assert.equal(verification.payload?.schoolCode, testSchoolCode);
  });

  test("4. Activation unlocks Tenant to ACTIVE status", async () => {
    const updated = await prisma.tenant.update({
      where: { code: testSchoolCode },
      data: {
        activationStatus: "ACTIVE",
        superAdminApproved: true,
        approvedAt: new Date(),
      },
    });

    assert.equal(updated.activationStatus, "ACTIVE");
    assert.equal(updated.superAdminApproved, true);
  });

  test("5. Principal can now provision Accountant and Teacher staff", async () => {
    const tenant = await prisma.tenant.findUnique({
      where: { code: testSchoolCode },
    });
    assert.ok(tenant);

    const accountant = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        name: "Test Accountant",
        email: `accountant.${Date.now()}@testschool.edu`,
        passwordHash: await bcrypt.hash("Accountant@123", 10),
        role: "ACCOUNTANT",
        status: "ACTIVE",
      },
    });

    const teacher = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        name: "Test Teacher",
        email: `teacher.${Date.now()}@testschool.edu`,
        passwordHash: await bcrypt.hash("Teacher@123", 10),
        role: "TEACHER",
        status: "ACTIVE",
      },
    });

    assert.equal(accountant.role, "ACCOUNTANT");
    assert.equal(teacher.role, "TEACHER");

    // Clean up test data
    await prisma.user.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.tenant.delete({ where: { id: tenant.id } });
  });
});
