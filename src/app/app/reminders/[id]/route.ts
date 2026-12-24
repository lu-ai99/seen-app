import { requireFamily } from "@/lib/family";
import { calendarFile } from "@/lib/calendar";
import { medicineEvents, type Reminder } from "@/lib/reminders";

/** A medicine's times as a calendar file that repeats and rings. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireFamily();
  const { data } = await supabase.from("reminders").select("*").eq("id", (await params).id).eq("kind", "medicine").maybeSingle();
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(calendarFile(medicineEvents(data as Reminder, new URL(request.url).searchParams.has("named"))), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="reminder.ics"', "Cache-Control": "private, no-store" },
  });
}
