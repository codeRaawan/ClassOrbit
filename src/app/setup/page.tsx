"use client";

import React, { useState, useEffect } from "react";
import {
  Folder,
  HardDrive,
  School,
  UserCheck,
  ShieldCheck,
  Key,
  Copy,
  Check,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Lock,
  Building2,
  Camera,
  Layers,
} from "lucide-react";
import ImageUploadModal from "@/components/common/ImageUploadModal";

export default function SetupWizardPage() {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Storage Step 1 States
  const [storageDir, setStorageDir] = useState("");
  const [defaultDir, setDefaultDir] = useState("");
  const [storageType, setStorageType] = useState<"DEFAULT" | "CUSTOM">("DEFAULT");

  // School Step 2 States
  const [schoolName, setSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoModalOpen, setLogoModalOpen] = useState(false);

  // Principal Step 3 States
  const [principalName, setPrincipalName] = useState("");
  const [principalEmail, setPrincipalEmail] = useState("");
  const [principalPassword, setPrincipalPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Activation Step 4 States
  const [hardwareId, setHardwareId] = useState("");
  const [activationToken, setActivationToken] = useState("");
  const [licenseKeyInput, setLicenseKeyInput] = useState("");
  const [activationSuccess, setActivationSuccess] = useState(false);

  useEffect(() => {
    fetchInitialStatus();
  }, []);

  const fetchInitialStatus = async () => {
    setLoading(true);
    try {
      // Check storage status
      const sRes = await fetch("/api/setup/storage");
      if (sRes.ok) {
        const sData = await sRes.json();
        setStorageDir(sData.currentDirectory || "");
        setDefaultDir(sData.defaultDirectory || "");
      }

      // Check school setup status
      const scRes = await fetch("/api/setup/school");
      if (scRes.ok) {
        const scData = await scRes.json();
        setHardwareId(scData.hardwareId || "");

        if (scData.isSetupCompleted && scData.tenant) {
          // If already registered but pending approval, jump directly to Step 4!
          setSchoolName(scData.tenant.name);
          setSchoolCode(scData.tenant.code);
          if (scData.activationRequestToken) {
            setActivationToken(scData.activationRequestToken);
          }
          if (scData.tenant.activationStatus === "PENDING_APPROVAL") {
            setStep(4);
          } else if (scData.tenant.activationStatus === "ACTIVE") {
            setActivationSuccess(true);
            setStep(4);
          }
        }
      }
    } catch (e) {
      console.error("Setup init error:", e);
    } finally {
      setLoading(false);
    }
  };

  // Step 1: Save Storage Path
  const handleSaveStorage = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const chosenPath = storageType === "DEFAULT" ? defaultDir : storageDir;
      const res = await fetch("/api/setup/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storageDirectory: chosenPath }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Server returned status ${res.status}. Ensure ClassOrbit service on port 3456 is active.`);
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to configure storage directory");
      }
      setStep(2);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to configure storage");
    } finally {
      setSubmitting(false);
    }
  };

  // Step 2: Validate School Details
  const handleProceedToPrincipal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolName.trim() || !schoolCode.trim()) {
      setErrorMsg("Please fill in the School Name and unique School Code.");
      return;
    }
    setErrorMsg(null);
    setStep(3);
  };

  // Step 3: Register School & Principal Account
  const handleRegisterSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (principalPassword !== confirmPassword) {
      setErrorMsg("Principal passwords do not match.");
      return;
    }

    if (principalPassword.length < 6) {
      setErrorMsg("Password must be at least 6 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/setup/school", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName,
          schoolCode,
          address,
          phone,
          email,
          currencySymbol,
          logoUrl,
          principalName,
          principalEmail,
          principalPassword,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Server returned status ${res.status}. Ensure ClassOrbit service on port 3456 is active.`);
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to register school");
      }

      setActivationToken(data.activationRequestToken);
      setHardwareId(data.hardwareId);
      setStep(4);
    } catch (err: any) {
      setErrorMsg(err.message || "School registration failed");
    } finally {
      setSubmitting(false);
    }
  };

  // Step 4: Verify & Activate License Key
  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/setup/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: licenseKeyInput.trim(),
          schoolCode,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Server returned status ${res.status}. Ensure ClassOrbit service on port 3456 is active.`);
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "License verification failed");
      }

      setActivationSuccess(true);
    } catch (err: any) {
      setErrorMsg(err.message || "Activation failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyToken = () => {
    if (!activationToken) return;
    navigator.clipboard.writeText(activationToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2500);
  };

  const handleBrowseFolder = async () => {
    // If running inside Electron desktop app, invoke native dialog
    if (typeof window !== "undefined" && (window as any).electronAPI?.selectFolder) {
      try {
        const folder = await (window as any).electronAPI.selectFolder();
        if (folder) {
          setStorageDir(folder);
          setStorageType("CUSTOM");
        }
      } catch (e) {
        console.error("Browse folder failed:", e);
      }
    } else {
      // Fallback for browser testing
      const customPath = prompt("Enter full folder path to store school database (e.g. D:\\SchoolData):", storageDir || "D:\\SchoolData");
      if (customPath) {
        setStorageDir(customPath);
        setStorageType("CUSTOM");
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between py-10 px-4 sm:px-6 lg:px-8">
      {/* Top Branding Header */}
      <div className="max-w-3xl mx-auto w-full text-center space-y-2">
        <div className="inline-flex items-center space-x-2.5 bg-blue-950/80 border border-blue-500/30 px-4 py-1.5 rounded-full text-blue-400 text-xs font-semibold tracking-wide">
          <ShieldCheck className="w-4 h-4 text-blue-400" />
          <span>CLASSORBIT ENTERPRISE INSTALLATION ASSISTANT</span>
        </div>
        <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
          Institutional Desktop Onboarding
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto">
          Configure local database storage, initialize your school, and authorize through the Super Admin licensing authority.
        </p>

        {/* Step Progression Indicators */}
        <div className="flex items-center justify-center space-x-3 pt-6">
          {[
            { num: 1, label: "Data Storage" },
            { num: 2, label: "School Details" },
            { num: 3, label: "Principal Setup" },
            { num: 4, label: "Vendor Activation" },
          ].map((s) => (
            <div key={s.num} className="flex items-center space-x-2">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  step === s.num
                    ? "bg-blue-600 text-white ring-4 ring-blue-500/20"
                    : step > s.num
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-800 text-slate-500 border border-slate-700"
                }`}
              >
                {step > s.num ? <Check className="w-3.5 h-3.5" /> : s.num}
              </div>
              <span
                className={`text-xs font-medium hidden sm:inline ${
                  step === s.num ? "text-white font-bold" : "text-slate-500"
                }`}
              >
                {s.label}
              </span>
              {s.num < 4 && <div className="w-6 h-0.5 bg-slate-800 hidden sm:block" />}
            </div>
          ))}
        </div>
      </div>

      {/* Main Form Container Card */}
      <div className="max-w-2xl mx-auto w-full bg-slate-800/80 border border-slate-700 rounded-2xl shadow-2xl p-6 sm:p-8 backdrop-blur-md my-8">
        {errorMsg && (
          <div className="mb-6 p-3.5 bg-rose-950/50 border border-rose-500/40 text-rose-300 rounded-xl text-xs flex items-center space-x-2.5 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-400">Loading installation environment...</span>
          </div>
        ) : (
          <>
            {/* ---------------- STEP 1: STORAGE LOCATION ---------------- */}
            {step === 1 && (
              <div className="space-y-6">
                <div className="border-b border-slate-700/60 pb-4">
                  <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                    <HardDrive className="w-5 h-5 text-blue-400" />
                    <span>Choose Where to Store School Data</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Select a dedicated local directory or external drive to hold your school SQLite database file.
                  </p>
                </div>

                <div className="space-y-4">
                  {/* Option A: Default */}
                  <label
                    onClick={() => setStorageType("DEFAULT")}
                    className={`block p-4 rounded-xl border cursor-pointer transition-all ${
                      storageType === "DEFAULT"
                        ? "bg-blue-950/40 border-blue-500 ring-2 ring-blue-500/20"
                        : "bg-slate-900/50 border-slate-700 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-start space-x-3">
                      <input
                        type="radio"
                        name="storageOption"
                        checked={storageType === "DEFAULT"}
                        onChange={() => setStorageType("DEFAULT")}
                        className="mt-1 text-blue-600"
                      />
                      <div>
                        <div className="text-sm font-bold text-white">
                          Standard System AppData Storage (Recommended)
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Automatically managed inside your user profile directory.
                        </p>
                        <div className="mt-2 p-2 bg-slate-950 rounded-lg text-[11px] font-mono text-slate-400 border border-slate-800 break-all">
                          {defaultDir || "%APPDATA%\\ClassOrbit\\data"}
                        </div>
                      </div>
                    </div>
                  </label>

                  {/* Option B: Custom Folder */}
                  <label
                    onClick={() => setStorageType("CUSTOM")}
                    className={`block p-4 rounded-xl border cursor-pointer transition-all ${
                      storageType === "CUSTOM"
                        ? "bg-blue-950/40 border-blue-500 ring-2 ring-blue-500/20"
                        : "bg-slate-900/50 border-slate-700 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-start space-x-3">
                      <input
                        type="radio"
                        name="storageOption"
                        checked={storageType === "CUSTOM"}
                        onChange={() => setStorageType("CUSTOM")}
                        className="mt-1 text-blue-600"
                      />
                      <div className="flex-1">
                        <div className="text-sm font-bold text-white">
                          Custom Folder or Dedicated Partition
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Store data on a specific disk drive (e.g. D:\SchoolData or external backup drive).
                        </p>

                        <div className="mt-3 flex items-center space-x-2">
                          <input
                            type="text"
                            placeholder="e.g. D:\SchoolData"
                            value={storageDir}
                            onChange={(e) => {
                              setStorageDir(e.target.value);
                              setStorageType("CUSTOM");
                            }}
                            className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={handleBrowseFolder}
                            className="px-3.5 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors"
                          >
                            <Folder className="w-3.5 h-3.5 text-blue-400" />
                            <span>Browse...</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </label>
                </div>

                <div className="pt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSaveStorage}
                    className="flex items-center space-x-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/30 transition-all"
                  >
                    <span>{submitting ? "Saving Path..." : "Save Location & Continue"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- STEP 2: SCHOOL DETAILS ---------------- */}
            {step === 2 && (
              <form onSubmit={handleProceedToPrincipal} className="space-y-5">
                <div className="border-b border-slate-700/60 pb-4">
                  <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                    <Building2 className="w-5 h-5 text-blue-400" />
                    <span>School Institutional Profile</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Enter the legal school identification details used on official fee receipts and reports.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      School Official Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Apex International School"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      School Code (e.g. APEX-SCH) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. APEX-01"
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-mono uppercase focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Currency Symbol
                    </label>
                    <input
                      type="text"
                      value={currencySymbol}
                      onChange={(e) => setCurrencySymbol(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white font-bold font-mono focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Campus Contact Phone
                    </label>
                    <input
                      type="text"
                      placeholder="+91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Official Contact Email
                    </label>
                    <input
                      type="email"
                      placeholder="office@school.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Full Campus Address
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Street, City, State, PIN"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {/* Logo Picker */}
                  <div className="sm:col-span-2 p-3 bg-slate-950/60 border border-slate-700 rounded-xl flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center overflow-hidden flex-shrink-0">
                        {logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
                        ) : (
                          <School className="w-6 h-6 text-slate-500" />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">School Logo (Optional)</div>
                        <p className="text-[11px] text-slate-400">Emblem printed on official fee receipts</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setLogoModalOpen(true)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg text-xs font-semibold text-slate-200 transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5 inline mr-1" />
                      {logoUrl ? "Change Logo" : "Upload Logo"}
                    </button>
                  </div>
                </div>

                <div className="pt-4 flex justify-between items-center">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="flex items-center space-x-1.5 text-xs text-slate-400 hover:text-white"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="submit"
                    className="flex items-center space-x-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/30 transition-all"
                  >
                    <span>Proceed to Principal Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}

            {/* ---------------- STEP 3: PRINCIPAL ACCOUNT ---------------- */}
            {step === 3 && (
              <form onSubmit={handleRegisterSchool} className="space-y-5">
                <div className="border-b border-slate-700/60 pb-4">
                  <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                    <UserCheck className="w-5 h-5 text-emerald-400" />
                    <span>Principal Account Provisioning</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    The Principal is the supreme institutional authority. Teachers and accountants are provisioned by the Principal after activation.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Principal Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dr. Rajesh Mehra"
                      value={principalName}
                      onChange={(e) => setPrincipalName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Principal Official Email (Login ID) *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="principal@school.edu"
                      value={principalEmail}
                      onChange={(e) => setPrincipalEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">
                        Principal Password *
                      </label>
                      <input
                        type="password"
                        required
                        placeholder="••••••••"
                        value={principalPassword}
                        onChange={(e) => setPrincipalPassword(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">
                        Confirm Password *
                      </label>
                      <input
                        type="password"
                        required
                        placeholder="••••••••"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4 flex justify-between items-center">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="flex items-center space-x-1.5 text-xs text-slate-400 hover:text-white"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back</span>
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex items-center space-x-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all"
                  >
                    <span>{submitting ? "Registering School..." : "Create School & Request Activation"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}

            {/* ---------------- STEP 4: SUPER ADMIN APPROVAL GATE ---------------- */}
            {step === 4 && (
              <div className="space-y-6">
                <div className="border-b border-slate-700/60 pb-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                      <Key className="w-5 h-5 text-amber-400" />
                      <span>Super Admin Activation &amp; Authorization</span>
                    </h2>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold ${
                        activationSuccess
                          ? "bg-emerald-950 text-emerald-400 border border-emerald-500/40"
                          : "bg-amber-950 text-amber-400 border border-amber-500/40"
                      }`}
                    >
                      {activationSuccess ? "✓ ACTIVE & APPROVED" : "PENDING APPROVAL"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Anti-piracy protected: Each school installation must be verified and cryptographically signed by the Super Admin.
                  </p>
                </div>

                {activationSuccess ? (
                  <div className="p-6 bg-emerald-950/40 border border-emerald-500/30 rounded-2xl text-center space-y-4">
                    <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto">
                      <Check className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">
                        School Software Successfully Activated!
                      </h3>
                      <p className="text-xs text-slate-300 mt-1">
                        Your installation is signed and authorized by the Super Admin. You can now log in as the Principal and provision your teachers and accountants.
                      </p>
                    </div>

                    <a
                      href="/login"
                      className="inline-flex items-center space-x-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-600/30 transition-all"
                    >
                      <span>Proceed to Principal Login</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Machine Fingerprint & Request Token Box */}
                    <div className="p-4 bg-slate-950 rounded-xl border border-slate-700/80 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                          Step 1: Your Installation Request Token
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          Hardware ID: {hardwareId || "Detecting..."}
                        </span>
                      </div>

                      <p className="text-xs text-slate-400">
                        Copy this request token and send it to the software vendor (Super Admin) to receive your signed authorization license key:
                      </p>

                      <div className="relative">
                        <textarea
                          readOnly
                          rows={3}
                          value={activationToken || `ORBIT-REQ-v1:${btoa(JSON.stringify({ schoolCode, hardwareId }))}`}
                          className="w-full p-2.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 focus:outline-none select-all"
                        />
                        <button
                          type="button"
                          onClick={handleCopyToken}
                          className="absolute right-2 bottom-3 px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded text-xs font-semibold flex items-center space-x-1 transition-colors shadow"
                        >
                          {copiedToken ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Token</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Step 2: Paste Signed License Key */}
                    <form onSubmit={handleActivateLicense} className="space-y-3">
                      <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Step 2: Enter Super Admin Signed License Key
                      </label>
                      <p className="text-xs text-slate-400">
                        Paste the cryptographically signed authorization key provided by the Super Admin:
                      </p>

                      <textarea
                        required
                        rows={3}
                        placeholder="ORBIT-LIC-v1:eyJzY2hvb2xDb2RlIjoi...:SIGNATURE"
                        value={licenseKeyInput}
                        onChange={(e) => setLicenseKeyInput(e.target.value)}
                        className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs font-mono text-emerald-400 focus:outline-none focus:border-emerald-500"
                      />

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full flex items-center justify-center space-x-2 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-emerald-600/30 transition-all"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{submitting ? "Validating Cryptographic Signature..." : "Verify & Unlock Software"}</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer Info */}
      <div className="max-w-2xl mx-auto w-full text-center text-xs text-slate-500 pb-4">
        ClassOrbit Desktop &bull; Secured with Asymmetric Cryptography &bull; Multi-Tenant Database Architecture
      </div>

      {/* School Logo Modal */}
      <ImageUploadModal
        isOpen={logoModalOpen}
        onClose={() => setLogoModalOpen(false)}
        title="Upload School Logo"
        description="Select PNG or JPG emblem for your school receipts and headers"
        currentImageUrl={logoUrl}
        onImageSaved={(url) => {
          setLogoUrl(url);
          setLogoModalOpen(false);
        }}
      />
    </div>
  );
}
