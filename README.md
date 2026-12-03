# Oahu.BIKE

Next.js site for Oahu.BIKE e-bike rentals, with its own booking system
(Stripe Checkout, no Peek/FareHarbor).

```bash
npm install
cp .env.example .env.local   # add your Stripe test key
npm run dev                  # http://localhost:3000
```

## How booking works

**Bookings are requests, with 24 hours' notice.** Checkout only *authorizes* the
customer's card. You get an alert on every channel that's switched on (phone push via
Bark or ntfy, Discord, email), call or text the customer, then press **Confirm & charge** or
**Decline** in `/admin`. Declining releases the hold: no charge, no refund, no Stripe
fee. Alerts start polite and get louder until you tap one (a cron in `vercel.json` runs
every 5 minutes; timings are in `config.js`):

1. New request: a polite banner (sound or vibration, follows silent mode).
2. About 5 minutes later: a second polite banner.
3. About 10 minutes in, if you haven't tapped either: a critical alarm that rings through
   silent mode and Do Not Disturb, repeated every 10 minutes, day or night.

Tapping any alert opens a signed link (`/api/bookings/ack`) that turns the alarm off and
opens `/admin`. After that you get a polite reminder every hour, 7 AM to 9 PM Hawaii time,
until you confirm or decline. Stripe drops a card hold after 7 days, so
confirm before then. The customer sees (808) 427-4040 everywhere for anything sooner
than 24 hours.

Alert setup (Vercel > Settings > Environment Variables, then redeploy):

- **iPhone alarm (recommended):** install the free Bark app, allow Critical Alerts, and
  set `BARK_KEY` to the key in its URL. Polite alerts are time-sensitive banners; the
  alarm is a critical alert (through silent mode and Do Not Disturb) that rings for 30
  seconds. ntfy pushes
  never reached our iPhone, so Bark is the one to rely on there.
- **Phone alarm (Android):** install the ntfy app, subscribe to a long random topic name, and set
  `NTFY_TOPIC` to it. New requests arrive at max priority. In the app, give that topic
  a loud custom sound. To have ntfy *phone* you as well, set `NTFY_TOKEN` and
  `NTFY_CALL=yes` (paid ntfy.sh plan, verified number).
- **Discord:** set `DISCORD_WEBHOOK_URL` (and `DISCORD_MENTION` to ping yourself).
- **Email:** the Resend settings below.

`/admin` shows which ones are on.


- **`/book`** is the booking page (hotel pages embed the same form). Customers pick
  a rental, date, time, number of bikes and a pickup spot, then pay on Stripe's hosted
  checkout page.
- **Stripe is the database.** Each booking is a Stripe Checkout Session with the booking
  details in its metadata, so there's nothing else to host or keep in sync.
- **No overbooking:** availability is checked live, and bikes are held for 30 minutes
  while someone is in checkout. If two people pay for the last bikes at the same instant,
  the later payment is refunded automatically and both of you get told.
- **`/book/confirmed`** shows the customer their booking; Stripe emails the receipt.
- **`/admin`** (password protected) lists upcoming bookings with name, phone and email,
  and has a one-click **Cancel & refund**. Refunding a payment in the Stripe dashboard
  also frees the bikes.

Prices, fleet size, pickup spots, pickup hours, lead time, blackout dates and rental
terms all live in [`src/lib/booking/config.js`](src/lib/booking/config.js).

## Setup (one time)

No Stripe products are needed — prices come from `config.js`.

1. **Stripe API key.** Stripe Dashboard → Developers → API keys. Add
   `STRIPE_SECRET_KEY` to Vercel (Project → Settings → Environment Variables).
   Start with the `sk_test_…` key.
2. **Webhook.** Stripe Dashboard → Developers → Webhooks → Add endpoint:
   - URL: `https://oahu.bike/api/stripe/webhook`
   - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`
   - Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
3. **Admin password.** Set `ADMIN_PASSWORD` to something long.
4. **Site URL.** Set `SITE_URL=https://oahu.bike`.
5. **Stripe emails.** Settings → Customer emails → turn on *Successful payments*
   (customer receipts). Your profile → Notifications → turn on *Successful payments*
   (you get an email per booking).
6. **Payment methods (optional).** Settings → Payment methods: Apple Pay and Google Pay
   work automatically; you can also turn on Cash App Pay, Link, etc.
7. Redeploy, make a test booking with card `4242 4242 4242 4242`, check `/admin`, then
   cancel it there.
8. **Go live:** repeat steps 1–2 with your live key and a live-mode webhook, and redeploy.

### Optional: booking emails

With [Resend](https://resend.com) connected, customers get a confirmation with pickup
details and you get an alert with their phone number for every booking, auto-refund and
cancellation. Verify the `oahu.bike` domain in Resend, then set `RESEND_API_KEY`,
`BOOKING_EMAIL_FROM` (e.g. `Oahu.BIKE <bookings@oahu.bike>`) and `BOOKING_NOTIFY_EMAIL`.

## Day to day

- New request → your phone goes off (and Discord/email) → call or text the customer →
  **Confirm & charge** in `/admin` → text them the lockbox code and pin before pickup.
- Customer cancels → `/admin` → **Cancel & refund**.
- Bike in the shop or a day off → add an entry to `BLACKOUTS` in `config.js`, push.
