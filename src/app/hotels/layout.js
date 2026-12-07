// Hotel pages are kept for hotels that sign up (and as examples to show one),
// but there are no partner hotels yet, so they stay out of search results and
// aren't linked from the site.
export const metadata = { robots: { index: false, follow: false } };

export default function HotelsLayout({ children }) {
  return children;
}
