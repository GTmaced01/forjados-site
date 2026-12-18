// Countdown to the calendar day, not a confirmed arrival/start time.
// Explicit Brasília offset keeps the target consistent across visitor time zones.
export const EDITION_DATE_LABEL = "12, 13 e 14 de março de 2027";
export const EDITION_START = Date.parse("2027-03-12T00:00:00-03:00");
export const EDITION_END = Date.parse("2027-03-15T00:00:00-03:00");

export function getEditionCountdown(now: number) {
  const status = now < EDITION_START ? "upcoming" : now < EDITION_END ? "edition" : "past";
  const secondsLeft = Math.max(0, Math.ceil((EDITION_START - now) / 1000));
  return {
    status,
    days: Math.floor(secondsLeft / 86400),
    hours: Math.floor(secondsLeft / 3600) % 24,
    minutes: Math.floor(secondsLeft / 60) % 60,
    seconds: secondsLeft % 60,
  } as const;
}
