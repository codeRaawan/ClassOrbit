import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClassOrbit — School & Coaching Management SaaS",
  description: "Production-oriented multi-tenant School & Coaching Management System",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased selection:bg-blue-600 selection:text-white">
        {children}
      </body>
    </html>
  );
}
