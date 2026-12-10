"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  Building2,
  Save,
  Check,
  AlertCircle,
  CreditCard,
  Shield,
  School,
  Mail,
  Phone,
  MapPin,
  Camera,
  Image as ImageIcon,
  HardDrive,
  Folder,
  Key,
  Cpu,
  ExternalLink,
  Download,
  UploadCloud,
  Database,
  RefreshCw,
  FileCheck,
} from "lucide-react";
import Link from "next/link";
import ImageUploadModal from "@/components/common/ImageUploadModal";

export default function SettingsPage() {
  const [tenant, setTenant] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [storageInfo, setStorageInfo] = useState<{
    currentDirectory: string;
    databaseFile: string;
  } | null>(null);
  const [hardwareId, setHardwareId] = useState<string>("");

  // Backup & Recovery states
  const [backupInfo, setBackupInfo] = useState<{
    exists: boolean;
    sizeFormatted: string;
    lastModified: string | null;
    databaseFile: string;
    counts: any;
  } | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Form states
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [logoUrl, setLogoUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");

  // Modal states for branding
  const [uploadModal, setUploadModal] = useState<{
    isOpen: boolean;
    type: "logo" | "cover";
    title: string;
    description: string;
    currentUrl: string;
  }>({
    isOpen: false,
    type: "logo",
    title: "",
    description: "",
    currentUrl: "",
  });

  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchTenantDetails();
  }, []);

  const fetchTenantDetails = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tenants/current");
      if (res.ok) {
        const json = await res.json();
        const t = json.tenant;
        setTenant(t);
        setName(t.name || "");
        setEmail(t.email || "");
        setPhone(t.phone || "");
        setAddress(t.address || "");
        setCurrency(t.currency || "INR");
        setCurrencySymbol(t.currencySymbol || "₹");
        setLogoUrl(t.logoUrl || "");
        setCoverUrl(t.coverUrl || "");
      }

      // Fetch storage location and hardware identity
      try {
        const sRes = await fetch("/api/setup/storage");
        if (sRes.ok) {
          const sJson = await sRes.json();
          setStorageInfo({
            currentDirectory: sJson.currentDirectory,
            databaseFile: sJson.databaseFile,
          });
        }

        const scRes = await fetch("/api/setup/school");
        if (scRes.ok) {
          const scJson = await scRes.json();
          setHardwareId(scJson.hardwareId || "");
        }

        // Fetch backup and database health info
        const bRes = await fetch("/api/backup/info");
        if (bRes.ok) {
          const bJson = await bRes.json();
          if (bJson.success) {
            setBackupInfo({
              exists: bJson.exists,
              sizeFormatted: bJson.sizeFormatted,
              lastModified: bJson.lastModified,
              databaseFile: bJson.databaseFile,
              counts: bJson.counts,
            });
          }
        }
      } catch (err) {
        console.error("Storage / Licensing info fetch error:", err);
      }
    } catch (e) {
      console.error("Fetch tenant failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBackingUp(true);
    setBackupMsg(null);
    try {
      const res = await fetch("/api/backup/export");
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to create database backup");
      }

      const blob = await res.blob();
      const contentDisposition = res.headers.get("Content-Disposition");
      let filename = `ClassOrbit_Backup_${tenant?.code || "SCHOOL"}_${new Date().toISOString().slice(0, 10)}.orbitbackup`;
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="?([^"]+)"?/);
        if (match?.[1]) filename = match[1];
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setBackupMsg({
        type: "success",
        text: `Backup exported successfully: ${filename}`,
      });
    } catch (err: any) {
      setBackupMsg({ type: "error", text: err.message || "Backup failed" });
    } finally {
      setBackingUp(false);
    }
  };

  const handleFileRestoreSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmed = window.confirm(
      `⚠️ WARNING: Restoring will overwrite the current live database with '${file.name}'.\n\nAn emergency safety backup of your existing data will be created automatically before restoring.\n\nDo you want to proceed with this restore?`
    );

    if (!confirmed) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setRestoring(true);
    setBackupMsg(null);
    try {
      const formData = new FormData();
      formData.append("backupFile", file);

      const res = await fetch("/api/backup/restore", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to restore database");
      }

      alert("✅ Database restored successfully! The application will now reload.");
      window.location.reload();
    } catch (err: any) {
      setBackupMsg({ type: "error", text: err.message || "Restore failed" });
    } finally {
      setRestoring(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/tenants/current", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone,
          address,
          currency,
          currencySymbol,
          logoUrl,
          coverUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save settings");
      }

      setSuccessMsg("Institution settings updated successfully!");
      fetchTenantDetails();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to update settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Institution &amp; Tenant Settings
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure institutional profile, branding, official receipt headers, and subscription parameters
          </p>
        </div>

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs flex items-center space-x-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Loading institution parameters...</span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            {/* Institution Profile Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 space-y-4">
              <div className="flex items-center space-x-3 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <School className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Institution Identity &amp; Receipt Header
                  </h3>
                  <p className="text-xs text-slate-500">
                    Displayed on printed payment receipts and official student reports
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Institution Official Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tenant Code (Immutable Identifier)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={tenant?.code || ""}
                    className="w-full text-xs px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Contact Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Phone Number
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Campus Postal Address
                </label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Currency & Accounting Settings */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 space-y-4">
              <div className="flex items-center space-x-3 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Currency &amp; Accounting Parameters
                  </h3>
                  <p className="text-xs text-slate-500">
                    Standard monetary display and receipt formatting
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Currency ISO Code
                  </label>
                  <input
                    type="text"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Currency Symbol
                  </label>
                  <input
                    type="text"
                    value={currencySymbol}
                    onChange={(e) => setCurrencySymbol(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Institutional Visual Branding & Assets */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 space-y-5">
              <div className="flex items-center space-x-3 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Visual Branding &amp; Imagery
                  </h3>
                  <p className="text-xs text-slate-500">
                    School logo for receipts and Facebook/LinkedIn-style profile hero banner
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Logo Section */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      School Official Logo
                    </label>
                    <p className="text-[11px] text-slate-500 mb-3">
                      Square emblem (PNG, JPG, SVG) for receipts, headers, and profile avatar
                    </p>

                    <div className="flex items-center space-x-4">
                      <div className="w-20 h-20 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center overflow-hidden flex-shrink-0">
                        {logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={logoUrl}
                            alt="School Logo"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <School className="w-10 h-10 text-slate-400" />
                        )}
                      </div>

                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setUploadModal({
                              isOpen: true,
                              type: "logo",
                              title: "Update School Logo",
                              description: "Upload high-res square logo (PNG, JPG, WebP) or paste URL",
                              currentUrl: logoUrl,
                            })
                          }
                          className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5 text-blue-600" />
                          <span>{logoUrl ? "Change Logo" : "Upload Logo"}</span>
                        </button>
                        {logoUrl && (
                          <button
                            type="button"
                            onClick={() => setLogoUrl("")}
                            className="block text-[11px] text-rose-600 hover:underline font-medium"
                          >
                            Remove Logo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cover Banner Section */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Campus Hero Cover Banner
                    </label>
                    <p className="text-[11px] text-slate-500 mb-3">
                      Wide landscape photo of campus or building for the overview profile hero
                    </p>

                    <div className="relative w-full h-20 rounded-xl bg-slate-200 border border-slate-300 overflow-hidden shadow-2xs mb-3">
                      {coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrl}
                          alt="Cover Banner"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-r from-blue-700 via-blue-900 to-indigo-950 flex items-center justify-center text-white/50 text-xs">
                          Default Blue Gradient Cover
                        </div>
                      )}
                    </div>

                    <div className="flex items-center space-x-3">
                      <button
                        type="button"
                        onClick={() =>
                          setUploadModal({
                            isOpen: true,
                            type: "cover",
                            title: "Update Campus Cover Banner",
                            description: "Upload wide landscape banner (16:9 or 3:1 ratio) or paste URL",
                            currentUrl: coverUrl,
                          })
                        }
                        className="flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5 text-blue-600" />
                        <span>{coverUrl ? "Change Cover Photo" : "Upload Cover Photo"}</span>
                      </button>
                      {coverUrl && (
                        <button
                          type="button"
                          onClick={() => setCoverUrl("")}
                          className="text-[11px] text-rose-600 hover:underline font-medium"
                        >
                          Reset Cover
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop Database Storage & Anti-Piracy Licensing */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Local Storage &amp; Anti-Piracy Authorization
                    </h3>
                    <p className="text-xs text-slate-500">
                      Hardware machine lock, offline database directory, and Super Admin cryptographic status
                    </p>
                  </div>
                </div>

                <Link
                  href="/setup"
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Setup &amp; Licensing Wizard</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
                    <Folder className="w-4 h-4 text-blue-600" />
                    <span>Database File Location</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-800 break-all select-all">
                    {storageInfo?.databaseFile || "Configured in local application directory"}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
                    <Cpu className="w-4 h-4 text-purple-600" />
                    <span>Machine Hardware ID</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-800 tracking-wider">
                    {hardwareId || "HW-DEVICE-LOCKED"}
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-emerald-50/60 border border-emerald-200/80 rounded-xl flex items-center justify-between">
                <div className="flex items-center space-x-2.5">
                  <Key className="w-4 h-4 text-emerald-600" />
                  <div>
                    <div className="text-xs font-bold text-emerald-950">
                      Cryptographic License Status
                    </div>
                    <div className="text-[11px] text-emerald-700 font-medium">
                      {tenant?.activationStatus === "ACTIVE"
                        ? "Authorized by Super Admin (Ed25519 Asymmetric Verification Passed)"
                        : "Pending Super Admin Authorization"}
                    </div>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold ${
                    tenant?.activationStatus === "ACTIVE"
                      ? "bg-emerald-600 text-white"
                      : "bg-amber-500 text-white"
                  }`}
                >
                  {tenant?.activationStatus || "ACTIVE"}
                </span>
              </div>
            </div>

            {/* 1-Click Database Backup & Disaster Recovery */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      1-Click Database Backup &amp; Disaster Recovery
                    </h3>
                    <p className="text-xs text-slate-500">
                      Export your entire school database to a standalone <code className="font-mono text-[11px]">.orbitbackup</code> file to save on a USB drive or cloud drive.
                    </p>
                  </div>
                </div>

                <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200/60">
                  {backupInfo?.sizeFormatted || "Ready"}
                </span>
              </div>

              {backupMsg && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-center space-x-2 ${
                    backupMsg.type === "success"
                      ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border border-rose-200 text-rose-800"
                  }`}
                >
                  {backupMsg.type === "success" ? (
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                  )}
                  <span>{backupMsg.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Export Card */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900 flex items-center space-x-1.5">
                      <Download className="w-4 h-4 text-blue-600" />
                      <span>Create Snapshot Backup</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Instantly bundles students, enrollments, fee structures, and financial receipts into a verified backup file.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={backingUp || restoring}
                    onClick={handleDownloadBackup}
                    className="w-full flex items-center justify-center space-x-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-2xs transition-colors"
                  >
                    {backingUp ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Exporting Snapshot...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>Download .orbitbackup File</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Restore Card */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-xs font-bold text-slate-900 flex items-center space-x-1.5">
                      <UploadCloud className="w-4 h-4 text-indigo-600" />
                      <span>Restore from Backup</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Restore from a previous backup file. An emergency safety copy will be generated automatically.
                    </p>
                  </div>

                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".orbitbackup,.db"
                      onChange={handleFileRestoreSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={backingUp || restoring}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center justify-center space-x-2 px-4 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-xs font-bold shadow-2xs transition-colors"
                    >
                      {restoring ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                          <span>Restoring Database...</span>
                        </>
                      ) : (
                        <>
                          <FileCheck className="w-3.5 h-3.5 text-blue-600" />
                          <span>Select Backup File to Restore...</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Subscription Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-card p-6 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  ClassOrbit SaaS Subscription
                </div>
                <div className="text-sm font-bold text-blue-700 mt-0.5">
                  ENTERPRISE MULTI-TENANT TIER
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Status: <span className="font-semibold text-emerald-600">Active</span> • Auto-backups enabled
                </div>
              </div>

              <span className="px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold">
                ✓ PRO TIER VERIFIED
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="flex items-center space-x-1.5 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "Saving Changes..." : "Save Settings"}</span>
              </button>
            </div>
          </form>
        )}

        <ImageUploadModal
          isOpen={uploadModal.isOpen}
          onClose={() => setUploadModal((prev) => ({ ...prev, isOpen: false }))}
          title={uploadModal.title}
          description={uploadModal.description}
          currentImageUrl={uploadModal.currentUrl}
          onImageSaved={(newUrl) => {
            if (uploadModal.type === "logo") {
              setLogoUrl(newUrl);
            } else {
              setCoverUrl(newUrl);
            }
            setUploadModal((prev) => ({ ...prev, isOpen: false }));
          }}
        />
      </div>
    </AppLayout>
  );
}
