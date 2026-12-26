// Serve both builds on one HTTPS origin without contacting the live site.
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { PDFDocument } from "pdf-lib";

const root = "https://sol.test/DnD/";
const preview = root + "v2/";
const files = new Map([[root, "dist/index.html"], [preview, "dist/v2/index.html"]]);
const browser = await chromium.launch();
after(() => browser.close());

function check(url, label, scenario) {
  test((url === root ? "original" : "v2") + " | " + label, async t => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce"
    });
    t.after(() => context.close());
    const errors = [];
    context.setDefaultTimeout(8000);
    context.on("page", tab => tab.on("pageerror", e => errors.push(e.message)));
    await context.route("**/*", route => {
      const path = files.get(route.request().url());
      return path ? route.fulfill({ path }) : route.abort();
    });
    const p = await context.newPage();
    const click = selector => p.locator(selector).click();
    const step = name => p.locator('#simSteps button:has-text("' + name + '")').first().click();
    const pick = id => click('.opt[data-o="' + id + '"]');
    const end = async () => { await step("Summary"); await click("#simNext"); };
    const cast = async id => { await step("Action"); await pick(id); await end(); };
    const damage = async (n, type) => {
      await p.fill("#hpAmt", String(n));
      if (type) await p.selectOption("#hpType", type);
      await click("#hpDmg");
    };
    const activate = async name => {
      if (url === preview && !(await p.locator("#rest").evaluate(el => el.open))) await click("#rest summary");
      await click('#infToggles button:has-text("' + name + '")');
    };
    const ring = async () => {
      await p.fill("#eqName", "Plain ring");
      await click("#eqSubmit");
      await activate("Spell-Refueling Ring");
    };
    const text = selector => p.textContent(selector);
    await p.goto(url);
    await scenario({ p, click, step, pick, end, cast, damage, activate, ring, text, context });
    assert.deepEqual(errors, []);
  });
}

