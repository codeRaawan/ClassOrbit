"use client";

import React, { useState, useEffect } from "react";
import AppLayout from "@/components/layout/AppLayout";
import {
  UserCog,
  Plus,
  Shield,
  Mail,
  Phone,
  Check,
  X,
  AlertCircle,
  Lock,
  Trash2,
  RefreshCw,
  Camera,
  UserX,
  UserCheck,
  CreditCard,
} from "lucide-react";
import { formatDate } from "@/lib/utils";
import ImageUploadModal from "@/components/common/ImageUploadModal";

export default function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Form states
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"ACCOUNTANT" | "TEACHER">("ACCOUNTANT");
  const [phone, setPhone] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Avatar upload modal state
  const [avatarModalUserId, setAvatarModalUserId] = useState<string | null>(null);

  useEffect(() => {
    fetchUsers();
  }, [showArchived]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/users?includeArchived=${showArchived}`);
      if (res.ok) {
        const json = await res.json();
        setUsers(json.users || []);
      }
    } catch (e) {
      console.error("Fetch users failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          phone: phone.trim() || undefined,
          avatarUrl: avatarUrl.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create user account");
      }

      setSuccessMsg(`Successfully provisioned ${name} as ${role}!`);
      setModalOpen(false);
      setName("");
      setEmail("");
      setPassword("");
      setPhone("");
      setAvatarUrl("");
      fetchUsers();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to create account");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSoftDelete = async (userItem: any) => {
    const confirmed = confirm(
      `Mark ${userItem.name} (${userItem.role}) as departed?\n\nSafe Data Preservation: Their historical fee collections, receipts, and audit records will remain permanently intact and verified in reports.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/users/${userItem.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessMsg(data.message);
        fetchUsers();
      } else {
        alert(data.error || "Failed to delete user");
      }
    } catch (e) {
      console.error("Delete user error:", e);
    }
  };

  const handleRestoreUser = async (userItem: any) => {
    try {
      const res = await fetch(`/api/users/${userItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restore: true }),
      });
      if (res.ok) {
        setSuccessMsg(`Reinstated ${userItem.name} (${userItem.role}) to active staff!`);
        fetchUsers();
      }
    } catch (e) {
      console.error("Restore user error:", e);
    }
  };

  const handleSaveAvatar = async (newUrl: string) => {
    if (!avatarModalUserId) return;
    await fetch(`/api/users/${avatarModalUserId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ avatarUrl: newUrl }),
    });
    fetchUsers();
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Staff Management &amp; Access Control
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Principal can create and manage Accountant and Teacher accounts with historical work preservation
            </p>
          </div>

          <div className="flex items-center space-x-2.5">
            <button
              onClick={() => setShowArchived(!showArchived)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                showArchived
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {showArchived ? "Hide Departed Staff" : "Show Departed Staff"}
            </button>

            <button
              onClick={() => {
                setName("");
                setEmail("");
                setPassword("");
                setPhone("");
                setAvatarUrl("");
                setRole("ACCOUNTANT");
                setErrorMsg(null);
                setModalOpen(true);
              }}
              className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create Staff Account</span>
            </button>
          </div>
        </div>

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs flex items-center space-x-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Users Table */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center space-y-3 bg-white rounded-2xl border border-slate-200">
            <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-500">Loading authorized users...</span>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Staff Profile</th>
                    <th className="py-3 px-4">Official Email</th>
                    <th className="py-3 px-4">Role &amp; Privilege</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Lifetime Activity</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {users.map((u) => (
                    <tr
                      key={u.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        u.isDeleted ? "bg-slate-50/80 text-slate-400" : ""
                      }`}
                    >
                      {/* Avatar & Name */}
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-3">
                          <div className="relative group/userImg">
                            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center justify-center overflow-hidden border border-slate-200">
                              {u.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={u.avatarUrl}
                                  alt={u.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                u.name.slice(0, 2).toUpperCase()
                              )}
                            </div>

                            <button
                              onClick={() => setAvatarModalUserId(u.id)}
                              className="absolute -bottom-1 -right-1 p-1 bg-blue-600 text-white rounded-full opacity-0 group-hover/userImg:opacity-100 transition-opacity"
                              title="Upload staff photo"
                            >
                              <Camera className="w-2.5 h-2.5" />
                            </button>
                          </div>

                          <div>
                            <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                              <span>{u.name}</span>
                              {u.role === "PRINCIPAL" && (
                                <span className="text-[10px] px-1.5 py-0.2 bg-purple-100 text-purple-800 rounded font-bold">
                                  Director
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Joined {formatDate(u.createdAt)}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {u.email}
                      </td>

                      {/* Role */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                            u.role === "PRINCIPAL"
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : u.role === "ACCOUNTANT"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : u.role === "TEACHER"
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {u.role === "ACCOUNTANT" ? "Accountant (Exclusive Fee Desk)" : u.role}
                        </span>
                      </td>

                      {/* Phone */}
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {u.phone || "—"}
                      </td>

                      {/* Lifetime collections work */}
                      <td className="py-3 px-4 text-slate-600">
                        {u.role === "ACCOUNTANT" ? (
                          <span className="font-semibold text-emerald-700 flex items-center space-x-1">
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>{u._count?.payments || 0} receipts issued</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Class Faculty</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {u.isDeleted ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            Departed / Inactive
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Active Staff
                          </span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        {u.role !== "PRINCIPAL" && u.role !== "SUPER_ADMIN" && (
                          u.isDeleted ? (
                            <button
                              onClick={() => handleRestoreUser(u)}
                              className="px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
                            >
                              Restore
                            </button>
                          ) : (
                            <button
                              onClick={() => handleSoftDelete(u)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete staff account (preserves all past receipts & work)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal: Create Accountant or Teacher */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">
                  Provision Accountant or Teacher
                </h3>
                <button
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {errorMsg && (
                <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleCreateUser} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Staff Role *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRole("ACCOUNTANT")}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        role === "ACCOUNTANT"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-600/20"
                          : "border-slate-200 hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <div className="font-bold text-xs">Accountant</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Collects fees, adjusts structures, issues receipts
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRole("TEACHER")}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        role === "TEACHER"
                          ? "border-blue-600 bg-blue-50 text-blue-950 ring-2 ring-blue-600/20"
                          : "border-slate-200 hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <div className="font-bold text-xs">Teacher</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Access to student roster &amp; classroom profiles
                      </div>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Staff Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ramesh Chandra"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address (Login Username) *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. ramesh@apexschool.com"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Temporary Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Phone Number
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 00000"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Profile Avatar Web Link (Optional)
                  </label>
                  <input
                    type="url"
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://images.unsplash.com/photo-..."
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-800">
                  <strong>Safe Audit Design:</strong> If this staff member ever departs or quits in the future, deleting their account marks them as departed while strictly preserving all their past receipts and collections.
                </div>

                <div className="pt-2 flex justify-end space-x-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                  >
                    {submitting ? "Creating..." : "Provision Account"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Avatar Upload Modal */}
        <ImageUploadModal
          isOpen={!!avatarModalUserId}
          onClose={() => setAvatarModalUserId(null)}
          title="Upload Staff Profile Photo"
          description="Update avatar picture for selected staff member"
          onImageSaved={handleSaveAvatar}
        />
      </div>
    </AppLayout>
  );
}
