"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { returnWalkup } from "@/lib/booking/walkup";

// The rider taps "I returned the bike" on their confirmation page.
export async function returnBikeAction(formData) {
  const sessionId = String(formData.get("sessionId") || "");
  if (!sessionId.startsWith("cs_")) redirect("/");
  try {
    await returnWalkup(sessionId);
  } catch (err) {
    console.error("[return bike]", err);
  }
  revalidatePath("/book/confirmed");
  redirect(`/book/confirmed?session_id=${encodeURIComponent(sessionId)}`);
}