for (const url of [root, preview]) {
  check(url, "Phone screens start with stats and fit both sets of HP controls", async ({ p, click }) => {
    assert.equal(await p.locator("header").count(), 0);
    for (const [width, height] of [[320, 568], [375, 667], [390, 844]]) {
      await p.setViewportSize({ width, height });
      const stats = await p.locator(".stats").boundingBox();
      assert.equal(stats.y, 0);
      assert.equal(await p.locator(".stats .stat:visible").count(), 6);
      const controls = await p.locator(".hpbox input, .hpbox select, .hpbox button").evaluateAll(els =>
        els.map(el => ({ id: el.id, rect: el.getBoundingClientRect().toJSON() }))
      );
      for (const { id, rect } of controls) {
        assert.ok(rect.height >= 44 && rect.width >= 44, id + " has a small touch target at " + width);
        assert.ok(rect.bottom <= height && rect.left >= 0 && rect.right <= width, id + " is offscreen at " + width);
      }
    }
    const position = () => p.locator(".sim .nav").evaluate(el => getComputedStyle(el).position);
    assert.equal(await position(), "static");
    await click('.jump a[href="#sim"]');
    await p.waitForSelector('.jump a[href="#sim"][aria-current="location"]');
    assert.equal(await position(), "sticky");
  });

  check(url, "Phone navigation and turn choices fit without sideways scrolling", async ({ p, click, step, pick, cast }) => {
    await p.setViewportSize({ width: 320, height: 740 });
    await p.emulateMedia({ colorScheme: "dark" });
    await cast("ff");
    if (url === preview) await cast("aid");
    await p.fill("#hpAmt", "16");
    await click("#hpTmpSet");
    await click('.jump a[href="#sim"]');
    await step("Action");
    await pick("attack");
    for (const width of [320, 390, 768, 1180]) {
      await p.setViewportSize({ width, height: 740 });
      const overflow = await p.evaluate(() => {
        const controls = document.querySelectorAll("body, .jump, .jump a, #pin, #pin a, .hpbox, .steps, .opts, .slotb");
        return Array.from(controls).filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.className || el.tagName);
      });
      assert.deepEqual(overflow, [], "Overflow at " + width + " px in " + overflow.join(", "));
    }
    await p.setViewportSize({ width: 320, height: 740 });
    if (url === preview) {
      for (const id of ["pinAid", "pinConc"]) {
        const box = await p.locator("#" + id).boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= 320 && box.width >= 32 && box.height >= 32);
      }
    }
    await click('.jump a[href="#tracker"]');
    await p.waitForSelector('.jump a[href="#tracker"][aria-current="location"]');
    assert.match(await p.textContent("#track .trow"), /3 of 4 left/);
    await click('[aria-label="1st-level slots 2 available"]');
    assert.match(await p.textContent("#track .trow"), /2 of 4 left/);
    assert.equal(await p.getAttribute(":focus", "aria-label"), "1st-level slots 2 used");
  });

  check(url, "HP actions reject missing and fractional amounts but accept zero temp HP", async ({ p, click, text }) => {
    await click("#hpDmg");
    assert.ok(await p.locator("#hpAmt:invalid").count());
    assert.equal(await p.getAttribute(":focus", "id"), "hpAmt");
    await p.fill("#hpAmt", "1.5");
    await click("#hpDmg");
    assert.equal(await text("#hpStat"), "45/45");
    await p.fill("#hpAmt", "4");
    await click("#hpTmpSet");
    assert.equal(await text("#hpStat"), "45+4/45");
    await p.fill("#hpAmt", "0");
    await click("#hpTmpSet");
    assert.equal(await text("#hpStat"), "45/45");
  });

  check(url, "Undo restores HP and concentration once and persists the correction", async ({ cast, damage, click, text, p }) => {
    await cast("ff");
    await damage(45);
    assert.equal(await text("#simConc"), "");
    await click("#undo");
    assert.equal(await p.locator("#undo").count(), 0);
    await p.reload();
    assert.equal(await text("#hpStat"), "45/45");
    assert.match(await text("#simConc"), /Faerie Fire/);
    await damage(4);
    await damage(7);
    await click("#undo");
    assert.equal(await text("#hpStat"), "41/45");
  });

  check(url, "Undoing a long rest restores the round, slots and companion HP", async ({ p, click, cast, text }) => {
    await cast("ff");
    await p.fill("#hhAmt", "3");
    await click("#hhDmg");
    await click("#reset");
    assert.equal(await text("#simRound"), "Round 1");
    await click("#undo");
    assert.equal(await text("#simRound"), "Round 2");
    assert.match(await text("#hhRead"), /^9 /);
    assert.match(await text("#simConc"), /Faerie Fire/);
    assert.match(await text("#track .trow"), /3 of 4 left/);
  });

  check(url, "Search narrows the equipment list without changing the loadout", async ({ p, click, text, pick, step }) => {
    await p.setViewportSize({ width: 390, height: 844 });
    if (url === preview) await click("#rest summary");
    await click('[data-m="i"]');
    await p.fill("#eqSearch", "bOLTs");
    assert.equal(await p.locator(".eqrow:visible").count(), 1);
    assert.match(await text("#eqCount"), /^1 of /);
    await step("Action");
    await pick("attack");
    await step("Attack 1");
    assert.ok(await p.isVisible('.opt[data-o="sword"]'));
    await p.fill("#eqSearch", "shortsword");
    await click('[aria-label="Remove Shortsword"]');
    assert.ok(await p.isVisible("#eqEmpty"));
    assert.equal(await p.locator('.opt[data-o="sword"]').count(), 0);
    await click("#undo");
    assert.ok(await p.isVisible('[aria-label="Edit Shortsword"]'));
    assert.ok(await p.isVisible('.opt[data-o="sword"]'));
    await p.reload();
    assert.ok(await p.isVisible('[aria-label="Edit Shortsword"]'));
  });

  check(url, "Defensive Field grants 6 temporary HP at level 6", async ({ step, pick, end, text }) => {
    await step("Bonus action");
    await pick("df");
    await end();
    assert.equal(await text("#hpStat"), "45+6/45");
  });

  check(url, "Spending the last slot blocks End turn until the player restores it", async ({ step, pick, click, p, text }) => {
    await step("Action");
    await pick("mirror");
    await click('[aria-label="2nd-level slots 2 available"]');
    await step("Summary");
    assert.ok(await p.isDisabled("#simNext"));
    assert.match(await text("#simPanel"), /no .*slot/i);
    assert.doesNotMatch(await text("#simFx"), /Mirror Image/);
    await click('[aria-label="2nd-level slots 2 used"]');
    await click("#simNext");
    assert.match(await text("#simFx"), /Mirror Image/);
  });

  check(url, "A different available slot cannot pay for the selected level", async ({ step, pick, click, p, text }) => {
    await step("Action");
    await pick("brew");
    await click('[data-lv="2"]');
    await click('[aria-label="2nd-level slots 2 available"]');
    await step("Summary");
    assert.ok(await p.isDisabled("#simNext"));
    assert.match(await text("#simPanel"), /No 2nd-level slot/);
    await step("Action");
    await click('[data-lv="1"]');
    await step("Summary");
    await click("#simNext");
    assert.match(await text("#simFx"), /2d4 acid/);
  });

  check(url, "A tracker change cannot leave two spells sharing one slot", async ({ step, pick, click, p, text }) => {
    await step("Action");
    await pick("ff");
    await step("Reaction");
    await pick("absorb");
    await click('[aria-label="1st-level slots 3 available"]');
    await step("Summary");
    assert.ok(await p.isDisabled("#simNext"));
    assert.equal(await text("#simConc"), "");
    await step("Reaction");
    await click('[data-lv="2"]');
    await step("Summary");
    await click("#simNext");
    assert.match(await text("#simConc"), /Faerie Fire/);
    assert.ok(await p.isVisible('[aria-label="1st-level slots 4 used"]'));
    assert.ok(await p.isVisible('[aria-label="2nd-level slots 1 used"]'));
  });

  check(url, "Long rest discards a pending Faerie Fire", async ({ step, pick, click, text }) => {
    await step("Action");
    await pick("ff");
    await step("Summary");
    await click("#reset");
    assert.doesNotMatch(await text("#simSteps"), /Faerie Fire/);
  });

  check(url, "Setting current HP to zero ends concentration and its effect", async ({ cast, p, text }) => {
    await cast("ff");
    assert.match(await text("#simConc"), /Faerie Fire/);
    await p.fill("#hpCur", "0");
    await p.locator("#hpCur").blur();
    await p.reload();
    assert.equal(await text("#hpStat"), "0/45");
    assert.doesNotMatch((await text("#simConc")) + (await text("#simFx")), /Faerie Fire/);
  });

  check(url, "A vanished homunculus cannot receive commands", async ({ p, click, step, text }) => {
    await step("Bonus action");
    await click('.opt[data-o="homu"]');
    await p.fill("#hhAmt", "12");
    await click("#hhDmg");
    assert.match(await text("#hhRead"), /^0\s*\//);
    assert.doesNotMatch(await text("#simSteps"), /homunculus/i);
    assert.ok(await p.isDisabled("#hhHeal"));
    await step("Bonus action");
    assert.equal(await p.locator('.opt[data-o="homu"]:enabled').count(), 0);
    await click("#reset");
    await step("Bonus action");
    assert.ok(await p.isEnabled('.opt[data-o="homu"]'));
  });

  check(url, "The ring cannot spend a charge with full slots", async ({ ring, step, p }) => {
    await ring();
    await step("Action");
    assert.ok(await p.isDisabled('.opt[data-o="refuel"]'));
    assert.match(await p.textContent('.opt[data-o="refuel"]'), /expended/i);
    assert.equal(await p.locator('[aria-label="Spell-Refueling Ring 1 used"]').count(), 0);
  });

  check(url, "A later reaction can spend the slot recovered by the ring", async ({ ring, step, p, click, pick, end }) => {
    await ring();
    await click('[aria-label="2nd-level slots 2 available"]');
    await step("Action");
    await pick("refuel");
    await step("Reaction");
    await pick("absorb");
    await click('[data-lv="2"]');
    await end();
    assert.ok(await p.isVisible('[aria-label="2nd-level slots 2 used"]'));
    assert.ok(await p.isVisible('[aria-label="Spell-Refueling Ring 1 used"]'));
  });

  check(url, "The ring recovers the slot spent before the off-turn reaction", async ({ ring, step, p, click, pick, end }) => {
    await ring();
    await click('[aria-label="1st-level slots 1 available"]');
    await step("Action");
    await pick("refuel");
    await step("Reaction");
    await pick("absorb");
    await click('[data-lv="2"]');
    await end();
    const counts = await p.locator("#track .trow .pips").evaluateAll(rows =>
      rows.slice(0, 2).map(row => row.querySelectorAll('[aria-pressed="true"]').length)
    );
    assert.deepEqual(counts, [0, 1]);
  });
}

