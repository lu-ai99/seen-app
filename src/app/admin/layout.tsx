import Link from "next/link";
import { Logo } from "@/components/ui";
import { requireAdmin } from "@/lib/admin";

export const metadata = { title: "SEEN admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <main className="shell admin">
      <header className="hello"><Logo /><nav className="chips"><Link className="chip" href="/admin">People</Link><Link className="chip" href="/admin/plans">Plans</Link></nav></header>
      {children}
    </main>
  );
}
