import Link from "next/link";
import { Home, Users, LogOut, Stethoscope, Settings } from "lucide-react";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="shell">
        <div className="topbar">
          <Link className="wordmark" href="/app"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></Link>
          <form action="/auth/signout" method="post"><button className="btn ghost small" type="submit"><LogOut size={16} />Sign out</button></form>
        </div>
        {children}
      </main>
      <div className="bottomnav no-print">
        <nav>
          <Link href="/app"><Home size={20} />Home</Link>
          <Link href="/app/doctors"><Stethoscope size={20} />Doctors</Link>
          <Link href="/app/family"><Users size={20} />Family</Link>
          <Link href="/app/settings"><Settings size={20} />Settings</Link>
        </nav>
      </div>
    </>
  );
}
