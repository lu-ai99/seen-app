import Link from "next/link";
import { ArrowLeft, Bandage, ChevronRight, FileText, FlaskConical, Pill, Plus, ScanLine, Stethoscope, Syringe, type LucideIcon } from "lucide-react";
import { formatDate, typeLabel } from "@/lib/constants";

export type Tone = "midnight" | "teal" | "lime" | "lilac" | "tint" | "grey" | "mist" | "red";

/** What each kind of record looks like, everywhere in the app. */
export const TYPE_LOOK: Record<string, { icon: LucideIcon; tone: Tone }> = {
  lab: { icon: FlaskConical, tone: "teal" },
  imaging: { icon: ScanLine, tone: "lime" },
  prescription: { icon: Pill, tone: "tint" },
  vaccine: { icon: Syringe, tone: "grey" },
  visit: { icon: Stethoscope, tone: "grey" },
  surgery: { icon: Bandage, tone: "mist" },
  other: { icon: FileText, tone: "grey" },
};

export function Leaf({ color, className = "" }: { color: string; className?: string }) {
  return (
    <svg className={`leaf ${className}`} viewBox="0 0 100 100" fill={color} aria-hidden="true">
      <path d="M100 0C100 55 55 100 0 100C0 45 45 0 100 0Z" />
    </svg>
  );
}

export function Logo({ onDark = false }: { onDark?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- small static SVG
  return <img className="logo" src={onDark ? "/seen-logo-on-dark.svg" : "/seen-logo.svg"} alt="SEEN" width={113} height={22} />;
}

export function Back({ href, white = false }: { href: string; white?: boolean }) {
  return <Link href={href} transitionTypes={["back"]} aria-label="Back" className={`back no-print${white ? " white" : ""}`}><ArrowLeft aria-hidden /></Link>;
}

export function Head({ title, sub }: { title: string; sub?: React.ReactNode }) {
  return <header className="head"><h1>{title}</h1>{sub && <p>{sub}</p>}</header>;
}

/** The emergency card opens at once, without any motion. */
export const opensAs = (href: string) => (/\/emergency(\?|$)/.test(href) ? ["still"] : undefined);

export function Tile({ href, title, sub, icon: Icon, tone = "grey", wide = false }: {
  href: string; title: string; sub?: React.ReactNode; icon?: LucideIcon; tone?: Tone; wide?: boolean;
}) {
  return (
    <Link href={href} transitionTypes={opensAs(href)} className={`tile ${tone}${wide ? " wide" : ""}`}>
      <span className="tile-top"><span className="tile-title">{title}</span>{Icon && <Icon aria-hidden />}</span>
      {sub && <span className="tile-sub">{sub}</span>}
    </Link>
  );
}

export function AddLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="add"><Plus aria-hidden />{children}</Link>;
}

export function Fact({ label, children, tone = "grey", big = false, wide = true }: {
  label: string; children: React.ReactNode; tone?: Tone | "white"; big?: boolean; wide?: boolean;
}) {
  return <div className={`fact ${tone}${big ? " big" : ""}${wide ? " wide" : ""}`}><span>{label}</span><div>{children}</div></div>;
}

export type RecordRowData = { id: string; type: string; title: string; record_date: string | null; country: string | null };

export function RecordRow({ record, note, undated = false }: { record: RecordRowData; note?: string; /** Under a heading that is the day. */ undated?: boolean }) {
  const { icon: Icon, tone } = TYPE_LOOK[record.type] ?? TYPE_LOOK.other;
  return (
    <Link href={`/app/record/${record.id}`} className="record-row">
      <span className={`square ${tone}`}><Icon aria-hidden /></span>
      <span className="row-text">
        <strong>{record.title}</strong>
        <span>{[note ?? typeLabel(record.type), !undated && formatDate(record.record_date), record.country].filter(Boolean).join(", ")}</span>
      </span>
      <ChevronRight className="arrow" aria-hidden />
    </Link>
  );
}

export function Point({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="point"><span className="square grey ink"><Icon aria-hidden /></span>
      <span className="row-text"><strong>{title}</strong>{children && <span>{children}</span>}</span></div>
  );
}

/** One line that says what just happened, or what went wrong. */
export function Message({ error, saved }: { error?: string; saved?: string | false }) {
  if (error) return <p className="message problem" role="alert">{error}</p>;
  if (saved) return <p className="message" role="status">{saved}</p>;
  return null;
}
