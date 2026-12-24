"use client";
import { useEffect } from "react";
import { markActivitySeen } from "@/app/app/results-actions";

/** Opening the list is what makes it seen, not loading it ahead of time. */
export function MarkSeen({ until }: { until: string }) {
  useEffect(() => { void markActivitySeen(until); }, [until]);
  return null;
}
