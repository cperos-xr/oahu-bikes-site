import { NextResponse } from "next/server";
import { MIN_LEAD_DAYS, MAX_ADVANCE_DAYS, MONTHLY_MAX_BIKES, MONTHLY_MAX_MONTHS, MONTHLY_PRICE_CENTS, MONTHLY_TAG } from "@/lib/booking/config";
import { getStripe } from "@/lib/booking/stripe-client";
import { originFromRequest } from "@/lib/booking/server-utils";
import { addDays, addMonths, hawaiiDateStr, hawaiiToMs } from "@/lib/booking/time";

export const dynamic = "force-dynamic";

const pretty = (dateStr) =>
  new Date(hawaiiToMs(dateStr, "12:00")).toLocaleDateString("en-US", { timeZone: "Pacific/Honolulu", month: "short", day: "numeric", year: "numeric" });

export async function POST(request) {
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "Checkout isn't switched on yet. Please call or text us." }, { status: 503 });
  }
  let input;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (input?.agreed !== true) {
    return NextResponse.json({ error: "Please agree to the monthly rental terms." }, { status: 400 });
  }
  const bikes = Math.floor(Number(input.bikes));
  if (!Number.isInteger(bikes) || bikes < 1 || bikes > MONTHLY_MAX_BIKES) {
    return NextResponse.json({ error: `Choose 1 to ${MONTHLY_MAX_BIKES} bikes.` }, { status: 400 });
  }
  const months = Math.floor(Number(input.months));
  if (!Number.isInteger(months) || months < 1 || months > MONTHLY_MAX_MONTHS) {
    return NextResponse.json({ error: `Choose 1 to ${MONTHLY_MAX_MONTHS} months.` }, { status: 400 });
  }
  const start = String(input.start || "");
  const today = hawaiiDateStr(Date.now());
  if (hawaiiToMs(start) == null || start < addDays(today, MIN_LEAD_DAYS) || start > addDays(today, MAX_ADVANCE_DAYS)) {
    return NextResponse.json({ error: "Please pick a start date from tomorrow onward." }, { status: 400 });
  }
  const end = addMonths(start, months);

  const origin = originFromRequest(request);
  const metadata = { app: MONTHLY_TAG, bikes: String(bikes), months: String(months), start, end };
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          // One line, priced per bike-month, so the total is bikes x months x $500.
          quantity: bikes * months,
          price_data: {
            currency: "usd",
            unit_amount: MONTHLY_PRICE_CENTS,
            product_data: {
              name: "Monthly e-bike rental (per bike, per month)",
              description: `${bikes} bike${bikes === 1 ? "" : "s"} for ${months} month${months === 1 ? "" : "s"}: ${pretty(start)} to ${pretty(end)}. Helmet and U-lock included.`,
            },
          },
        },
      ],
      // Keep the card on file so late days or a damaged / unreturned bike can be
      // charged later. The checkout text below is the customer's agreement.
      customer_creation: "always",
      payment_intent_data: { setup_future_usage: "off_session", metadata },
      phone_number_collection: { enabled: true },
      billing_address_collection: "auto",
      allow_promotion_codes: true,
      metadata,
      custom_text: {
        submit: {
          message:
            `By paying you agree to the monthly rental terms and the rental agreement (${origin}/waiver). ` +
            "You let Oahu E-bikes charge this card for late days ($50/day if you keep the bike past your end date without telling us) and for repair or replacement if the bike is damaged, lost or not returned. After 72 hours late with no word, the bike is treated as stolen and reported to the police, and the card is charged $1,800 for its replacement.",
        },
      },
      success_url: `${origin}/monthly/thanks`,
      cancel_url: `${origin}/monthly`,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[monthly checkout]", err);
    return NextResponse.json({ error: "We couldn't start checkout. Please try again, or call or text us." }, { status: 502 });
  }
}
