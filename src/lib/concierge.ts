// The guest concierge line (forwards to the Heyo routing line) and its
// seasonal copy. Festive copy runs 1 Dec – 5 Jan (IST) every year.
export const CONCIERGE_PHONE = "+91-9009800809";
export const CONCIERGE_TEL = "tel:+919009800809";

/** True from 1 December to 5 January inclusive, in India time. */
export function isFestiveSeason(at: Date = new Date()): boolean {
  const ist = new Date(at.getTime() + 5.5 * 3_600_000);
  const month = ist.getUTCMonth(); // 0 = Jan
  const day = ist.getUTCDate();
  return month === 11 || (month === 0 && day <= 5);
}

export function conciergeCopy(at?: Date) {
  const festive = isFestiveSeason(at);
  return festive
    ? {
        festive,
        desk: "Christmas & New Year Private Desk",
        line: "for unpublished direct rates",
        short: "Festive Private Desk",
        card: "Festive & NYE Dates · Call Concierge for Private Tariff",
        sidebar: "Call Concierge for Festive Direct Rate",
      }
    : {
        festive,
        desk: "Direct Villa Concierge",
        line: "for unpublished private rates",
        short: "Villa Concierge",
        card: "Direct Villa Concierge · Call for Private Rates",
        sidebar: "Call Concierge for a Private Direct Rate",
      };
}
