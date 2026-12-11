import { requireFamily } from "@/lib/family";
import { MODULES } from "@/lib/constants";
import { updateSettings } from "../actions";

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const { profile, user } = await requireFamily();
  return (
    <>
      <p className="eyebrow">Settings</p>
      <h1 style={{ marginTop: 8 }}>Your SEEN</h1>
      <p className="muted small">{user.email}</p>
      {saved && <p className="success section">Saved.</p>}
      <form action={updateSettings} className="section stack">
        <label className="field"><span>Your name</span><input name="display_name" defaultValue={profile.displayName ?? ""} /></label>
        <div className="card stack">
          <h3>Account</h3>
          <label className="choice"><input type="radio" name="account_mode" value="personal" defaultChecked={profile.mode === "personal"} /> <span><strong>Just me</strong><br /><span className="tiny muted">A personal record. You can still add family.</span></span></label>
          <label className="choice"><input type="radio" name="account_mode" value="family" defaultChecked={profile.mode === "family"} /> <span><strong>Me and my family</strong></span></label>
        </div>
        <div className="card stack">
          <h3>Sections</h3>
          {MODULES.map((m) => (
            <label key={m.value} className="choice">
              <input type="checkbox" name="modules" value={m.value} defaultChecked={profile.modules.includes(m.value)} />
              <span><strong>{m.emoji} {m.label}</strong><br /><span className="tiny muted">{m.hint}</span></span>
            </label>
          ))}
        </div>
        <label className="field"><span>Countries where you&apos;ve received care</span><input name="countries" defaultValue={profile.countries.join(", ")} /></label>
        <p className="tiny muted">Language: English. Arabic is coming soon.</p>
        <button className="btn full">Save</button>
      </form>
    </>
  );
}
