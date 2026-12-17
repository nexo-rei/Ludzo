"use client";
import { ReactNode } from "react";
import WorkspaceNav from "@/components/layout/WorkspaceNav";
import GamingBottomNav from "@/components/gaming/GamingBottomNav";
import { ToastContainer } from "@/components/ui/Toast";

export default function GamingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden gaming-workspace gaming-gradient-bg text-slate-100">
      <WorkspaceNav />
      <ToastContainer />
      <main className="gaming-content relative z-10">{children}</main>
      <GamingBottomNav />
    </div>
  );
}
