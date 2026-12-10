document.addEventListener("DOMContentLoaded", () => {
  // Initialize Lucide icons
  if (window.lucide) {
    window.lucide.createIcons();
  }

  // State
  let authToken = localStorage.getItem("orbit_admin_token") || null;
  let ledgerData = [];
  let pendingRequests = [];

  // Elements
  const loginOverlay = document.getElementById("loginOverlay");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");
  const loginErrorText = document.getElementById("loginErrorText");
  const logoutBtn = document.getElementById("logoutBtn");

  // Tab switching
  const tabButtons = document.querySelectorAll(".tab-btn");
  const tabContents = document.querySelectorAll(".tab-content");

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabButtons.forEach((b) => {
        b.classList.remove("bg-blue-600", "text-white", "shadow-md", "shadow-blue-600/20");
        b.classList.add("text-slate-400", "hover:text-white", "hover:bg-slate-900");
      });
      btn.classList.add("bg-blue-600", "text-white", "shadow-md", "shadow-blue-600/20");
      btn.classList.remove("text-slate-400", "hover:text-white", "hover:bg-slate-900");

      tabContents.forEach((c) => c.classList.add("hidden"));
      if (target === "studio") document.getElementById("tabContentStudio").classList.remove("hidden");
      if (target === "ledger") {
        document.getElementById("tabContentLedger").classList.remove("hidden");
        fetchLedger();
      }
      if (target === "verifier") document.getElementById("tabContentVerifier").classList.remove("hidden");

      if (window.lucide) window.lucide.createIcons();
    });
  });

  // Auth Functions
  async function checkAuth() {
    try {
      const res = await fetch("/api/auth/me", {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (res.ok) {
        loginOverlay.classList.add("hidden");
        loadDashboard();
      } else {
        loginOverlay.classList.remove("hidden");
      }
    } catch {
      loginOverlay.classList.remove("hidden");
    }
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        authToken = data.token;
        localStorage.setItem("orbit_admin_token", authToken);
        loginOverlay.classList.add("hidden");
        loadDashboard();
      } else {
        loginErrorText.textContent = data.error || "Authentication failed";
        loginError.classList.remove("hidden");
      }
    } catch (err) {
      loginErrorText.textContent = "Server connection error";
      loginError.classList.remove("hidden");
    }
  });

  logoutBtn.addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    authToken = null;
    localStorage.removeItem("orbit_admin_token");
    loginOverlay.classList.remove("hidden");
  });

  // Load Dashboard Data
  async function loadDashboard() {
    try {
      const res = await fetch("/api/dashboard", {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      const stats = data.stats;

      document.getElementById("statTotalLicenses").textContent = stats.totalLicensesIssued || 0;
      document.getElementById("statPendingRequests").textContent = stats.pendingRequestsCount || 0;
      document.getElementById("statStudentCapacity").textContent = (stats.totalStudentCapacity || 0).toLocaleString();
      document.getElementById("statLifetimeLicenses").textContent = stats.lifetimeLicenses || 0;

      pendingRequests = data.pendingRequests || [];
      renderPendingAlerts(pendingRequests);
    } catch (e) {
      console.error("Dashboard load failed:", e);
    }
  }

  // Render Pending Requests Inbox
  function renderPendingAlerts(requests) {
    const section = document.getElementById("pendingAlertSection");
    const container = document.getElementById("pendingListContainer");
    const badge = document.getElementById("pendingCountBadge");

    if (!requests || requests.length === 0) {
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    badge.textContent = `${requests.length} pending`;
    container.innerHTML = "";

    requests.forEach((req) => {
      const div = document.createElement("div");
      div.className = "p-3 bg-slate-900/90 border border-amber-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs";
      div.innerHTML = `
        <div>
          <div class="font-bold text-white flex items-center space-x-2">
            <span>${escapeHtml(req.schoolName || "New School")}</span>
            <span class="font-mono text-[10px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded">${escapeHtml(req.schoolCode)}</span>
          </div>
          <div class="text-[11px] text-slate-400 mt-0.5 font-mono">
            Principal: ${escapeHtml(req.principalName || "N/A")} &lt;${escapeHtml(req.principalEmail || "")}&gt; &bull; HW: ${escapeHtml(req.hardwareId || "N/A")}
          </div>
        </div>
        <button class="approve-inbox-btn px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-bold text-xs shadow flex items-center space-x-1 flex-shrink-0 transition-colors" data-token="${escapeHtml(req.activationRequestToken)}">
          <i data-lucide="check" class="w-3.5 h-3.5"></i>
          <span>Review &amp; Approve</span>
        </button>
      `;

      div.querySelector(".approve-inbox-btn").addEventListener("click", () => {
        document.getElementById("tokenInput").value = req.activationRequestToken;
        parseTokenString(req.activationRequestToken);
        window.scrollTo({ top: 300, behavior: "smooth" });
      });

      container.appendChild(div);
    });

    if (window.lucide) window.lucide.createIcons();
  }

  // Parse Token Logic
  const tokenInput = document.getElementById("tokenInput");
  const parseTokenBtn = document.getElementById("parseTokenBtn");

  function parseTokenString(tokenStr) {
    const clean = (tokenStr || "").trim();
    if (!clean.startsWith("ORBIT-REQ-v1:")) {
      alert("Invalid Token: Must start with ORBIT-REQ-v1:");
      return;
    }
    try {
      const b64 = clean.replace("ORBIT-REQ-v1:", "");
      const json = JSON.parse(atob(b64));

      document.getElementById("schoolNameInput").value = json.schoolName || "";
      document.getElementById("schoolCodeInput").value = json.schoolCode || "";
      document.getElementById("hardwareIdInput").value = json.hardwareId || "";
    } catch (err) {
      alert("Failed to decode token payload: " + err.message);
    }
  }

  parseTokenBtn.addEventListener("click", () => {
    parseTokenString(tokenInput.value);
  });

  // Clear Form
  document.getElementById("clearFormBtn").addEventListener("click", () => {
    tokenInput.value = "";
    document.getElementById("schoolNameInput").value = "";
    document.getElementById("schoolCodeInput").value = "";
    document.getElementById("hardwareIdInput").value = "";
    document.getElementById("outputResultContainer").classList.add("hidden");
    document.getElementById("outputEmptyPlaceholder").classList.remove("hidden");
  });

  // Sign & Issue License
  const signLicenseBtn = document.getElementById("signLicenseBtn");

  signLicenseBtn.addEventListener("click", async () => {
    const token = tokenInput.value.trim();
    const schoolName = document.getElementById("schoolNameInput").value.trim();
    const schoolCode = document.getElementById("schoolCodeInput").value.trim();
    const hardwareId = document.getElementById("hardwareIdInput").value.trim();
    const plan = document.getElementById("planTierSelect").value;
    const maxStudents = document.getElementById("maxStudentsInput").value;
    const validUntilOption = document.getElementById("validUntilSelect").value;

    if (!schoolCode || !hardwareId) {
      alert("Please ensure School Code and Hardware Fingerprint are filled.");
      return;
    }

    let validUntil = "PERPETUAL";
    if (validUntilOption !== "PERPETUAL") {
      const days = Number(validUntilOption) || 365;
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + days);
      validUntil = expDate.toISOString();
    }

    signLicenseBtn.disabled = true;
    signLicenseBtn.innerHTML = `<span>Signing with Master Key...</span>`;

    try {
      const res = await fetch("/api/license/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          token: token || undefined,
          schoolCode,
          schoolName,
          hardwareId,
          plan,
          maxStudents,
          validUntil,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to sign license");
      }

      // Display Result
      document.getElementById("outputEmptyPlaceholder").classList.add("hidden");
      document.getElementById("outputResultContainer").classList.remove("hidden");

      const outputLicenseKey = document.getElementById("outputLicenseKey");
      outputLicenseKey.value = data.licenseKey;

      const badge = document.getElementById("outputStatusBadge");
      badge.className = "text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-500/30";
      badge.textContent = "✓ Digitally Signed & Issued";

      // Formulate customer message
      const emailText = `Dear Principal / Administrator,

Your official ClassOrbit School Management Software license has been authorized and cryptographically activated.

--------------------------------------------------
Institution:   ${schoolName || schoolCode} (${schoolCode})
License Tier:  ${plan} Edition (${maxStudents} Students Capacity)
Validity:      ${validUntil === "PERPETUAL" ? "Perpetual (Lifetime License)" : "Valid until " + validUntil.slice(0, 10)}
Hardware Lock: ${hardwareId}
--------------------------------------------------

YOUR SIGNED LICENSE ACTIVATION KEY:
${data.licenseKey}

Instructions:
1. Open ClassOrbit on your workstation.
2. In Step 2 of the activation screen, paste the key above.
3. Click 'Verify & Unlock Software'.
Your installation will unlock immediately.

Best regards,
ClassOrbit Cloud Licensing Authority`;

      document.getElementById("outputCustomerEmail").value = emailText;
      loadDashboard();
    } catch (e) {
      alert("Signing failed: " + e.message);
    } finally {
      signLicenseBtn.disabled = false;
      signLicenseBtn.innerHTML = `
        <i data-lucide="shield-check" class="w-4 h-4"></i>
        <span>Sign &amp; Issue Master Cryptographic License</span>
      `;
      if (window.lucide) window.lucide.createIcons();
    }
  });

  // Copy Key & Email
  document.getElementById("copyKeyBtn").addEventListener("click", () => {
    const text = document.getElementById("outputLicenseKey").value;
    navigator.clipboard.writeText(text);
    const label = document.getElementById("copyKeyText");
    label.textContent = "Copied!";
    setTimeout(() => (label.textContent = "Copy Key"), 2000);
  });

  document.getElementById("copyEmailBtn").addEventListener("click", () => {
    const text = document.getElementById("outputCustomerEmail").value;
    navigator.clipboard.writeText(text);
    const label = document.getElementById("copyEmailText");
    label.textContent = "Copied Message!";
    setTimeout(() => (label.textContent = "Copy Message"), 2000);
  });

  // Fetch Ledger Data
  async function fetchLedger() {
    try {
      const res = await fetch("/api/schools", {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      ledgerData = data.ledger || [];
      renderLedger(ledgerData);
    } catch (e) {
      console.error("Ledger fetch failed:", e);
    }
  }

  function renderLedger(list) {
    const tbody = document.getElementById("ledgerTableBody");
    tbody.innerHTML = "";

    if (!list || list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-8 text-slate-500">No licenses issued yet. Use License Studio to approve your first school.</td></tr>`;
      return;
    }

    list.forEach((item) => {
      const tr = document.createElement("tr");
      tr.className = "hover:bg-slate-900/60 transition-colors";
      tr.innerHTML = `
        <td class="py-3 px-3 font-semibold text-white">${escapeHtml(item.schoolName || "N/A")}</td>
        <td class="py-3 px-3 text-blue-400 font-bold">${escapeHtml(item.schoolCode)}</td>
        <td class="py-3 px-3 text-slate-400 text-[11px]">${escapeHtml(item.hardwareId)}</td>
        <td class="py-3 px-3">
          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-950 text-blue-300 border border-blue-500/30">${escapeHtml(item.plan)}</span>
        </td>
        <td class="py-3 px-3 text-white font-mono">${item.maxStudents}</td>
        <td class="py-3 px-3 text-emerald-400 text-[11px]">${item.validUntil === "PERPETUAL" ? "LIFETIME" : item.validUntil.slice(0, 10)}</td>
        <td class="py-3 px-3 text-slate-500 text-[11px]">${(item.issuedAt || "").slice(0, 10)}</td>
        <td class="py-3 px-3 text-right">
          <button class="copy-ledger-key px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs transition-colors" data-key="${escapeHtml(item.licenseKey)}">
            Copy Key
          </button>
        </td>
      `;

      tr.querySelector(".copy-ledger-key").addEventListener("click", function () {
        navigator.clipboard.writeText(item.licenseKey);
        this.textContent = "Copied!";
        setTimeout(() => (this.textContent = "Copy Key"), 2000);
      });

      tbody.appendChild(tr);
    });
  }

  document.getElementById("searchLedgerInput").addEventListener("input", (e) => {
    const q = e.target.value.toLowerCase();
    const filtered = ledgerData.filter(
      (l) =>
        (l.schoolName || "").toLowerCase().includes(q) ||
        (l.schoolCode || "").toLowerCase().includes(q) ||
        (l.hardwareId || "").toLowerCase().includes(q)
    );
    renderLedger(filtered);
  });

  document.getElementById("refreshLedgerBtn").addEventListener("click", fetchLedger);

  // Key Verifier Logic
  document.getElementById("verifyKeyBtn").addEventListener("click", async () => {
    const licenseKey = document.getElementById("verifyKeyInput").value.trim();
    const box = document.getElementById("verifyResultBox");
    if (!licenseKey) return;

    try {
      const res = await fetch("/api/license/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ licenseKey }),
      });
      const data = await res.json();
      box.classList.remove("hidden");

      if (data.valid) {
        box.className = "p-5 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl space-y-3";
        box.innerHTML = `
          <div class="flex items-center space-x-2 text-emerald-400 font-bold text-sm">
            <i data-lucide="shield-check" class="w-5 h-5"></i>
            <span>Ed25519 Cryptographic Signature VALID &bull; Authentic Super Admin Key</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs font-mono bg-slate-950 p-3 rounded-xl border border-slate-800 text-slate-300">
            <div><span class="text-slate-500">School Code:</span> ${escapeHtml(data.payload.schoolCode)}</div>
            <div><span class="text-slate-500">Plan Tier:</span> ${escapeHtml(data.payload.plan)}</div>
            <div><span class="text-slate-500">Max Students:</span> ${data.payload.maxStudents}</div>
            <div><span class="text-slate-500">Validity:</span> ${escapeHtml(data.payload.validUntil)}</div>
            <div class="col-span-2"><span class="text-slate-500">Bound Hardware:</span> ${escapeHtml(data.payload.hardwareId)}</div>
            <div class="col-span-2"><span class="text-slate-500">License ID:</span> ${escapeHtml(data.payload.licenseId)}</div>
          </div>
        `;
      } else {
        box.className = "p-5 bg-rose-950/40 border border-rose-500/30 rounded-2xl space-y-2";
        box.innerHTML = `
          <div class="flex items-center space-x-2 text-rose-400 font-bold text-sm">
            <i data-lucide="alert-triangle" class="w-5 h-5"></i>
            <span>SIGNATURE INVALID / KEY TAMPERED</span>
          </div>
          <p class="text-xs text-rose-300">${escapeHtml(data.error || "Cryptographic verification failed")}</p>
        `;
      }
      if (window.lucide) window.lucide.createIcons();
    } catch (err) {
      alert("Verification request failed: " + err.message);
    }
  });

  function escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // Init
  checkAuth();
});
