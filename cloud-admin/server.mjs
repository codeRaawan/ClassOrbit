import http from "http";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.SUPERADMIN_PORT || process.env.PORT || 8080;
const PRIVATE_KEY_PATH = path.join(__dirname, "../scripts/superadmin_master_private_key.pem");
const LEDGER_DIR = path.join(__dirname, "data");
const LEDGER_FILE = path.join(LEDGER_DIR, "license_ledger.json");

// Public Key matching the Private Key
const SUPERADMIN_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAeh3iBSp62t6Br6mxgoklSiDYXtruove2AcWEneShELM=
-----END PUBLIC KEY-----`;

// Default Super Admin credentials (can be overridden via environment variables)
const ADMIN_EMAIL = process.env.SUPERADMIN_EMAIL || "admin@classorbit.com";
const ADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD || "SuperAdmin@OrbitMaster2026!";
const SESSION_SECRET = crypto.randomBytes(32).toString("hex");

// Ensure data folder exists
if (!fs.existsSync(LEDGER_DIR)) {
  fs.mkdirSync(LEDGER_DIR, { recursive: true });
}

// Load or initialize ledger
function getLedger() {
  try {
    if (fs.existsSync(LEDGER_FILE)) {
      return JSON.parse(fs.readFileSync(LEDGER_FILE, "utf-8"));
    }
  } catch (e) {
    console.error("Error reading ledger:", e);
  }
  return [];
}

function saveLedger(ledger) {
  try {
    fs.writeFileSync(LEDGER_FILE, JSON.stringify(ledger, null, 2), "utf-8");
  } catch (e) {
    console.error("Error writing ledger:", e);
  }
}

function loadPrivateKey() {
  if (!fs.existsSync(PRIVATE_KEY_PATH)) {
    throw new Error(`Master Private Key not found at: ${PRIVATE_KEY_PATH}`);
  }
  return fs.readFileSync(PRIVATE_KEY_PATH, "utf-8");
}

function parseToken(token) {
  const clean = (token || "").trim();
  if (!clean.startsWith("ORBIT-REQ-v1:")) {
    throw new Error("Invalid format: Token must start with 'ORBIT-REQ-v1:'");
  }
  const b64 = clean.replace("ORBIT-REQ-v1:", "");
  const jsonStr = Buffer.from(b64, "base64").toString("utf-8");
  return JSON.parse(jsonStr);
}

function signLicense(payload, privateKeyPem) {
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64");
  const signature = crypto.sign(null, Buffer.from(payloadB64, "utf-8"), privateKeyPem);
  const signatureB64 = signature.toString("base64");
  return `ORBIT-LIC-v1:${payloadB64}:${signatureB64}`;
}

function verifyLicense(licenseKey) {
  const clean = (licenseKey || "").trim();
  if (!clean.startsWith("ORBIT-LIC-v1:")) {
    return { valid: false, error: "Invalid license format (must begin with ORBIT-LIC-v1:)" };
  }
  const parts = clean.replace("ORBIT-LIC-v1:", "").split(":");
  if (parts.length !== 2) {
    return { valid: false, error: "Malformed license string structure" };
  }
  const [payloadB64, signatureB64] = parts;
  const isSignatureValid = crypto.verify(
    null,
    Buffer.from(payloadB64, "utf-8"),
    SUPERADMIN_PUBLIC_KEY,
    Buffer.from(signatureB64, "base64")
  );
  if (!isSignatureValid) {
    return { valid: false, error: "Cryptographic signature validation failed. Key is forged or corrupted." };
  }
  const payload = JSON.parse(Buffer.from(payloadB64, "base64").toString("utf-8"));
  return { valid: true, payload };
}

// Scans workspace root for incoming pending request files
function scanPendingRequests() {
  const requests = [];
  try {
    const rootDir = path.join(__dirname, "..");
    const files = fs.readdirSync(rootDir);
    for (const f of files) {
      if (f.startsWith("School_Activation_Request_") && f.endsWith(".json")) {
        const content = fs.readFileSync(path.join(rootDir, f), "utf-8");
        const parsed = JSON.parse(content);
        requests.push({ ...parsed, fileName: f });
      }
    }
  } catch (err) {
    console.error("Scan error:", err);
  }
  return requests;
}

// Helper for parsing JSON bodies
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(JSON.stringify(payload));
}

// Active sessions in memory
const sessions = new Set();

function authenticate(req) {
  const cookieHeader = req.headers.cookie || "";
  const match = cookieHeader.match(/orbit_admin_token=([a-zA-Z0-9_-]+)/);
  if (match && sessions.has(match[1])) {
    return true;
  }
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ") && sessions.has(authHeader.slice(7))) {
    return true;
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  // CORS Preflight
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    return res.end();
  }

  // 1. API: Login
  if (pathname === "/api/auth/login" && req.method === "POST") {
    try {
      const { email, password } = await parseBody(req);
      if (email === ADMIN_EMAIL && password === ADMIN_PASSWORD) {
        const token = crypto.randomBytes(24).toString("hex");
        sessions.add(token);
        res.setHeader("Set-Cookie", `orbit_admin_token=${token}; HttpOnly; Path=/; Max-Age=86400`);
        return sendJson(res, 200, {
          success: true,
          token,
          user: { email: ADMIN_EMAIL, role: "SUPER_ADMIN", name: "Master License Authority" },
        });
      }
      return sendJson(res, 401, { success: false, error: "Invalid master email or password" });
    } catch (e) {
      return sendJson(res, 400, { success: false, error: e.message });
    }
  }

  // 2. API: Logout
  if (pathname === "/api/auth/logout" && req.method === "POST") {
    const cookieHeader = req.headers.cookie || "";
    const match = cookieHeader.match(/orbit_admin_token=([a-zA-Z0-9_-]+)/);
    if (match) sessions.delete(match[1]);
    res.setHeader("Set-Cookie", "orbit_admin_token=; HttpOnly; Path=/; Max-Age=0");
    return sendJson(res, 200, { success: true });
  }

  // 3. API: Current Session
  if (pathname === "/api/auth/me" && req.method === "GET") {
    if (authenticate(req)) {
      return sendJson(res, 200, {
        success: true,
        user: { email: ADMIN_EMAIL, role: "SUPER_ADMIN", name: "Master License Authority" },
      });
    }
    return sendJson(res, 401, { success: false, error: "Not authenticated" });
  }

  // Protected API routes below
  if (pathname.startsWith("/api/")) {
    if (!authenticate(req)) {
      return sendJson(res, 401, { success: false, error: "Authentication required" });
    }

    // Dashboard Overview Stats
    if (pathname === "/api/dashboard" && req.method === "GET") {
      const ledger = getLedger();
      const pending = scanPendingRequests();
      const totalStudents = ledger.reduce((acc, curr) => acc + (curr.maxStudents || 0), 0);

      return sendJson(res, 200, {
        success: true,
        stats: {
          totalLicensesIssued: ledger.length,
          pendingRequestsCount: pending.length,
          totalStudentCapacity: totalStudents,
          lifetimeLicenses: ledger.filter((l) => l.validUntil === "PERPETUAL").length,
          annualLicenses: ledger.filter((l) => l.validUntil !== "PERPETUAL").length,
        },
        pendingRequests: pending,
        recentLedger: ledger.slice(-10).reverse(),
      });
    }

    // Inspect Activation Request Token
    if (pathname === "/api/license/inspect" && req.method === "POST") {
      try {
        const { token } = await parseBody(req);
        const parsed = parseToken(token);
        return sendJson(res, 200, { success: true, request: parsed });
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message || "Failed to parse token" });
      }
    }

    // Approve & Generate Signed License
    if (pathname === "/api/license/approve" && req.method === "POST") {
      try {
        const body = await parseBody(req);
        const {
          token,
          schoolCode,
          schoolName,
          hardwareId,
          plan = "ENTERPRISE",
          maxStudents = 1000,
          validUntil = "PERPETUAL",
        } = body;

        let code = schoolCode;
        let hwId = hardwareId;
        let sName = schoolName;

        if (token) {
          const parsed = parseToken(token);
          code = code || parsed.schoolCode;
          hwId = hwId || parsed.hardwareId;
          sName = sName || parsed.schoolName;
        }

        if (!code || !hwId) {
          return sendJson(res, 400, { success: false, error: "School code and hardware ID are required" });
        }

        const privateKey = loadPrivateKey();
        const payload = {
          licenseVersion: "1.0",
          schoolCode: code.toUpperCase(),
          schoolName: sName || "Authorized Institution",
          hardwareId: hwId,
          plan,
          maxStudents: Number(maxStudents) || 1000,
          validUntil: validUntil || "PERPETUAL",
          issuedAt: new Date().toISOString(),
          licenseId: `LIC-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
        };

        const licenseKey = signLicense(payload, privateKey);

        // Record in ledger
        const ledger = getLedger();
        ledger.push({
          ...payload,
          licenseKey,
          generatedAt: new Date().toISOString(),
        });
        saveLedger(ledger);

        // Clean up pending file if exists
        try {
          const notifFile = path.join(__dirname, `../School_Activation_Request_${code.toUpperCase()}.json`);
          if (fs.existsSync(notifFile)) {
            fs.unlinkSync(notifFile);
          }
        } catch {}

        return sendJson(res, 200, {
          success: true,
          licenseKey,
          payload,
          message: "License generated and cryptographically signed successfully.",
        });
      } catch (err) {
        return sendJson(res, 500, { success: false, error: err.message || "Signing failed" });
      }
    }

    // Verify Any License Key
    if (pathname === "/api/license/verify" && req.method === "POST") {
      try {
        const { licenseKey } = await parseBody(req);
        const result = verifyLicense(licenseKey);
        return sendJson(res, 200, { success: true, ...result });
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message });
      }
    }

    // Fetch Full Ledger
    if (pathname === "/api/schools" && req.method === "GET") {
      const ledger = getLedger();
      return sendJson(res, 200, { success: true, ledger });
    }

    // Revoke License from Ledger
    if (pathname === "/api/license/revoke" && req.method === "POST") {
      try {
        const { licenseId } = await parseBody(req);
        const ledger = getLedger().filter((l) => l.licenseId !== licenseId);
        saveLedger(ledger);
        return sendJson(res, 200, { success: true, message: "License removed from ledger" });
      } catch (err) {
        return sendJson(res, 400, { success: false, error: err.message });
      }
    }

    return sendJson(res, 404, { success: false, error: "Endpoint not found" });
  }

  // Serve Static Frontend Assets
  let filePath = path.join(__dirname, "public", pathname === "/" ? "index.html" : pathname);
  if (!fs.existsSync(filePath)) {
    filePath = path.join(__dirname, "public", "index.html");
  }

  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    ".html": "text/html",
    ".js": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".ico": "image/x-icon",
  };

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { "Content-Type": mimeTypes[ext] || "text/plain" });
    res.end(content);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 Not Found");
  }
});

server.listen(PORT, () => {
  console.log(`
🛡️  ==============================================================
   CLASSORBIT — DEDICATED CLOUD SUPER ADMIN PANEL
   ==============================================================
   Server URL:       http://localhost:${PORT}
   Master Admin:     ${ADMIN_EMAIL}
   Master Password:  ${ADMIN_PASSWORD}
   Private Key:      ${PRIVATE_KEY_PATH}
   Cryptographic:    Ed25519 Asymmetric Signature Authority Active
   ==============================================================
  `);
});
