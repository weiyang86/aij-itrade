import assert from "node:assert/strict";
import test from "node:test";
import { scheduleIsDue } from "../../../async-runtime/runtime-contracts";
import { calendarMonth, parseHolidayFeed } from "./holiday-feed";

test("the monthly calendar job is due once per Beijing calendar month across year end", () => {
  const schedule = { calendarMonthTimeZone: "Asia/Shanghai" };
  const december = new Date("2026-12-05T00:00:00Z");
  const lastSecond = new Date("2026-12-31T15:59:59Z");
  const firstSecond = new Date("2026-12-31T16:00:00Z");
  assert.equal(scheduleIsDue(schedule, null, december), true);
  assert.equal(scheduleIsDue(schedule, december, lastSecond), false);
  assert.equal(scheduleIsDue(schedule, december, firstSecond), true);
  assert.equal(scheduleIsDue(schedule, firstSecond, new Date("2027-01-31T15:59:59Z")), false);
  assert.equal(calendarMonth(firstSecond), "2027-01");
});

test("public holiday feeds support folded titles, exclusive end dates and source allowlisting", () => {
  const feed = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20261225",
    "DTEND;VALUE=DATE:20261227",
    "SUMMARY:Malaysia: Holiday (Regional",
    "  Holiday)",
    "URL:https://example.test/other",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20260230",
    "SUMMARY:Invalid calendar date",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  assert.deepEqual(parseHolidayFeed(feed, "MY", "2026-12"), [{
    date: "2026-12-25", end: "2026-12-27", title: "Holiday (Regional Holiday)",
    url: "https://www.officeholidays.com/countries/malaysia", regional: true,
  }]);
  assert.throws(() => parseHolidayFeed(feed, "MY", "2027-01"), /Incomplete/);
  assert.throws(() => parseHolidayFeed("<html></html>", "MY", "2026-12"), /Invalid/);
});
