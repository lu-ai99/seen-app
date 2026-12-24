import { BottomNav } from "@/components/BottomNav";
import { ScreenMotion } from "@/components/ScreenMotion";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ScreenMotion>{children}</ScreenMotion>
      <BottomNav />
    </>
  );
}
