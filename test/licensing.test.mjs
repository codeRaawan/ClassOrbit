import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  getMachineFingerprint,
  createActivationRequestToken,
  parseActivationRequestToken,
  verifyLicenseKey,
} from "../src/lib/licensing.ts";

describe("ClassOrbit Anti-Piracy & Cryptographic Licensing System", () => {
  const privateKeyPath = path.join(process.cwd(), "scripts", "superadmin_master_private_key.pem");
  const privateKeyPem = fs.readFileSync(privateKeyPath, "utf-8");

  function signTestLicense(payload) {
    const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64");
    const signature = crypto.sign(null, Buffer.from(payloadB64, "utf-8"), privateKeyPem);
    const signatureBase64 = signature.toString("base64");
    return `ORBIT-LIC-v1:${payloadB64}:${signatureBase64}`;
  }

  test("1. Machine Hardware Fingerprint is deterministic and formatted correctly", () => {
    const fp1 = getMachineFingerprint();
    const fp2 = getMachineFingerprint();
    assert.equal(fp1, fp2, "Machine fingerprint must be deterministic across calls");
    assert.match(fp1, /^HW-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
  });

  test("2. Activation Request Token encodes school and machine identity cleanly", () => {
    const hwId = getMachineFingerprint();
    const token = createActivationRequestToken({
      schoolName: "Apex International School",
      schoolCode: "TEST-SCH-01",
      principalName: "Dr. Robert Smith",
      principalEmail: "principal@test.com",
    });

    assert.ok(token.startsWith("ORBIT-REQ-v1:"), "Token must start with ORBIT-REQ-v1:");
    const decoded = parseActivationRequestToken(token);
    assert.ok(decoded, "Token must parse successfully");
    assert.equal(decoded.schoolCode, "TEST-SCH-01");
    assert.equal(decoded.schoolName, "Apex International School");
    assert.equal(decoded.principalName, "Dr. Robert Smith");
    assert.equal(decoded.principalEmail, "principal@test.com");
    assert.equal(decoded.hardwareId, hwId);
  });

  test("3. Super Admin Private Key signs license and Public Key verifies successfully", () => {
    const hwId = getMachineFingerprint();
    const schoolCode = "APEX-ACADEMY";

    const payload = {
      licenseVersion: "1.0",
      schoolCode,
      schoolName: "Apex Academy",
      hardwareId: hwId,
      maxStudents: 5000,
      plan: "ENTERPRISE",
      issuedAt: new Date().toISOString(),
      validUntil: "PERPETUAL",
    };

    const licenseKey = signTestLicense(payload);

    // Verify using the client-embedded public key
    const verification = verifyLicenseKey(licenseKey, schoolCode, hwId);
    assert.equal(verification.valid, true, `Verification should succeed: ${verification.error}`);
    assert.equal(verification.payload?.schoolCode, schoolCode);
    assert.equal(verification.payload?.maxStudents, 5000);
    assert.equal(verification.payload?.validUntil, "PERPETUAL");
  });

  test("4. Tampered License Key fails signature verification", () => {
    const hwId = getMachineFingerprint();
    const schoolCode = "APEX-ACADEMY";

    const payload = {
      licenseVersion: "1.0",
      schoolCode,
      schoolName: "Apex Academy",
      hardwareId: hwId,
      maxStudents: 5000,
      plan: "ENTERPRISE",
      issuedAt: new Date().toISOString(),
      validUntil: "PERPETUAL",
    };

    const validLicense = signTestLicense(payload);
    const [, , validSigB64] = validLicense.split(":");

    // Tamper the payload: change maxStudents to 99999 without valid private key signature
    const tamperedPayload = { ...payload, maxStudents: 99999 };
    const tamperedPayloadB64 = Buffer.from(JSON.stringify(tamperedPayload)).toString("base64");
    const tamperedLicenseKey = `ORBIT-LIC-v1:${tamperedPayloadB64}:${validSigB64}`;

    const verification = verifyLicenseKey(tamperedLicenseKey, schoolCode, hwId);
    assert.equal(verification.valid, false);
    assert.match(verification.error || "", /Cryptographic signature validation failed/);
  });

  test("5. Valid license on mismatched hardware ID is rejected (prevents piracy & sharing)", () => {
    const realHwId = getMachineFingerprint();
    const attackerHwId = "HW-0000-1111-2222-3333";
    const schoolCode = "APEX-ACADEMY";

    const payload = {
      licenseVersion: "1.0",
      schoolCode,
      schoolName: "Apex Academy",
      hardwareId: attackerHwId, // Licensed for a different machine
      maxStudents: 5000,
      plan: "ENTERPRISE",
      issuedAt: new Date().toISOString(),
      validUntil: "PERPETUAL",
    };

    const licenseKey = signTestLicense(payload);

    // Target tries to activate on realHwId
    const verification = verifyLicenseKey(licenseKey, schoolCode, realHwId);
    assert.equal(verification.valid, false);
    assert.match(verification.error || "", /Hardware fingerprint mismatch/);
  });

  test("6. Valid license for a different school code is rejected", () => {
    const hwId = getMachineFingerprint();
    const licensedSchool = "SCHOOL-ALPHA";
    const unauthorizedSchool = "SCHOOL-BETA";

    const payload = {
      licenseVersion: "1.0",
      schoolCode: licensedSchool,
      schoolName: "School Alpha",
      hardwareId: hwId,
      maxStudents: 5000,
      plan: "ENTERPRISE",
      issuedAt: new Date().toISOString(),
      validUntil: "PERPETUAL",
    };

    const licenseKey = signTestLicense(payload);

    const verification = verifyLicenseKey(licenseKey, unauthorizedSchool, hwId);
    assert.equal(verification.valid, false);
    assert.match(verification.error || "", /License belongs to school/);
  });
});