check(preview, "A tracker change in a second tab preserves HP", async ({ context, damage, p, text }) => {
  const second = await context.newPage();
  await second.goto(root);
  await damage(12);
  assert.equal(await text("#hpStat"), "33/45");
  const pip = second.locator('[aria-label="1st-level slots 1 available"]');
  await second.locator("#hpStat").filter({ hasText: "33/45" }).waitFor();
  await pip.click();
  await p.waitForSelector('[aria-label="1st-level slots 1 used"]');
  assert.equal(await p.locator("#undo").count(), 0, "A remote save retires the previous undo");
  await p.reload();
  assert.equal(await text("#hpStat"), "33/45");
});

check(preview, "A stale write cannot replace another tab's inventory", async ({ context, damage, p, text }) => {
  const other = await context.newPage();
  await other.goto(root);
  // Delay the save until another writer has committed. The storage event cannot win this race.
  await other.evaluate(() => new Promise(resolve => {
    navigator.locks.request("sol-sheet-v1", () => new Promise(release => {
      window.releaseLock = release;
      resolve();
    }));
  }));
  await damage(12);
  await other.evaluate(() => {
    localStorage.setItem("sol-sheet-v1", JSON.stringify({ eq: [{ id: "x", name: "Rope", qty: 1, kind: "gear" }] }));
    window.releaseLock();
  });
  await p.waitForSelector("#saveNotice");
  assert.match(await text("#saveNotice"), /retry/i);
  assert.match(await text("#eqList"), /Rope/);
  await damage(12);
  await p.reload();
  assert.equal(await text("#hpStat"), "33/45");
  assert.match(await text("#eqList"), /Rope/);
});

