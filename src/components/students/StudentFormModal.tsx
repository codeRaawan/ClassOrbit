"use client";

import React, { useState, useEffect } from "react";
import { X, UserPlus, Save, AlertCircle, Camera, Upload, Trash2, User } from "lucide-react";

interface StudentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  classes: { id: string; name: string; sections: { id: string; name: string }[] }[];
  activeSessionId?: string;
  initialData?: any;
}

export default function StudentFormModal({
  isOpen,
  onClose,
  onSuccess,
  classes = [],
  activeSessionId,
  initialData,
}: StudentFormModalProps) {
  const [name, setName] = useState("");
  const [admissionNumber, setAdmissionNumber] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [motherName, setMotherName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("MALE");
  const [mobile, setMobile] = useState("");
  const [address, setAddress] = useState("");
  const [commuteMethod, setCommuteMethod] = useState("SELF");
  const [transportStop, setTransportStop] = useState("");
  const [transportFee, setTransportFee] = useState("0");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) {
      setName(initialData.name || "");
      setAdmissionNumber(initialData.admissionNumber || "");
      setFatherName(initialData.fatherName || "");
      setMotherName(initialData.motherName || "");
      setDob(initialData.dob ? initialData.dob.split("T")[0] : "");
      setGender(initialData.gender || "MALE");
      setMobile(initialData.mobile || "");
      setAddress(initialData.address || "");
      setCommuteMethod(initialData.commuteMethod || "SELF");
      setTransportStop(initialData.transportStop || "");
      setTransportFee(String(initialData.transportFee || "0"));
      setAvatarUrl(initialData.avatarUrl || "");
      if (initialData.enrollment) {
        setClassId(initialData.enrollment.classId || "");
        setSectionId(initialData.enrollment.sectionId || "");
        setRollNumber(initialData.enrollment.rollNumber || "");
      }
    } else {
      setName("");
      setAdmissionNumber("");
      setFatherName("");
      setMotherName("");
      setDob("");
      setGender("MALE");
      setMobile("");
      setAddress("");
      setCommuteMethod("SELF");
      setTransportStop("");
      setTransportFee("0");
      setRollNumber("");
      setAvatarUrl("");
      if (classes.length > 0) {
        setClassId(classes[0].id);
        if (classes[0].sections.length > 0) {
          setSectionId(classes[0].sections[0].id);
        }
      }
    }
  }, [initialData, classes, isOpen]);

  // Update sections dropdown when class changes
  const selectedClassObj = classes.find((c) => c.id === classId);
  const availableSections = selectedClassObj?.sections || [];

  const handleClassChange = (newClassId: string) => {
    setClassId(newClassId);
    const cls = classes.find((c) => c.id === newClassId);
    if (cls && cls.sections.length > 0) {
      setSectionId(cls.sections[0].id);
    } else {
      setSectionId("");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "students");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to upload student photo");
      }

      setAvatarUrl(data.url);
    } catch (err: any) {
      setErrorMsg(err.message || "Photo upload failed");
    } finally {
      setUploadingAvatar(false);
    }
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const payload = {
        name,
        admissionNumber: admissionNumber || undefined,
        fatherName,
        motherName: motherName || undefined,
        dob: dob || undefined,
        gender,
        mobile,
        address,
        commuteMethod,
        transportStop: transportStop || undefined,
        transportFee: Number(transportFee) || 0,
        avatarUrl: avatarUrl || undefined,
        classId,
        sectionId,
        rollNumber: rollNumber || undefined,
        sessionId: activeSessionId,
      };

      const url = initialData ? `/api/students/${initialData.id}` : "/api/students";
      const method = initialData ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save student record");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {initialData ? "Edit Student Details" : "New Student Admission"}
              </h3>
              <p className="text-xs text-slate-500">
                Permanent student profile and active session enrollment
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Avatar Upload / Preview */}
          <div className="flex items-center space-x-4 p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="relative w-16 h-16 rounded-xl bg-slate-200 border border-slate-300 overflow-hidden flex items-center justify-center flex-shrink-0 shadow-2xs">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={name || "Student"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-8 h-8 text-slate-400" />
              )}
              {uploadingAvatar && (
                <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <label className="block text-xs font-bold text-slate-700">
                Student Photo (Optional)
              </label>
              <p className="text-[11px] text-slate-500 mb-2">
                Upload student ID photo (PNG, JPG, WebP up to 5MB)
              </p>

              <div className="flex items-center space-x-2">
                <label className="cursor-pointer inline-flex items-center space-x-1.5 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors">
                  <Camera className="w-3.5 h-3.5 text-blue-600" />
                  <span>{avatarUrl ? "Change Photo" : "Upload Photo"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                    disabled={uploadingAvatar}
                  />
                </label>

                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl("")}
                    className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                    title="Remove photo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Student Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Admission Number (Auto if blank)
              </label>
              <input
                type="text"
                value={admissionNumber}
                onChange={(e) => setAdmissionNumber(e.target.value)}
                placeholder="e.g. ADM-2025-001"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Father&apos;s Name *
              </label>
              <input
                type="text"
                required
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                placeholder="e.g. Rajesh Sharma"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mother&apos;s Name
              </label>
              <input
                type="text"
                value={motherName}
                onChange={(e) => setMotherName(e.target.value)}
                placeholder="e.g. Sunita Sharma"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mobile Number * (Stored as String)
              </label>
              <input
                type="text"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Roll Number
              </label>
              <input
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 1001"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Enroll in Class *
              </label>
              <select
                required
                value={classId}
                onChange={(e) => handleClassChange(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
              >
                <option value="">Select Class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Section *
              </label>
              <select
                required
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
              >
                <option value="">Select Section</option>
                {availableSections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Residential Address *
            </label>
            <textarea
              required
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Flat 402, Sunshine Heights, Civil Lines"
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Commute Method & Transportation */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
              <span>Student Commute &amp; Transport Setup</span>
              <span className="text-[10px] text-slate-400 font-normal">Controls Transport Fee</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Commute Method *
                </label>
                <select
                  value={commuteMethod}
                  onChange={(e) => setCommuteMethod(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 bg-white"
                >
                  <option value="SELF">Self / Walking</option>
                  <option value="SCHOOL_BUS">School Bus</option>
                  <option value="VAN">School Van</option>
                  <option value="AUTO">Auto / Rickshaw</option>
                  <option value="PRIVATE">Private Vehicle / Parent Drop</option>
                </select>
              </div>

              {(commuteMethod === "SCHOOL_BUS" || commuteMethod === "VAN") && (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Bus / Van Stop or Route
                    </label>
                    <input
                      type="text"
                      value={transportStop}
                      onChange={(e) => setTransportStop(e.target.value)}
                      placeholder="e.g. Sector 14 Gate #2"
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Monthly Transport Fee (₹)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={transportFee}
                      onChange={(e) => setTransportFee(e.target.value)}
                      placeholder="0.00"
                      className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center space-x-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{submitting ? "Saving..." : "Save Student"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
