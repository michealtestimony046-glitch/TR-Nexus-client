import test from "node:test";
import assert from "node:assert/strict";
import {
  CHRISTMAS_PROMO,
  CHRISTMAS_PROMO_DISMISSED_UNTIL_KEY,
  copyChristmasPromoCode,
  dismissChristmasPromo,
  formatChristmasCountdown,
  isChristmasPromoActive,
  isChristmasPromoDismissed,
  isChristmasPromoPage,
} from "../../src/christmas-promo-config.js";

const end = Date.parse(CHRISTMAS_PROMO.endsAt);

function memoryStorage() {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test("Christmas promo is visible before its configured UTC expiry and hidden after it", () => {
  assert.equal(CHRISTMAS_PROMO.endsAt, "2026-12-20T23:59:00.000Z");
  assert.equal(isChristmasPromoActive(end - 1), true);
  assert.equal(isChristmasPromoActive(end), true);
  assert.equal(isChristmasPromoActive(end + 1), false);
});

test("Christmas promo and seasonal theme are enabled in the launch config", () => {
  assert.equal(CHRISTMAS_PROMO.enabled, true);
  assert.equal(CHRISTMAS_PROMO.christmasTheme, true);
});

test("disabled Christmas promo is hidden even before endsAt", () => {
  assert.equal(isChristmasPromoActive(end - 86_400_000, { ...CHRISTMAS_PROMO, enabled: false }), false);
});

test("countdown text updates as time passes", () => {
  const firstNow = end - (12 * 24 + 4) * 60 * 60 * 1000;
  const laterNow = firstNow + 60 * 60 * 1000;
  assert.equal(formatChristmasCountdown(firstNow), "Ends in 12d 4h");
  assert.equal(formatChristmasCountdown(laterNow), "Ends in 12d 3h");
  assert.equal(formatChristmasCountdown(end), "Ends in 0m");
});

test("Copy code helper writes the configured code to the clipboard", async () => {
  const written = [];
  const clipboard = { async writeText(value) { written.push(value); } };
  assert.equal(await copyChristmasPromoCode(clipboard), true);
  assert.deepEqual(written, ["SHIPBYXMAS"]);
  assert.equal(await copyChristmasPromoCode(null), false);
});

test("banner page scope is limited to Home and Services", () => {
  assert.equal(isChristmasPromoPage("/"), true);
  assert.equal(isChristmasPromoPage("/services"), true);
  assert.equal(isChristmasPromoPage("/services/"), true);
  for (const pathname of ["/about", "/intake", "/portal", "/login", "/checkout/123"]) {
    assert.equal(isChristmasPromoPage(pathname), false, `${pathname} must not show the banner`);
  }
});

test("dismissal persists for exactly 24 hours", () => {
  const storage = memoryStorage();
  const now = Date.parse("2026-12-07T00:00:00.000Z");
  const dismissedUntil = dismissChristmasPromo(now, storage);
  assert.equal(dismissedUntil, now + 24 * 60 * 60 * 1000);
  assert.equal(storage.getItem(CHRISTMAS_PROMO_DISMISSED_UNTIL_KEY), String(dismissedUntil));
  assert.equal(isChristmasPromoDismissed(now + 23 * 60 * 60 * 1000, storage), true);
  assert.equal(isChristmasPromoDismissed(dismissedUntil, storage), false);
});
