import { redirect } from "next/navigation";

/** Kept so links saved from the first version still work. */
export default function Settings() {
  redirect("/app/me");
}
