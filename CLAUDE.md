# Sol Starglance cheatsheet

Single-page D&D 5e cheatsheet + turn simulator for **Solethis "Sol" Starglance**, Qualinesti high elf, Artificer 6 (Armorer), in a Dragonlance campaign.

## Files

- `src/cheatsheet.html` — the whole app (HTML + inline CSS + inline JS). It is an Artifact *body*: no `<!doctype>`, `<html>`, `<head>` or `<body>`; the host adds the skeleton at publish time. Keep it that way.
- `src/cheatsheet-v2.html` — UI preview (2026-12-19) built beside the live page for the user to compare; served at https://dorukdestan.com/DnD/v2/. Same logic as `cheatsheet.html` plus: pinned status bar (`pinUpdate()`: HP, AC, slot dots, concentration, Aid), combat-first order with Loadout folded into `<details id="rest">` (summary `#restSum`), item-slot board (`#slotBoard`), typed damage (`#hpType`, Resistant Armor halves, rounded down), Aid on yourself (`state.aid`, ended by long rest or ✕), Spell-Refueling Ring restores a 2nd- then 1st-level slot on end turn, slots left on spell tiles (`slotsLeft()`), one-page print CSS. Until the user picks one, apply rule and data changes to both files.
- `scripts/build.mjs` — wraps each body into `dist/index.html` and `dist/v2/index.html` for local preview/tests.
- `tests/smoke.mjs` — Playwright smoke test against `dist/index.html` (or `PAGE=../dist/v2/index.html`; `npm test` runs it on both). `tests/smoke-v2.mjs` covers the v2-only features.
- `character-sheet.md` — the current character sheet as Markdown (level 6). Keep it in step with the PDF and the app when Sol changes.
- `sheets/Solethis_6.pdf` — the current fillable PDF sheet (committed at the user's request). Infusions are listed in full under Additional Features & Traits on page 2 (8 pt). Keep it, the Markdown and the app in step.
- `reference/` — gitignored, local only, never commit: `Solethis_5.pdf` (level 5 sheet) and `dragonlance-journal.txt` (session journal by Malakai). Not present in a fresh clone; ask the user if you need it.

## Commands

```sh
npm install          # playwright, pinned to 1.56.1 (expects chromium_headless_shell-1194)
npm run build        # -> dist/index.html
npm test             # builds, then runs the smoke test
```

Cloud sessions may preinstall a different Chromium build in `/opt/pw-browsers`, and the network blocks `npx playwright install`. On 2026-10-24 the preinstalled build was 1243. If the test reports a missing executable, point Playwright at the preinstalled build through a scratch folder:

```sh
PW=<scratch>/pw; B=$(ls -d /opt/pw-browsers/chromium_headless_shell-* | tail -1)
mkdir -p $PW/chromium_headless_shell-1194/chrome-linux
ln -sfn $B/chrome-headless-shell-linux64/chrome-headless-shell $PW/chromium_headless_shell-1194/chrome-linux/headless_shell
touch $PW/chromium_headless_shell-1194/{INSTALLATION_COMPLETE,DEPENDENCIES_VALIDATED}
PLAYWRIGHT_BROWSERS_PATH=$PW npm test
```

## Publishing

GitHub Pages: https://dorukdestan.com/DnD/. `.github/workflows/pages.yml` runs the smoke test on every push/PR and deploys `dist/` on push to `main`. The build wrapper is the page skeleton, so keep `scripts/build.mjs` in sync with anything the page needs in `<head>`.

Artifact page: https://claude.ai/artifact/Grs1tdXE2i9FkjKQyay9dr (private, owned by destan@destan.dev).
Republish by passing that URL as `url` to the Artifact tool with `file_path: src/cheatsheet.html`. Read it first (`action: "read"`) in a new session; the tool refuses a publish to an artifact the session hasn't read. Omit `icon` on republish.

## Rules decisions

**Always verify a rule against its source text before you add or change it.** Never write a rule from memory. Sources:

- Class, subclass, infusions, spells, feats, lineages: dnd5e.wikidot.com (`artificer`, `artificer:armorer`, `artificer:infusions`, `spell:<name>`, `feat:<name>`, `lineage:elf`).
- Combat, actions, conditions, hiding, spellcasting, equipment (2014): D&D Beyond Basic Rules 2014, `https://www.dndbeyond.com/sources/dnd/basic-rules-2014/<chapter>` (`combat`, `spellcasting`, `equipment`, `using-ability-scores`, `appendix-a-conditions`).
- Fetch the page and read the rule's text. A summary from memory or a search snippet doesn't count. If the source is unreachable, mark the rule "not yet verified" here and tell the user.

On 2026-11-04 every rule in the app was checked against these sources.

- **Tasha's (TCE) Armorer**, not the 2025 Eberron: Forge of the Artificer version (5e.tools defaults to the newer one: Thunder Pulse, Dreadnaught). Guardian = Thunder Gauntlets 1d8 thunder; Infiltrator = Lightning Launcher 1d6 lightning + 1d6 once per turn, 90/300.
- **2014 PHB spells** (e.g. Mirror Image d20 6+/8+/11+). All spells in the app are verified on dnd5e.wikidot.com.
- Prepared artificer spells: 8 of 8 (Absorb Elements, Aid, Alarm, Faerie Fire, Feather Fall, Grease, Sanctuary, Tasha's Caustic Brew). Armorer and Fey Touched spells don't count toward the limit.
- Homunculus Servant (`artificer:infusions`): AC 13, HP 1+INT+level = 12, walk 20 / fly 30, DEX save +5, Stealth +5, Perception +6, Force Strike = ranged weapon attack with your spell attack (+8), 1d4+PB force, 30 ft.
- Enhanced Weapon on the armor's weapons is a DM call; the UI allows gauntlets, launcher or shortsword. The UI treats the armor's weapons as the armor itself: Armor Modifications (9th level) is the feature that makes the special weapon a separate item.
- One infusion per object (Infuse Item: "no object can bear more than one of your infusions at a time"). Resistant Armor and Mind Sharpener (Sol has no robes) both sit on the armor (`ARMOR_INF`), so they exclude each other, and either forces Enhanced Defense onto the shield (+1 AC only while the shield is carried). Otherwise the user picks armor or shield for Enhanced Defense. Enhanced Weapon logic (`ew`, `W()` plus, `ewOnArmor()`) is kept dormant for a future swap back; it does nothing while `ew` isn't in `INF`.
- Level 6 (2026-12-19, checked against `artificer` and `artificer:infusions`): PB still +3, slots still 4/2, infusions 6 known / 3 active, Tool Expertise (double PB on tool checks), prepared = INT 5 + 3 = 8. Armorer has no level 6 feature. HP max 45 (fixed 7: 5 + CON 2). The DM allowed a full infusion rebuild; the six known are Enhanced Defense, Homunculus Servant, Mind Sharpener, Resistant Armor, Repulsion Shield, Spell-Refueling Ring (Enhanced Weapon dropped). Saved states drop unknown infusion ids on load, and a save without `lvl` at 38 max HP gets +7 once.
- Repulsion Shield sits on the shield: +1 AC while wielded, 4 charges (reaction after a melee hit: push up to 15 ft), 1d4 at dawn. With it on, Enhanced Defense must go on the armor; if the armor also holds Resistant Armor or Mind Sharpener, Enhanced Defense has nowhere to go (`edStuck()`), and the toggles block that combination.
- Resistant Armor: resistance to one type (acid, cold, fire, force, lightning, necrotic, poison, psychic, radiant, thunder) chosen at infusion; `state.raType`, picked in Loadout, shown by HP and in the turn list.
- Spell-Refueling Ring: action, recover one expended slot of 3rd level or lower, once per dawn. Sol's sheet lists no ring: the infusion list says so.
- Aid (2nd, PHB): up to 3 creatures within 30 ft, +5 HP max and current for 8 hours, no concentration.
- Sheet numbers: spell DC 16, spell attack +8, PB +3, CON save +5, Stealth +5, Athletics −1, shortsword +5 1d6+2, base AC 18 (scale 14 + DEX 2 + shield 2).

## Design principles (from the user)

- **Nothing toggleable is hardcoded.** Model, active infusions (3 of 6), Enhanced Weapon target, Resistant Armor type, shield, HP: every dependent number/text derives from state (`AC()`, `W(k)`, `HS()`, `MSH()`, `RA()`, `refresh()`).
- Options that don't apply to the current loadout are **hidden**; options blocked by a rule are disabled with the reason **inside the option**.
- Spells vs cantrips are visually distinct (brass edge + level badge vs green edge + "Cantrip").
- User is a software engineer: concise, concrete.

## Code map (inside the `<script>`)

- `state` persisted in `localStorage["sol-sheet-v1"]` (per device): `model`, `inf[]`, `ew`, `edOn` (Enhanced Defense target `a`|`s`, user choice), `shield`, `used{}` (resource pips), `round`, `conc`, `fx[]` (ongoing effects), `hp{cur,max,temp}`, `hhp`, `eq[]` (equipment `{id,name,qty,kind:gear|heal|use,detail}`), `eqSeeded` (sheet items merged in once, by name), `eqLater` (names from `EQ_LATER`, items gained in play, added once to existing saves: add new loot there), `raType`, `lvl`.
- Loadout: `INF`, `W()`, `armorHolder()`/`edOn()`/`edAC()`/`infConflict()` (one infusion per object), `blockBtn()` (reason inside a disabled button), `renderLoadout()`; tracker: `refreshRes()`, `renderTrack()`; HP: `renderHP()`, `damage()`.
- Simulator: `OPTS[slot]()` option factories, `SLOTS` (with `when`), `whyDisabled()`, `sim()`, `renderSummary()`, `endTurn()`.
- Equipment: `renderEq()`, `eqEdit()`/`eqDone()` (editing reuses the add form), `hasItem(re)` (smith's tools warning in the model note; `hasSword()` gates the Shortsword attack and Enhanced Weapon choice); `itemOpts()` adds one action option per heal/use item with qty > 0; `endTurn()` decrements it and applies a self-heal roll (`turn.action.who/amt`). Seed inventory = the sheet's "Equipment" form field. The PDF is a fillable form: read its filled fields with pypdf (`PdfReader(path).get_fields()`), not as page text. `eqSeeded` blocks re-seeding, so items added to `EQ_SEED` later reach only devices with no saved state.
- Ongoing effects: `LAST[optionId](lv)` → `{len, text, acid, dice}`; created in `endTurn()`, pruned when `state.round > until`; `dropConc()` clears concentration effects.
