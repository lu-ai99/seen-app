"use client";
import { Printer } from "lucide-react";
export function PrintButton() {
  return <button className="btn secondary" style={{ flex: 1 }} onClick={() => window.print()}><Printer size={16} />Print / PDF</button>;
}
