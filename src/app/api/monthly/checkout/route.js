import { NextResponse } from "next/server";
import { MONTHLY_MAX_BIKES, MONTHLY_PRICE_CENTS, MONTHLY_TAG } from "@/lib/booking/config";
import { getStripe } from "@/lib/booking/stripe-client";
import { originFromRequest } from "@/lib/booking/server-utils";

export const dynamic = "force-dynamic";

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

  const origin = originFromRequest(request);
  const metadata = { app: MONTHLY_TAG, bikes: String(bikes) };
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [
        {
          quantity: bikes,
          price_data: {
            currency: "usd",
            recurring: { interval: "month" },
            unit_amount: MONTHLY_PRICE_CENTS,
            product_data: {
              name: "Monthly e-bike rental",
              description: "One e-bike per month with helmet and U-lock. Cancel any time.",
            },
          },
        },
      ],
      phone_number_collection: { enabled: true },
      billing_address_collection: "auto",
      allow_promotion_codes: true,
      metadata,
      subscription_data: { metadata },
      custom_text: {
        submit: { message: `By subscribing you agree to the monthly rental terms and the rental agreement at ${origin}/waiver.` },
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
