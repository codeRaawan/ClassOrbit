"use client";

import React, { useState, useRef } from "react";
import { X, Upload, Camera, Image as ImageIcon, Link as LinkIcon, Check, AlertCircle, RefreshCw } from "lucide-react";

interface ImageUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  currentImageUrl?: string | null;
  onImageSaved: (newUrl: string) => Promise<void> | void;
}

export default function ImageUploadModal({
  isOpen,
  onClose,
  title,
  description = "Upload an image from your device or paste an image URL",
  currentImageUrl,
  onImageSaved,
}: ImageUploadModalProps) {
  const [tab, setTab] = useState<"upload" | "url">("upload");
  const [previewUrl, setPreviewUrl] = useState<string>(currentImageUrl || "");
  const [urlInput, setUrlInput] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to upload image");
      }

      setPreviewUrl(data.url);
    } catch (err: any) {
      setErrorMsg(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleApplyUrl = () => {
    if (urlInput.trim()) {
      setPreviewUrl(urlInput.trim());
      setErrorMsg(null);
    }
  };

  const handleSave = async () => {
    if (!previewUrl) {
      setErrorMsg("Please select or upload an image first");
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onImageSaved(previewUrl);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save image");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">{description}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="p-6 space-y-4">
          {/* Tabs */}
          <div className="flex border-b border-slate-200">
            <button
              onClick={() => setTab("upload")}
              className={`flex-1 py-2 text-xs font-semibold border-b-2 text-center transition-colors ${
                tab === "upload"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Upload Device Image
            </button>
            <button
              onClick={() => setTab("url")}
              className={`flex-1 py-2 text-xs font-semibold border-b-2 text-center transition-colors ${
                tab === "url"
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Paste Image URL
            </button>
          </div>

          {/* Tab 1: Upload */}
          {tab === "upload" && (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 flex flex-col items-center justify-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-blue-50/30 text-center"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center mb-2">
                <Upload className="w-5 h-5" />
              </div>
              <div className="text-xs font-semibold text-slate-800">
                Click to choose image file
              </div>
              <div className="text-[10px] text-slate-400 mt-1">
                Supports JPG, PNG, WEBP, GIF (Max 5MB)
              </div>
              {uploading && (
                <div className="mt-3 flex items-center space-x-1.5 text-xs text-blue-600 font-medium">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading to server...</span>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: URL */}
          {tab === "url" && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Direct Image Web Link
              </label>
              <div className="flex space-x-2">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://images.unsplash.com/photo-..."
                  className="flex-1 text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  Apply
                </button>
              </div>
            </div>
          )}

          {/* Preview Section */}
          {previewUrl && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-500 uppercase">
                Image Preview
              </span>
              <div className="relative w-full h-36 rounded-xl border border-slate-200 overflow-hidden bg-slate-100 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="w-full h-full object-cover"
                  onError={() => setErrorMsg("Could not load preview from this URL")}
                />
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !previewUrl}
              className="flex items-center space-x-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? "Saving..." : "Save Image"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
