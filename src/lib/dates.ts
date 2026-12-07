// Calendar days in Singapore time, so a server running in UTC still agrees with the drivers' phones.
const TZ = "Asia/Singapore";

/** YYYY-MM-DD in Singapore, offset by whole days from now. */
export function sgDay(offset = 0, now = new Date()): string {
  const today = now.toLocaleDateString("en-CA", { timeZone: TZ });
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
