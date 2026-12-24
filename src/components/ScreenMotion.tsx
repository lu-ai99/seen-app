"use client";
import { ViewTransition } from "react";
import { usePathname } from "next/navigation";

// "back" and "still" come from the links, see ui.tsx, and "tab" from the bottom menu. Anything else goes one step deeper.
const OPEN = { back: "back", still: "none", tab: "soft", default: "deeper" };

/** Screens open from the side they lead to. The emergency card, and phones set to less motion, change at once. */
export function ScreenMotion({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const still = path.endsWith("/emergency");
  return (
    <ViewTransition key={path} enter={still ? "none" : OPEN} exit={still ? "none" : OPEN} update={still ? "none" : "soft"} default="none">
      <main className="shell">{children}</main>
    </ViewTransition>
  );
}
