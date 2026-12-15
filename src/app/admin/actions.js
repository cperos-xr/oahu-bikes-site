"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cancelBooking, confirmBooking, declineBooking } from "@/lib/booking/stripe-bookings";
import { runBikeAction } from "@/lib/booking/bike-ops";
import {
  endAdminSession,
  isAdmin,
  originFromHeaders,
  passwordMatches,
  startAdminSession,
} from "@/lib/booking/server-utils";

export async function loginAction(formData) {
  if (!passwordMatches(String(formData.get("password") || ""))) redirect("/admin?error=login");
  await startAdminSession();
  redirect("/admin");
}

export async function logoutAction() {
  await endAdminSession();
  redirect("/admin");
}

export async function cancelAction(formData) {
  if (!(await isAdmin())) redirect("/admin");
  let booking = null;
  try {
    booking = await cancelBooking(String(formData.get("sessionId") || ""), { origin: await originFromHeaders() });
  } catch (err) {
    console.error("[admin cancel]", err);
  }
  revalidatePath("/admin");
  redirect(booking ? `/admin?done=${encodeURIComponent(booking.ref)}` : "/admin?error=cancel");
}

async function runBookingAction(formData, fn, verb) {
  if (!(await isAdmin())) redirect("/admin");
  let booking = null;
  try {
    booking = await fn(String(formData.get("sessionId") || ""), { origin: await originFromHeaders() });
  } catch (err) {
    console.error(`[admin ${verb}]`, err);
  }
  revalidatePath("/admin");
  redirect(booking ? `/admin?${verb}=${encodeURIComponent(booking.ref)}` : `/admin?error=${verb}`);
}

export async function confirmAction(formData) {
  return runBookingAction(formData, confirmBooking, "confirmed");
}

export async function declineAction(formData) {
  return runBookingAction(formData, declineBooking, "declined");
}

// One form action for every bike button: put out, take off, move, new code, private rental, returned.
export async function bikeAction(formData) {
  if (!(await isAdmin())) redirect("/admin");
  const get = (k) => String(formData.get(k) || "").trim();
  let result;
  try {
    result = await runBikeAction(get("action"), {
      bike: get("bike"),
      spot: get("spot"),
      combo: get("combo"),
      until: get("until"),
      days: get("days"),
      who: get("who"),
      note: get("note"),
    });
  } catch (err) {
    console.error("[admin bike]", err);
  }
  revalidatePath("/admin");
  const message = result ? result.results.map((r) => r.message).join(" ") : "That didn't go through. Try again.";
  redirect(`/admin?${result?.ok ? "bikeok" : "bikeerr"}=${encodeURIComponent(message)}#bikes`);
}
