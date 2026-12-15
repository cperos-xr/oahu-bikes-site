// The rental waiver and card-on-file consent shown on a parked bike's page.
// DRAFT: have a Hawaii attorney review it before relying on it. Bump
// WAIVER_VERSION whenever the words change; each rental records the version.

import { PHONE } from "./config";

export const WAIVER_VERSION = "2026-12-12";

export const WAIVER_TITLE = "Rental agreement and release of liability";

export const WAIVER_SECTIONS = [
  {
    heading: "Riding is risky",
    body: "I understand that riding an electric bicycle can cause serious injury or death, to me or to other people, and can damage property. Roads, paths, weather, traffic, other riders and the bike itself can all be hazards. I choose to ride, and I accept those risks.",
  },
  {
    heading: "Release",
    body: "To the fullest extent the law allows, I release and hold harmless Oahu E-bikes LLC (doing business as Oahu.BIKE and XRTech), its owner, staff and partners from claims for injury, death or loss that arise from my use of the bike, including claims about ordinary negligence. This does not release anyone from gross negligence or willful misconduct.",
  },
  {
    heading: "Rules of the road",
    body: "I am 18 or older and the person whose photo ID I will show. I will wear the helmet, obey Hawaii traffic and e-bike laws, ride sober, carry no passengers, and keep to roads and paths where e-bikes are allowed. I will lock the bike with the U-lock every time I stop, and I will not lend it to anyone.",
  },
  {
    heading: "The bike is my responsibility",
    body: "From the moment I open the lockbox until I return the bike and lock it in the same spot, I am responsible for it. If it is lost, stolen, or damaged beyond normal wear, I will pay for the repair or replacement, up to the bike's replacement value (including its battery, lock and helmet). Late returns may be charged for the extra time.",
  },
  {
    heading: "Card on file",
    body: "I authorize Oahu.BIKE to keep the card I pay with on file and to charge it for the amounts in the paragraph above if they come up after my rental, after telling me what the charge is for. I will use a real credit or debit card in my own name (no prepaid or gift cards).",
  },
  {
    heading: "ID check",
    body: "I agree to a photo ID and selfie check run by Stripe. Oahu.BIKE keeps the result of the check (verified or not, my name and date of birth as shown on the ID) so it can identify me if there is a problem with the bike.",
  },
  {
    heading: "Problems",
    body: `If anything goes wrong, or I need help, I will call or text ${PHONE} right away. In an emergency, I will call 911 first.`,
  },
];

// Short lines shown next to the "I agree" checkbox.
export const WAIVER_SUMMARY =
  "I have read the rental agreement and release of liability, I am 18 or older, and I agree to it. I'll show a photo ID and pay with my own credit or debit card.";
