import { NextResponse } from "next/server";
import { APP_TAG, finalizeBooking, getStripe } from "@/lib/booking/stripe-bookings";
import { originFromRequest } from "@/lib/booking/server-utils";
import { finalizeWalkup } from "@/lib/booking/walkup";
import { MONTHLY_TAG } from "@/lib/booking/config";
import { notifyOwner } from "@/lib/booking/alerts";

export const dynamic = "force-dynamic";

const PAID_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

export async function POST(request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature"), secret);
  } catch (err) {
    return NextResponse.json({ error: `Bad signature: ${err.message}` }, { status: 400 });
  }

  const session = event.data.object;
  if (PAID_EVENTS.has(event.type) && session?.metadata?.app === APP_TAG) {
    try {
      if (session.metadata.kind === "walkup") await finalizeWalkup(session.id);
      else await finalizeBooking(session.id, { origin: originFromRequest(request) });
    } catch (err) {
      // A 500 makes Stripe retry later.
      console.error("[webhook]", event.type, session.id, err);
      return NextResponse.json({ error: "Failed to process booking" }, { status: 500 });
    }
  }

  // A monthly subscription (the unlisted /monthly page). Nothing to finalize;
  // just tell the owner so they can call the customer and set up pickup.
  if (event.type === "checkout.session.completed" && session?.metadata?.app === MONTHLY_TAG) {
    const who = session.customer_details || {};
    const n = session.metadata.bikes;
    await notifyOwner({
      title: `MONTHLY RENTAL PAID: ${who.name || "someone"}, ${n} bike${n === "1" ? "" : "s"}, ${session.metadata.months} mo`,
      lines: [
        `${who.name || "(no name)"} \u00b7 ${who.phone || "no phone"} \u00b7 ${who.email || "no email"}`,
        `Starts ${session.metadata.start}, return by ${session.metadata.end}. Card is saved on file for late days or damage.`,
        "Call or text them to set up pickup, check ID and sign the rental agreement.",
      ],
      urgent: true,
      url: "https://dashboard.stripe.com/subscriptions",
    });
  }

  return NextResponse.json({ received: true });
}
