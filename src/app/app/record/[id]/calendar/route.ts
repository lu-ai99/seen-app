import { requireFamily } from "@/lib/family";
import { clock, specialtyName } from "@/lib/constants";
import { VISIT_ALARMS, calendarFile, isTime } from "@/lib/calendar";

/** One visit as a calendar file. Phones and computers open it in their own calendar. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireFamily();
  const query = new URL(request.url).searchParams;
  const { data: visit } = await supabase.from("records").select("id, title, record_date, visit_time, specialty, provider").eq("id", id).eq("type", "visit").maybeSingle();
  if (!visit?.record_date) return new Response("Not found", { status: 404 });
  const time = clock(visit.visit_time) ?? (isTime(query.get("time")) ? query.get("time") : null);
  const { data: mine } = await supabase.from("reminders").select("minutes_before").eq("record_id", id).eq("is_on", true).maybeSingle();
  const alarms = time && mine ? mine.minutes_before.map((m: number) => `-PT${m}M`) : VISIT_ALARMS(time);
  const named = query.has("named");
  const file = calendarFile([{
    uid: `${visit.id}@seen`, date: visit.record_date, time, alarms,
    title: named ? visit.title || specialtyName(visit.specialty) || "Appointment" : "Appointment", place: named ? visit.provider : null,
  }]);
  return new Response(file, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="appointment.ics"', "Cache-Control": "private, no-store" },
  });
}
