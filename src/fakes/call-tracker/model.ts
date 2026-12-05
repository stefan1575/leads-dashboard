// What the fake keeps for an account, in the shapes its API answers with.

export interface Company {
  id: string;
  name: string;
}

/** A tracking number. Its Source is the name the account gave it, such as "Google Ads". */
export interface TrackingNumber {
  id: string;
  companyId: string;
  number: string;
  source: string;
  /** Where a call to it rings: the company's own line. */
  forwardsTo: string;
}

export type Direction = "inbound" | "outbound";
export type CallStatus = "answered" | "missed";

export interface Call {
  id: string;
  companyId: string;
  trackingNumberId: string;
  trackingNumber: string;
  source: string;
  customerNumber: string;
  customerName: string;
  direction: Direction;
  status: CallStatus;
  startedAt: string;
  /** How long it lasted; a missed call's is how long it rang. */
  durationSeconds: number;
  hasRecording: boolean;
}

export interface Text {
  id: string;
  companyId: string;
  trackingNumberId: string;
  trackingNumber: string;
  source: string;
  customerNumber: string;
  direction: Direction;
  body: string;
  sentAt: string;
}

export interface History {
  companies: Company[];
  numbers: TrackingNumber[];
  calls: Call[];
  texts: Text[];
}
