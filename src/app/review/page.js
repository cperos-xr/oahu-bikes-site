import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Leave a review | Oahu E-Bikes",
  description: "Rode with Oahu E-Bikes? A quick review helps other visitors find us.",
  robots: { index: false, follow: true },
};

// Google: the "write a review" form for the Oahu E-bikes Business Profile.
const GOOGLE_REVIEW_URL =
  "https://search.google.com/local/writereview?placeid=ChIJ_UEHbUFtAHwRi_UB60UctgI";

// Yelp: set this once the Yelp business page is claimed. It is the page's
// alias from its yelp.com/biz/<alias> address, e.g. "oahu-e-bikes-honolulu".
// While it is empty the Yelp button is simply not shown.
const YELP_BIZ_ALIAS = "oahu-e-bikes-urban-honolulu";
const YELP_REVIEW_URL = YELP_BIZ_ALIAS
  ? `https://www.yelp.com/writeareview/biz/${YELP_BIZ_ALIAS}`
  : "";

export default function ReviewPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-teal-50 text-slate-800 flex items-center justify-center px-4">
      <section className="w-full max-w-md text-center py-16">
        <div className="flex justify-center gap-1 text-amber-400" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star key={i} className="h-8 w-8 fill-current" />
          ))}
        </div>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Mahalo for riding with us!</h1>
        <p className="mt-3 text-slate-600">
          If you had a good ride, a quick review means a lot to a small local business and helps
          other visitors find us. It takes about a minute.
        </p>

        <div className="mt-8 space-y-3">
          <Button asChild size="lg" className="w-full rounded-2xl">
            <a href={GOOGLE_REVIEW_URL} rel="noopener">
              Review us on Google
            </a>
          </Button>
          {YELP_REVIEW_URL && (
            <Button asChild size="lg" variant="outline" className="w-full rounded-2xl">
              <a href={YELP_REVIEW_URL} rel="noopener">
                Review us on Yelp
              </a>
            </Button>
          )}
        </div>

        <p className="mt-6 text-xs text-slate-500">
          Google and Yelp ask you to sign in to post. Had a problem instead? Call or text us at
          (808) 427-4040 and we will make it right.
        </p>
      </section>
    </main>
  );
}