check(preview, "Remote tracker edits revalidate the draft and a remote rest clears it", async ({ context, step, pick, p, text }) => {
  const other = await context.newPage();
  await other.goto(root);
  await step("Action");
  await pick("mirror");
  await step("Summary");
  await other.click('[aria-label="2nd-level slots 2 available"]');
  await p.waitForSelector("#simNext:disabled");
  assert.match(await text("#simSteps"), /Mirror Image/);
  await other.click("#reset");
  await p.waitForSelector('#simSteps li:first-child [aria-current="step"]');
  assert.doesNotMatch(await text("#simSteps"), /Mirror Image/);
});

check(preview, "Long rest on the live layout ends Aid on the shared sheet", async ({ cast, p, click, text }) => {
  await cast("aid");
  assert.equal(await text("#hpStat"), "50/50");
  await p.goto(root);
  await click("#reset");
  await p.goto(preview);
  assert.equal(await text("#hpStat"), "45/45");
  assert.doesNotMatch(await text("#pin"), /Aid/);
});

check(preview, "Ending Aid removes both bonuses after damage", async ({ cast, damage, text, click }) => {
  await cast("aid");
  await damage(10);
  assert.equal(await text("#hpStat"), "40/50");
  await click("#pinAid");
  assert.equal(await text("#hpStat"), "35/45");
});

check(preview, "Ending Aid at low HP drops concentration and clamps HP to zero", async ({ cast, damage, text, click }) => {
  await cast("ff");
  await cast("aid");
  await damage(47);
  await click("#pinAid");
  assert.equal(await text("#hpStat"), "0/45");
  assert.equal(await text("#simConc"), "");
  assert.equal(await text("#simFx"), "");
});

check(preview, "Resistance asks for raw typed damage and halves it once", async ({ activate, damage, text }) => {
  await activate("Resistant Armor");
  await damage(20, "fire");
  assert.equal(await text("#hpStat"), "35/45");
  assert.match(await text("#hpRes"), /full damage/i);
  assert.match(await text("#hpRes"), /Any type/);
});

check(preview, "Zero damage does not prompt a concentration save", async ({ activate, cast, damage, text }) => {
  await activate("Resistant Armor");
  await cast("ff");
  await damage(1, "fire");
  assert.equal(await text("#hpStat"), "45/45");
  assert.doesNotMatch(await text("#hpMsg"), /DC 10/);
});

check(preview, "Section links clear the pinned bar as it grows", async ({ click, p, cast }) => {
  async function checkHeading(id) {
    await click('.jump a[href="#' + id + '"]');
    await p.waitForFunction(id => {
      const gap = document.getElementById(id).getBoundingClientRect().top -
        document.querySelector(".topbar").getBoundingClientRect().bottom;
      return gap >= 0 && gap < 12;
    }, id);
  }
  await checkHeading("sim");
  await cast("ff");
  await cast("aid");
  await checkHeading("hp");
});

check(preview, "The print sheet fits on one page without web fonts", async ({ p }) => {
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.getByRole("heading", { name: "Sol Starglance" }).isVisible());
  assert.ok(await p.getByText("Prepared:", { exact: true }).isVisible());
  for (const format of ["Letter", "A4"]) {
    const pdf = await PDFDocument.load(await p.pdf({ format }));
    assert.equal(pdf.getPageCount(), 1, format);
  }
});

test("Sol's sheet records the Loading limit and the level 6 field bonus", async () => {
  const pdf = await PDFDocument.load(await readFile("sheets/Solethis_6.pdf"));
  const field = pdf.getForm().getTextField("AttacksSpellcasting");
  // Page 1 and the form must reference the same editable attack notes.
  assert.ok(pdf.getPages()[0].node.Annots().asArray().includes(field.ref));
  const attacks = field.getText();
  assert.match(attacks.replace(/\s+/g, " "), /Loading.*one shot per action, bonus action or reaction/i);
  const sheet = await readFile("character-sheet.md", "utf8");
  assert.match(sheet, /Defensive Field .*6 temp HP/);
  assert.match(sheet, /Loading.*one shot per action, bonus action or reaction/i);
});
