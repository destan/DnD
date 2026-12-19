// Smoke test: loads dist/index.html in Chromium and exercises loadout, HP, simulator and ongoing effects.
// Run: npm run build && npm test
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const url = "file://" + fileURLToPath(new URL("../dist/index.html", import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(url);

// Loadout: Enhanced Defense raises AC; Homunculus toggle removes its sim step
assert.equal(await page.textContent("#ac"), "18");
await page.click("#infToggles button:nth-child(1)"); // Enhanced Defense on (HS already on => 2/2)
assert.equal(await page.textContent("#ac"), "19");
// With the homunculus, Enhanced Defense can go on the armor or the shield; on the shield it needs the shield carried
await page.click('#edSeg button:has-text("Shield")');
await page.click('#shSeg button:has-text("None")');
assert.equal(await page.textContent("#ac"), "16");
assert.match(await page.textContent("#edMsg"), /adds nothing to AC/);
await page.click('#edSeg button:has-text("Armor")');
assert.equal(await page.textContent("#ac"), "17");
await page.click("#shSeg button:nth-child(1)");
assert.equal(await page.textContent("#ac"), "19");
await page.click("#infToggles button:nth-child(3)"); // Homunculus off
const steps = await page.$$eval("#simSteps button", (b) => b.map((x) => x.firstChild.textContent));
assert.ok(!steps.includes("Homunculus"));

// Enhanced Weapon on gauntlets => +9 / 1d8 + 6
await page.click("#infToggles button:nth-child(2)");
await page.click("#ewSeg button:nth-child(1)");
// Enhanced Weapon on the gauntlets occupies the armor, so Enhanced Defense is forced onto the shield
assert.match(await page.textContent("#edMsg"), /armor holds Enhanced Weapon \(Thunder Gauntlets\)/);
assert.equal(await page.isDisabled('#edSeg button:has-text("Armor")'), true);
await page.click('#shSeg button:has-text("None")');
assert.equal(await page.textContent("#ac"), "16");
await page.click("#shSeg button:nth-child(1)");
assert.equal(await page.textContent("#ac"), "19");
await page.click("#simNext");
await page.click('.opt[data-o="attack"]');
await page.click("#simNext");
await page.click('.opt[data-o="strike"]');
const card = await page.textContent("#simPanel");
assert.match(card, /d20 \+ 9/);
assert.match(card, /1d8 \+ 6/);

// HP: temp absorbs first
await page.click("#simNew");
await page.fill("#hpTemp", "5"); await page.dispatchEvent("#hpTemp", "change");
await page.fill("#hpAmt", "12"); await page.click("#hpDmg");
assert.equal(await page.textContent("#hpStat"), "38/45");

// Caustic Brew at 2nd level => ongoing 4d4 reminder + concentration
await page.click("#simNext");
await page.click('.opt[data-o="brew"]');
await page.click('[data-lv="2"]');
for (let i = 0; i < 8; i++) { const t = await page.textContent("#simNext"); await page.click("#simNext"); if (t === "End turn") break; }
assert.match(await page.textContent("#simFx"), /roll 4d4 acid/);
assert.match(await page.textContent("#simConc"), /Caustic Brew/);

// Equipment: sheet has no consumables, so no item options until one is added
await page.click("#simNew");
await page.click("#simNext");
assert.equal(await page.$('.opt[data-o^="item-"]'), null);
await page.fill("#eqName", "Potion of <healing>"); await page.fill("#eqQty", "1");
await page.selectOption("#eqKind", "heal");
await page.click("#eqAdd button[type=submit]");
// drinking it heals on end turn and uses it up; the option then disappears.
// Typing alone records the roll; the name is escaped; Defensive Field's message doesn't overwrite the potion's.
await page.click("#simNew");
await page.click("#simNext");
await page.click('.opt[data-o^="item-"]');
await page.fill("#itemAmt", "6");
await page.click("#simSteps li:nth-child(3) button"); // Bonus action
await page.click('.opt[data-o="df"]');
for (let i = 0; i < 8; i++) { const t = await page.textContent("#simNext"); await page.click("#simNext"); if (t === "End turn") break; }
assert.equal(await page.textContent("#hpStat"), "44+5/45");
assert.equal(await page.textContent("#hpMsg"), "Potion of <healing>: healed 6. Defensive Field: temp HP set to 5.");
assert.match(await page.textContent("#eqList"), /Potion of <healing>−0\+/);
await page.click("#simNext");
assert.equal(await page.$('.opt[data-o^="item-"]'), null);
// Adding a consumable makes it usable
await page.fill("#eqName", "Alchemist's fire"); await page.fill("#eqQty", "2");
await page.selectOption("#eqKind", "use"); await page.fill("#eqDetail", "1d4 fire per turn");
await page.click("#eqAdd button[type=submit]");
assert.ok(await page.$('.opt[data-o^="item-"]'));
// Editing an item reuses the add form and updates in place
await page.click('.eqn:has-text("Alchemist\'s fire")');
assert.equal(await page.inputValue("#eqDetail"), "1d4 fire per turn");
await page.fill("#eqQty", "5"); await page.click("#eqSubmit");
assert.equal((await page.textContent("#eqList")).match(/Alchemist's fire/g).length, 1);
assert.match(await page.textContent("#eqList"), /Alchemist's fire−5\+/);
assert.equal(await page.textContent("#eqSubmit"), "Add item");

// Shortsword follows equipment: removing it hides the sim option and the Enhanced Weapon choice
await page.click('[data-m="i"]');
// A shortsword hit on Attack 1 leaves the launcher's extra 1d6 for the Extra Attack
await page.click("#simNew"); await page.click("#simNext");
await page.click('.opt[data-o="attack"]'); await page.click("#simNext");
await page.click('.opt[data-o="sword"]'); await page.click('[data-out="hit"]'); await page.click("#simNext");
await page.click('.opt[data-o="strike"]');
assert.match(await page.textContent("#simPanel"), /1d6 \+ 1d6 \+ 5/);
await page.click("#ewSeg button:nth-child(3)"); // Enhanced Weapon on the shortsword
await page.click('[aria-label="Remove Shortsword"]');
assert.equal(await page.$$eval("#ewSeg button", (b) => b.length), 3); // still the target: kept, with a warning
assert.match(await page.textContent("#infList"), /shortsword isn't in your equipment/);
await page.click("#ewSeg button:nth-child(1)");
assert.equal(await page.$$eval("#ewSeg button", (b) => b.length), 2);
await page.click("#simNew"); await page.click("#simNext");
await page.click('.opt[data-o="attack"]'); await page.click("#simNext");
assert.equal(await page.$('.opt[data-o="sword"]'), null);
// Infiltrator without a shortsword has no opportunity attack
await page.click('#simSteps button:has-text("Reaction")');
assert.equal(await page.$('.opt[data-o="oa"]'), null);
assert.doesNotMatch(await page.textContent("#turnList"), /opportunity/);

// Long rest ends ongoing effects and concentration, and resets the round
assert.match(await page.textContent("#simFx"), /Caustic Brew/);
await page.click("#reset");
assert.equal(await page.isHidden("#simFx"), true);
assert.equal(await page.textContent("#simConc"), "");
assert.equal(await page.textContent("#simRound"), "Round 1");

// Damage at 0 HP: a death save failure, or instant death when it reaches the HP max
await page.fill("#hpCur", "0"); await page.dispatchEvent("#hpCur", "change");
await page.fill("#hpAmt", "5"); await page.click("#hpDmg");
assert.match(await page.textContent("#hpMsg"), /one death save failure/);
await page.fill("#hpCur", "10"); await page.dispatchEvent("#hpCur", "change");
await page.fill("#hpAmt", "55"); await page.click("#hpDmg");
assert.match(await page.textContent("#hpMsg"), /Instant death: 45 damage left after 0 HP/);
await page.click("#reset");

// Resistant Armor and Enhanced Weapon on the gauntlets can't share the armor
await page.click("#infToggles button:nth-child(1)"); // Enhanced Defense off (Enhanced Weapon on gauntlets stays)
assert.equal(await page.isDisabled("#infToggles button:nth-child(4)"), true);
assert.match(await page.textContent("#infToggles button:nth-child(4)"), /Armor holds Enhanced Weapon/);
await page.click("#infToggles button:nth-child(2)"); // Enhanced Weapon off
await page.click("#infToggles button:nth-child(4)"); // Resistant Armor on
assert.match(await page.textContent("#infToggles button:nth-child(2)"), /no shortsword/);
await page.fill("#eqName", "Shortsword"); await page.fill("#eqQty", "1");
await page.selectOption("#eqKind", "gear"); await page.click("#eqAdd button[type=submit]");
await page.click("#infToggles button:nth-child(2)"); // Enhanced Weapon on: lands on the shortsword
assert.equal(await page.getAttribute('#ewSeg button:has-text("Shortsword")', "aria-pressed"), "true");
assert.equal(await page.isDisabled('#ewSeg button:has-text("Gauntlets")'), true);
assert.match(await page.textContent("#ewSeg"), /Armor holds Resistant Armor/);

// Migration from the first equipment build: untouched guessed potion dropped, edits kept, sheet items merged in
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ eq: [
  { id: "e1", name: "Potion of healing", qty: 1, kind: "heal", detail: "2d4 + 2" },
  { id: "e2", name: "Smith's tools", qty: 1, kind: "gear" },
  { id: "e6", name: "Crossbow bolts", qty: 7, kind: "gear" },
  { id: "x1", name: "Rope", qty: 1, kind: "gear" }] })));
await page.reload();
const inv = await page.textContent("#eqList");
assert.doesNotMatch(inv, /Potion of healing/);
assert.match(inv, /Crossbow bolts−7\+/);
assert.match(inv, /Rope/);
assert.match(inv, /Bedroll/);
assert.equal(inv.match(/Smith's tools/g).length, 1);

// A saved state from before the one-infusion-per-object rule shows the conflict
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ inf: ["ra", "ew"], ew: "g" })));
await page.reload();
assert.match(await page.textContent("#ewMsg"), /both on the armor/);

