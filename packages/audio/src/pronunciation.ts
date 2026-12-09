import type { EntryKind, PronunciationOverride } from "@common-thread/schema";

export function applyPronunciationOverrides(
  text: string,
  overrides: PronunciationOverride[]
): string {
  let result = text;
  for (const item of overrides) {
    const escaped = item.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(`\\b${escaped}\\b`, "gi"), item.phonetic);
  }
  return result;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const ORDINALS: Record<number, string> = {
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
  5: "fifth",
  6: "sixth",
  7: "seventh",
  8: "eighth",
  9: "ninth",
  10: "tenth",
  11: "eleventh",
  12: "twelfth",
  13: "thirteenth",
  14: "fourteenth",
  15: "fifteenth",
  16: "sixteenth",
  17: "seventeenth",
  18: "eighteenth",
  19: "nineteenth",
  20: "twentieth",
  21: "twenty-first",
  22: "twenty-second",
  23: "twenty-third",
  24: "twenty-fourth",
  25: "twenty-fifth",
  26: "twenty-sixth",
  27: "twenty-seventh",
  28: "twenty-eighth",
  29: "twenty-ninth",
  30: "thirtieth",
  31: "thirty-first",
};

const ONES = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];

const TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];

function twoDigitToWords(n: number): string {
  if (n < 20) return ONES[n] ?? String(n);
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o === 0 ? (TENS[t] ?? "") : `${TENS[t] ?? ""}-${ONES[o] ?? ""}`;
}

export function formatSpokenYear(year: number): string {
  if (year >= 2000 && year <= 2009) {
    const rem = year - 2000;
    return rem === 0 ? "two thousand" : `two thousand ${ONES[rem] ?? rem}`;
  }
  if (year >= 1900 && year <= 2099) {
    const century = Math.floor(year / 100);
    const rem = year % 100;
    const centuryWords = twoDigitToWords(century);
    if (rem === 0) return `${centuryWords} hundred`;
    if (rem < 10) return `${centuryWords} oh ${ONES[rem] ?? rem}`;
    return `${centuryWords} ${twoDigitToWords(rem)}`;
  }
  return String(year);
}

/**
 * Formats an ISO date ("2024-10-14") into natural spoken English:
 * "October fourteenth, twenty twenty-four"
 */
export function formatSpokenDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = MONTHS[monthIdx];
  const dayWord = ORDINALS[day];
  if (!month || !dayWord) return isoDate;
  return `${month} ${dayWord}, ${formatSpokenYear(year)}`;
}

const ENTRY_KIND_SPOKEN: Record<EntryKind, string> = {
  interview: "Interview",
  video: "Video",
  record: "Public record",
  book: "Book excerpt",
  article: "Article",
  image: "Image exhibit",
  document: "Document",
  audio: "Audio recording",
};

export function formatEntryKindSpoken(kind: EntryKind): string {
  return ENTRY_KIND_SPOKEN[kind] ?? kind;
}
