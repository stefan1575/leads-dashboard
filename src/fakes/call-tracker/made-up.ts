// Every name, business and number the fake hands out comes from here, and every one is made up.
// Phone numbers use 555-0100 to 555-0199, the range set aside for fiction in the North American plan.

import type { Random } from "./random.ts";

export const firstNames = [
  "Avery",
  "Blake",
  "Carmen",
  "Dorian",
  "Elsie",
  "Fletcher",
  "Greta",
  "Hollis",
  "Imani",
  "Jasper",
  "Kendra",
  "Lionel",
  "Marisol",
  "Nolan",
  "Opal",
  "Percy",
  "Quinn",
  "Rosalind",
  "Silas",
  "Tamsin",
  "Ulric",
  "Vera",
  "Wendell",
  "Xenia",
  "Yusuf",
  "Zelda",
] as const;

export const lastNames = [
  "Ashdown",
  "Brightwater",
  "Calloway",
  "Dunmore",
  "Elsworth",
  "Fairbrook",
  "Glenhaven",
  "Hartwell",
  "Ironside",
  "Juniper",
  "Kestrel",
  "Larkspur",
  "Merriweather",
  "Northcott",
  "Oakhurst",
  "Pembrook",
  "Quarrington",
  "Ravenscroft",
  "Stillwater",
  "Thistlewood",
  "Underhill",
  "Vantreight",
  "Wexley",
] as const;

const placeWords = [
  "Copper Creek",
  "Blue Heron",
  "Maple Hollow",
  "Granite Ridge",
  "Silver Pine",
  "Lantern Bay",
  "Foxglove",
  "Red Cedar",
  "Willow Bend",
  "Stonegate",
  "Juniper Hill",
  "Tall Grass",
] as const;

const trades = [
  "Plumbing",
  "Roofing",
  "Heating & Air",
  "Electric",
  "Landscaping",
  "Pest Control",
  "Garage Doors",
  "Window Cleaning",
  "Tree Care",
  "Painting",
] as const;

export const sources = [
  "Google Ads",
  "Website",
  "Yard Signs",
  "Facebook",
  "Direct Mail",
  "Google Business Profile",
  "Truck Wrap",
  "Radio",
] as const;

const areaCodes = [
  "201",
  "212",
  "303",
  "312",
  "404",
  "415",
  "512",
  "602",
  "617",
  "702",
  "713",
  "720",
  "801",
  "813",
  "907",
  "916",
  "971",
  "206",
  "214",
  "305",
] as const;

export const inboundTexts = [
  "Hi, do you have any openings this week?",
  "Can someone come out for a quote?",
  "Following up on my call from earlier.",
  "What are your hours on Saturday?",
  "Is this still the right number to book?",
  "Hello? Still waiting to hear back.",
] as const;

export const outboundTexts = [
  "Thanks for reaching out! When is a good time to call you?",
  "We can come by Thursday morning. Does that work?",
  "Sorry we missed you. Calling you back shortly.",
  "You're booked. See you soon!",
] as const;

/** Whether a number is one of the fictional ones this fake hands out. */
export function isMadeUpNumber(number: string): boolean {
  return /^\+1\d{3}55501\d{2}$/.test(number);
}

export function businessName(random: Random): string {
  return `${random.pick(placeWords)} ${random.pick(trades)}`;
}

export function personName(random: Random): string {
  return `${random.pick(firstNames)} ${random.pick(lastNames)}`;
}

/** Hands out fictional numbers, each once. */
export interface NumberPool {
  take(): string;
}

export function numberPool(random: Random): NumberPool {
  const all = areaCodes.flatMap((area) =>
    Array.from({ length: 100 }, (_, n) => `+1${area}55501${String(n).padStart(2, "0")}`),
  );
  const order = random.shuffle(all);
  let at = 0;
  return {
    take() {
      const number = order[at];
      at += 1;
      if (number === undefined) throw new Error("the fake ran out of made-up numbers");
      return number;
    },
  };
}
