import crypto from "crypto";
import os from "os";
import fs from "fs";
import path from "path";

/**
 * Super Admin Master Public Verification Key (Ed25519)
 * Used by the client application to verify license validity.
 * The Private Key is NEVER shipped with the client application.
 */
export const SUPERADMIN_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAeh3iBSp62t6Br6mxgoklSiDYXtruove2AcWEneShELM=
-----END PUBLIC KEY-----`;

export interface SchoolActivationRequest {
  version: "1.0";
  schoolName: string;
  schoolCode: string;
  principalName: string;
  principalEmail: string;
  hardwareId: string;
  platform: string;
  requestedAt: string;
}

export interface LicensePayload {
  schoolCode: string;
  hardwareId: string;
  plan: "STANDARD" | "ENTERPRISE" | "LIFETIME";
  maxStudents: number;
  validUntil: string | "PERPETUAL";
  issuedAt: string;
  licenseId: string;
}

export interface VerificationResult {
  valid: boolean;
  payload?: LicensePayload;
  error?: string;
}

/**
 * Generates a stable, tamper-resistant Machine Fingerprint for this workstation.
 */
export function getMachineFingerprint(): string {
  try {
    const networkInterfaces = os.networkInterfaces();
    let mac = "";
    for (const key of Object.keys(networkInterfaces)) {
      const iface = networkInterfaces[key];
      if (iface) {
        for (const alias of iface) {
          if (!alias.internal && alias.mac && alias.mac !== "00:00:00:00:00:00") {
            mac = alias.mac;
            break;
          }
        }
      }
      if (mac) break;
    }

    const cpuModel = os.cpus()?.[0]?.model || "GENERIC_CPU";
    const hostname = os.hostname() || "HOST";
    const platform = os.platform() || "WIN";

    const raw = `${mac}|${cpuModel}|${hostname}|${platform}`;
    const hash = crypto.createHash("sha256").update(raw).digest("hex").toUpperCase();
    return `HW-${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}`;
  } catch {
    return "HW-BASE-NODE-0001";
  }
}

/**
 * Encodes school registration details into an Activation Request Token for the Super Admin.
 */
export function createActivationRequestToken(data: {
  schoolName: string;
  schoolCode: string;
  principalName: string;
  principalEmail: string;
}): string {
  const payload: SchoolActivationRequest = {
    version: "1.0",
    schoolName: data.schoolName.trim(),
    schoolCode: data.schoolCode.trim().toUpperCase(),
    principalName: data.principalName.trim(),
    principalEmail: data.principalEmail.trim().toLowerCase(),
    hardwareId: getMachineFingerprint(),
    platform: `${os.platform()} ${os.arch()}`,
    requestedAt: new Date().toISOString(),
  };

  const jsonStr = JSON.stringify(payload);
  const base64 = Buffer.from(jsonStr).toString("base64");
  return `ORBIT-REQ-v1:${base64}`;
}

/**
 * Parses an Activation Request Token (Used by Super Admin licensing tools).
 */
export function parseActivationRequestToken(token: string): SchoolActivationRequest | null {
  try {
    const clean = token.trim();
    if (!clean.startsWith("ORBIT-REQ-v1:")) return null;
    const base64 = clean.replace("ORBIT-REQ-v1:", "");
    const jsonStr = Buffer.from(base64, "base64").toString("utf-8");
    return JSON.parse(jsonStr) as SchoolActivationRequest;
  } catch {
    return null;
  }
}

/**
 * Verifies a Cryptographic License Key against the Super Admin's Public Key.
 * Mathematically impossible to forge without the Super Admin's private key.
 */
export function verifyLicenseKey(
  licenseKey: string,
  expectedSchoolCode: string,
  expectedHardwareId?: string
): VerificationResult {
  try {
    if (!licenseKey || !licenseKey.startsWith("ORBIT-LIC-v1:")) {
      return { valid: false, error: "Invalid license key format" };
    }

    const parts = licenseKey.replace("ORBIT-LIC-v1:", "").split(":");
    if (parts.length !== 2) {
      return { valid: false, error: "Malformed license structure" };
    }

    const [payloadB64, signatureB64] = parts;
    const payloadStr = Buffer.from(payloadB64, "base64").toString("utf-8");
    const payload = JSON.parse(payloadStr) as LicensePayload;

    // 1. Verify Cryptographic Signature
    const isSignatureValid = crypto.verify(
      null, // Ed25519 does not require a hash algorithm
      Buffer.from(payloadB64, "utf-8"),
      SUPERADMIN_PUBLIC_KEY,
      Buffer.from(signatureB64, "base64")
    );

    if (!isSignatureValid) {
      return { valid: false, error: "Cryptographic signature validation failed. Key is forged or corrupted." };
    }

    // 2. Verify School Code matches
    if (payload.schoolCode.toUpperCase() !== expectedSchoolCode.toUpperCase()) {
      return {
        valid: false,
        error: `License belongs to school '${payload.schoolCode}', not '${expectedSchoolCode}'`,
      };
    }

    // 3. Verify Hardware ID (if specified in license and not wildcard)
    const currentHw = expectedHardwareId || getMachineFingerprint();
    if (payload.hardwareId !== "*" && payload.hardwareId !== currentHw) {
      return {
        valid: false,
        error: "Hardware fingerprint mismatch. This software license is locked to another computer.",
      };
    }

    // 4. Verify Expiry (if not perpetual)
    if (payload.validUntil !== "PERPETUAL") {
      const expiresAt = new Date(payload.validUntil);
      if (isNaN(expiresAt.getTime()) || new Date() > expiresAt) {
        return { valid: false, error: "License has expired. Please contact Super Admin for renewal." };
      }
    }

    return { valid: true, payload };
  } catch (err: any) {
    return { valid: false, error: err.message || "License verification error" };
  }
}

/**
 * Super Admin Signing Function (Used ONLY in the private superadmin CLI tool).
 */
export function signLicensePayload(
  payload: LicensePayload,
  privateKeyPem: string
): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64");
  const signature = crypto.sign(null, Buffer.from(payloadB64, "utf-8"), privateKeyPem);
  const signatureB64 = signature.toString("base64");
  return `ORBIT-LIC-v1:${payloadB64}:${signatureB64}`;
}

// -----------------------------------------------------------------------------------
// Local App Storage Configuration Helpers
// -----------------------------------------------------------------------------------

export interface AppLocalConfig {
  storageDirectory: string;
  databaseFile: string;
  configuredAt: string;
}

export function getConfigFilePath(): string {
  const root = process.env.APPDATA || (process.platform === "darwin" ? process.env.HOME + "/Library/Application Support" : os.homedir());
  const configDir = path.join(root, "ClassOrbit");
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  return path.join(configDir, "classorbit.config.json");
}

export function getDefaultStorageDirectory(): string {
  const root = process.env.APPDATA || (process.platform === "darwin" ? process.env.HOME + "/Library/Application Support" : os.homedir());
  return path.join(root, "ClassOrbit", "data");
}

export function getAppConfig(): AppLocalConfig | null {
  try {
    const configPath = getConfigFilePath();
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(raw);
    }
  } catch {
    // Return null if unreadable
  }
  return null;
}

export function saveAppConfig(storageDirectory: string): AppLocalConfig {
  const cleanDir = path.resolve(storageDirectory);
  if (!fs.existsSync(cleanDir)) {
    fs.mkdirSync(cleanDir, { recursive: true });
  }

  const databaseFile = path.join(cleanDir, "classorbit.db");
  const templateDb = path.join(process.cwd(), "prisma", "dev.db");

  // If destination database does not exist, initialize it with the clean schema structure
  if (!fs.existsSync(databaseFile) && fs.existsSync(templateDb)) {
    fs.copyFileSync(templateDb, databaseFile);
  }

  const config: AppLocalConfig = {
    storageDirectory: cleanDir,
    databaseFile,
    configuredAt: new Date().toISOString(),
  };

  const configPath = getConfigFilePath();
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf-8");
  return config;
}
