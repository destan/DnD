// Smoke test for the v2 UI preview (dist/v2/index.html): pinned status bar, item-slot board,
// typed damage with Resistant Armor, Aid on yourself, Spell-Refueling Ring, slots left on spell tiles.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const url = "file://" + fileURLToPath(new URL("../dist/v2/index.html", import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(url);

// Pinned bar: HP, AC, slot dots; Rest setup starts folded with a summary
assert.match(await page.textContent("#pin"), /45\/45HP/);
assert.match(await page.textContent("#pin"), /●●●●1st slots/);
assert.equal(await page.getAttribute("#rest", "open"), null);
assert.match(await page.textContent("#restSum"), /Guardian · Homunculus Servant · AC 18/);

// Slot board: Repulsion Shield on the shield, Enhanced Defense pushed to the armor, ring missing
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ inf: ["ed", "rs", "sr"] })));
await page.reload();
await page.click("#rest summary");
const board = await page.textContent("#slotBoard");
assert.match(board, /ArmorEnhanced Defense/);
assert.match(board, /ShieldRepulsion Shield/);
assert.match(board, /no ring in gear/);
assert.match(await page.textContent("#pin"), /20AC/);

// Spell tiles show slots left; Spell-Refueling Ring gives a 2nd-level slot back at end of turn
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ inf: ["sr", "ra"], raType: "fire", used: { s2: 1 } })));
await page.reload();
await page.click('#simSteps button:has-text("Action")');
assert.match(await page.textContent('.opt[data-o="shatter"]'), /2nd: 1 left/);
await page.click('.opt[data-o="refuel"]');
await page.click('#simSteps button:has-text("Summary")');
await page.click("#simNext"); // End turn
assert.match(await page.textContent("#hpMsg"), /got back a 2nd-level slot/);
assert.match(await page.textContent("#pin"), /●●2nd slots/);

// Typed damage: fire is halved by Resistant Armor (fire), cold isn't
await page.fill("#hpAmt", "9"); await page.selectOption("#hpType", "fire"); await page.click("#hpDmg");
assert.match(await page.textContent("#hpMsg"), /halved 9 fire to 4/);
assert.match(await page.textContent("#pin"), /41\/45HP/);
await page.fill("#hpAmt", "3"); await page.selectOption("#hpType", "cold"); await page.click("#hpDmg");
assert.match(await page.textContent("#pin"), /38\/45HP/);

// Aid on yourself: +5 max and current, shown up top; long rest ends it
await page.click("#simNew");
await page.click('#simSteps button:has-text("Action")');
await page.click('.opt[data-o="aid"]');
assert.equal(await page.getAttribute('[data-aidself="1"]', "aria-pressed"), "true");
await page.click('#simSteps button:has-text("Summary")');
await page.click("#simNext");
assert.match(await page.textContent("#pin"), /43\/50HP/);
assert.match(await page.textContent("#pin"), /Aid \+5/);
await page.click("#reset");
assert.match(await page.textContent("#pin"), /45\/45HP/);
assert.doesNotMatch(await page.textContent("#pin"), /Aid/);

assert.ok(await page.isVisible("#printBtn"));
assert.deepEqual(errors, []);
await browser.close();
console.log("smoke v2: ok");
