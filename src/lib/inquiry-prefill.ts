// Client-side. The property page's availability picker publishes the guest's
// chosen dates + guest count here, so the inquiry form (CallbackDialog) opens
// already filled in. Module state only: it's per tab and resets on reload.
export type InquiryPrefill = { checkIn: string; checkOut: string; guests: number | null };

let current: InquiryPrefill | null = null;

export function setInquiryPrefill(v: InquiryPrefill | null): void {
  current = v;
}

export function getInquiryPrefill(): InquiryPrefill | null {
  return current;
}
