#!/usr/bin/env node

/**
 * ClassOrbit — Super Admin License Authority CLI
 *
 * This tool runs exclusively on the Super Admin's private machine.
 * It uses the Super Admin Master Private Key (superadmin_master_private_key.pem)
 * to cryptographically approve and sign school software licenses.
 *
 * Usage:
 *   node scripts/superadmin-license.mjs inspect <REQUEST_TOKEN>
 *   node scripts/superadmin-license.mjs approve <REQUEST_TOKEN> [--days 365] [--maxStudents 1000] [--plan ENTERPRISE]
 *   node scripts/superadmin-license.mjs manual --code <SCHOOL_CODE> --hw <HARDWARE_ID>
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRIVATE_KEY_PATH = path.join(__dirname, "superadmin_master_private_key.pem");

function loadPrivateKey() {
  if (!fs.existsSync(PRIVATE_KEY_PATH)) {
    console.error(`❌ ERROR: Master Private Key not found at: ${PRIVATE_KEY_PATH}`);
    console.error("The Super Admin private key is required to sign licenses.");
    process.exit(1);
  }
  return fs.readFileSync(PRIVATE_KEY_PATH, "utf-8");
}

function parseToken(token) {
  try {
    const clean = token.trim();
    if (!clean.startsWith("ORBIT-REQ-v1:")) return null;
    const b64 = clean.replace("ORBIT-REQ-v1:", "");
    return JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));
  } catch {
    return null;
  }
}

function signLicense(payload, privateKeyPem) {
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64");
  const signature = crypto.sign(null, Buffer.from(payloadB64, "utf-8"), privateKeyPem);
  const signatureB64 = signature.toString("base64");
  return `ORBIT-LIC-v1:${payloadB64}:${signatureB64}`;
}

const args = process.argv.slice(2);
const command = args[0];

if (!command || command === "--help" || command === "-h") {
  console.log(`
🛡️  ClassOrbit — Super Admin License Authority

Commands:
  inspect <REQUEST_TOKEN>
    Inspect an incoming activation request from a school.

  approve <REQUEST_TOKEN> [options]
    Approve an incoming school activation request and generate a signed license key.
    Options:
      --days <number>          (Default: PERPETUAL. e.g. 365 for 1-year license)
      --maxStudents <number>   (Default: 1000)
      --plan <plan>            (STANDARD, ENTERPRISE, LIFETIME)

  manual --code <CODE> --hw <HW_ID> [options]
    Manually issue a signed license without a request token.

Examples:
  node scripts/superadmin-license.mjs inspect "ORBIT-REQ-v1:ey..."
  node scripts/superadmin-license.mjs approve "ORBIT-REQ-v1:ey..." --plan LIFETIME
  node scripts/superadmin-license.mjs manual --code "APEX-SCH" --hw "*" --plan ENTERPRISE
`);
  process.exit(0);
}

if (command === "inspect") {
  const token = args[1];
  if (!token) {
    console.error("❌ Please provide the activation request token.");
    process.exit(1);
  }

  const req = parseToken(token);
  if (!req) {
    console.error("❌ Invalid or corrupted activation request token.");
    process.exit(1);
  }

  console.log("\n📋 School Registration Request Details:");
  console.log("-----------------------------------------");
  console.log(`  School Name:      ${req.schoolName}`);
  console.log(`  School Code:      ${req.schoolCode}`);
  console.log(`  Principal Name:   ${req.principalName}`);
  console.log(`  Principal Email:  ${req.principalEmail}`);
  console.log(`  Hardware ID:      ${req.hardwareId}`);
  console.log(`  Platform:         ${req.platform}`);
  console.log(`  Requested At:     ${req.requestedAt}`);
  console.log("-----------------------------------------\n");
  process.exit(0);
}

if (command === "approve") {
  const token = args[1];
  if (!token) {
    console.error("❌ Please provide the activation request token.");
    process.exit(1);
  }

  const req = parseToken(token);
  if (!req) {
    console.error("❌ Invalid or corrupted activation request token.");
    process.exit(1);
  }

  // Parse flags
  let days = null;
  let maxStudents = 1000;
  let plan = "ENTERPRISE";

  for (let i = 2; i < args.length; i++) {
    if (args[i] === "--days" && args[i + 1]) days = parseInt(args[i + 1], 10);
    if (args[i] === "--maxStudents" && args[i + 1]) maxStudents = parseInt(args[i + 1], 10);
    if (args[i] === "--plan" && args[i + 1]) plan = args[i + 1].toUpperCase();
  }

  let validUntil = "PERPETUAL";
  if (days && !isNaN(days) && days > 0) {
    const expDate = new Date();
    expDate.setDate(expDate.getDate() + days);
    validUntil = expDate.toISOString();
  }

  const licensePayload = {
    schoolCode: req.schoolCode,
    hardwareId: req.hardwareId,
    plan,
    maxStudents,
    validUntil,
    issuedAt: new Date().toISOString(),
    licenseId: `LIC-${Date.now().toString(36).toUpperCase()}`,
  };

  const privateKey = loadPrivateKey();
  const signedKey = signLicense(licensePayload, privateKey);

  console.log("\n✅ SCHOOL APPROVED SUCCESSFULLY!");
  console.log("===============================================================================");
  console.log(`School:          ${req.schoolName} (${req.schoolCode})`);
  console.log(`Principal:       ${req.principalName} <${req.principalEmail}>`);
  console.log(`Bound Hardware:  ${req.hardwareId}`);
  console.log(`License Tier:    ${plan} (${maxStudents} students max)`);
  console.log(`Validity:        ${validUntil === "PERPETUAL" ? "PERPETUAL (Lifetime)" : `Until ${validUntil}`}`);
  console.log("===============================================================================");
  console.log("\n🔑 SIGNED LICENSE ACTIVATION KEY (Send this to the school principal):\n");
  console.log(signedKey);
  console.log("\n===============================================================================\n");
  process.exit(0);
}

if (command === "manual") {
  let code = "";
  let hw = "*";
  let days = null;
  let maxStudents = 1000;
  let plan = "ENTERPRISE";

  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--code" && args[i + 1]) code = args[i + 1].toUpperCase();
    if (args[i] === "--hw" && args[i + 1]) hw = args[i + 1].trim();
    if (args[i] === "--days" && args[i + 1]) days = parseInt(args[i + 1], 10);
    if (args[i] === "--maxStudents" && args[i + 1]) maxStudents = parseInt(args[i + 1], 10);
    if (args[i] === "--plan" && args[i + 1]) plan = args[i + 1].toUpperCase();
  }

  if (!code) {
    console.error("❌ Please specify --code <SCHOOL_CODE>");
    process.exit(1);
  }

  let validUntil = "PERPETUAL";
  if (days && !isNaN(days) && days > 0) {
    const expDate = new Date();
    expDate.setDate(expDate.getDate() + days);
    validUntil = expDate.toISOString();
  }

  const licensePayload = {
    schoolCode: code,
    hardwareId: hw,
    plan,
    maxStudents,
    validUntil,
    issuedAt: new Date().toISOString(),
    licenseId: `LIC-${Date.now().toString(36).toUpperCase()}`,
  };

  const privateKey = loadPrivateKey();
  const signedKey = signLicense(licensePayload, privateKey);

  console.log("\n✅ MANUAL LICENSE GENERATED:");
  console.log(`School Code: ${code} | Hardware: ${hw} | Tier: ${plan} | Valid: ${validUntil}\n`);
  console.log(signedKey);
  console.log("");
  process.exit(0);
}

console.log("Unknown command. Run with --help for options.");