// Level 6: 3 active infusions. Repulsion Shield takes the shield (+1 AC), pushing Enhanced Defense onto the armor.
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ inf: ["ed", "rs"], edOn: "s" })));
await page.reload();
assert.equal(await page.textContent("#ac"), "20");
assert.equal(await page.isDisabled('#edSeg button:has-text("Shield")'), true);
assert.match(await page.textContent("#infCount"), /2 of 3 active/);
// Resistant Armor would need the armor, which Enhanced Defense now holds
assert.match(await page.textContent('#infToggles button:has-text("Resistant Armor")'), /Armor holds Enhanced Defense/);
assert.match(await page.textContent("#track"), /Repulsion Shield charges/);
await page.click('#simSteps button:has-text("Reaction")');
assert.match(await page.textContent("#simPanel"), /Repulsion Shield/);
// Spell-Refueling Ring adds an action and a tracker pip; third infusion fills the slots
await page.click('#infToggles button:has-text("Spell-Refueling Ring")');
assert.match(await page.textContent("#infCount"), /3 of 3 active/);
assert.equal(await page.isDisabled('#infToggles button:has-text("Homunculus")'), true);
assert.match(await page.textContent("#track"), /Spell-Refueling Ring/);
await page.click('#simSteps button:has-text("Action")');
assert.match(await page.textContent("#simPanel"), /Spell-Refueling Ring/);
// Forest trout reaches saved inventories once
assert.match(await page.textContent("#eqList"), /Forest trout/);
// Resistant Armor + Enhanced Defense + Repulsion Shield: no room for Enhanced Defense; resistance shows by HP
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ inf: ["ra", "ed", "rs"], raType: "cold" })));
await page.reload();
assert.match(await page.textContent("#edMsg"), /No room for Enhanced Defense/);
assert.equal(await page.textContent("#ac"), "19");
assert.match(await page.textContent("#hpRes"), /halve cold damage/);
assert.match(await page.textContent("#turnList"), /Cold damage \(Resistant Armor\)/);
await page.selectOption("#raSel", "fire");
assert.match(await page.textContent("#hpRes"), /halve fire damage/);
// An old save with Mind Sharpener drops it (no longer known)
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ inf: ["ms", "hs"] })));
await page.reload();
assert.match(await page.textContent("#infCount"), /1 of 3 active/);
// A level 5 save at 38 max HP gets the level 6 bump once
await page.evaluate(() => localStorage.setItem("sol-sheet-v1", JSON.stringify({ hp: { cur: 30, max: 38, temp: 0 } })));
await page.reload();
assert.equal(await page.textContent("#hpStat"), "37/45");
await page.reload();
assert.equal(await page.textContent("#hpStat"), "37/45");

assert.deepEqual(errors, []);
await browser.close();
console.log("smoke: ok");
