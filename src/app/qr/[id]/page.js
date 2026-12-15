import { redirect } from "next/navigation";

// Older stickers pointed here; the bike page is /bike/<number>.
export default async function QRBookingPage({ params }) {
  const { id } = await params;
  redirect(`/bike/${encodeURIComponent(id)}`);
}
