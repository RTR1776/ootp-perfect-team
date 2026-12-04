import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRestrictions, tierWindowFromName } from "./restrictions";
import { parseCardTypeRule } from "../roster-rules";

test("tier words in a name give the databotai-style window", () => {
  assert.deepEqual(tierWindowFromName("Daily Bronze OOTP Era"), { min: null, max: 69, basis: "Bronze" });
  assert.deepEqual(tierWindowFromName("Daily Low Gold Retrospectus"), { min: null, max: 84, basis: "Low Gold" });
  assert.deepEqual(tierWindowFromName("Daily Low Bronze Only"), { min: 60, max: 64, basis: "Low Bronze Only" });
  assert.equal(tierWindowFromName("Monday Gold Floor Cap")?.min, 80);
  assert.equal(tierWindowFromName("Sunday High Iron Floor and Gold Ceiling")?.min, 50);
  assert.equal(tierWindowFromName("Sunday High Iron Floor and Gold Ceiling")?.max, 89);
});

test("two tiers joined by a dash are a range: floor at the first, ceiling at the second", () => {
  // Gold refresh 2026-09-07: Sporer's Golden Childhood became this.
  assert.deepEqual(tierWindowFromName("Daily High Silver-Low Gold Cap"), { min: 75, max: 84, basis: "High Silver-Low Gold" });
  assert.deepEqual(tierWindowFromName("Daily Silver to Gold Slots"), { min: 70, max: 89, basis: "Silver to Gold" });
  // a range written backwards is contradictory - fall through to the word loop
  assert.notEqual(tierWindowFromName("Gold-Silver")?.min, 80);
});

test("names without a tier word, Open events and & Friends events say nothing", () => {
  assert.equal(tierWindowFromName("Daily Golden Age"), null);
  assert.equal(tierWindowFromName("Daily Goldfather II"), null);
  assert.equal(tierWindowFromName("Sunday Open Main Event"), null);
  assert.equal(tierWindowFromName("Daily Silver & Friends Slots"), null);
  assert.equal(tierWindowFromName("Daily All-Gold", { isDraft: true }), null, "a Perfect Draft is a round sequence, not a window");
});

test("Gold refresh blurbs parse", () => {
  const lowGold = parseRestrictions("64 teams, Best of 5-Bo7F, Default RE, DH on, Variant Cap 8, 2026 Fenway Park");
  assert.equal(lowGold.teams, 64);
  assert.equal(lowGold.bestOf, 5);
  assert.equal(lowGold.reYear, null);
  assert.ok(lowGold.notes.includes("default RE"));
  assert.equal(lowGold.dh, true);
  assert.equal(lowGold.variantCap, 8);
  assert.equal(lowGold.park, "2026 Fenway Park");

  const goldCap = parseRestrictions("now open to Live cards, 64 teams, 1780 cap, 1999 RE, Variants on, 1999 Jacobs Field");
  assert.equal(goldCap.teamCap, 1780);
  assert.equal(goldCap.reYear, 1999);
  assert.equal(goldCap.variantsAllowed, true);
  assert.equal(goldCap.cardTypes, null, "'open to Live cards' is not a cards-only clause");

  const slots = parseRestrictions("SLOTS: 12 Gold, 8 Silver, 6 Bronze, 0 Iron; 1968 RE, DH on, Variant Cap 13, 1968 Connie Mack Stadium");
  assert.deepEqual(slots.slots, { G: 12, S: 8, B: 6, I: 0 });
  assert.equal(slots.reYear, 1968);
  assert.equal(slots.variantCap, 13);
  assert.equal(slots.park, "1968 Connie Mack Stadium");

  const goldenAge = parseRestrictions("Cards up to 1929, 1925 RE, DH off, 1930 Hamtramck Stadium");
  assert.equal(goldenAge.yearMax, 1929);
  assert.equal(goldenAge.reYear, 1925);
  assert.equal(goldenAge.dh, false);

  const hsLg = parseRestrictions("Best of 7, 2068 cap, 2007 RE, DH on, Variants on, 2008 Shea Stadium, moved to 2pm ET");
  assert.equal(hsLg.bestOf, 7);
  assert.equal(hsLg.teamCap, 2068);
  assert.equal(hsLg.reYear, 2007);

  const standard = parseRestrictions("64 teams, Best of 7, Default RE, Variants off, Heinsohn Park");
  assert.equal(standard.variantsAllowed, false);
  assert.equal(standard.park, "Heinsohn Park");
  assert.equal(standard.teams, 64);

  const moved = parseRestrictions("moved to 128 teams, 1974 RE, DH off, Variants on, 1971 Yankee Stadium");
  assert.equal(moved.teams, 128);
  assert.equal(moved.reYear, 1974);
});

test("Diamond refresh 2026-09-09: every blurb parses", () => {
  const daily = parseRestrictions("1985 RE, Variants on, 1982 Kingdome");
  assert.equal(daily.reYear, 1985);
  assert.equal(daily.park, "1982 Kingdome", "Kingdome has no Park/Stadium suffix");

  const forever = parseRestrictions("2019 RE, 2026 Dell Diamond");
  assert.equal(forever.reYear, 2019);
  assert.equal(forever.park, "2026 Dell Diamond");

  const cap = parseRestrictions("1788 cap, 1968 RE, Variants on, 1976 Jarry Park");
  assert.equal(cap.teamCap, 1788);
  assert.equal(cap.reYear, 1968);
  assert.equal(cap.park, "1976 Jarry Park");

  const live = parseRestrictions("now at 2026 Rate Field");
  assert.equal(live.park, "2026 Rate Field");
  assert.equal(live.reYear, null);

  const slots = parseRestrictions("Negro Leagues, All-Stars, Snapshots, Unsung Heroes and Hardware Heroes cards only; SLOTS: 12 Diamond, 8 Gold, 3 Silver, 3 Bronze, 0 Iron; Default RE, 1984 Jack Murphy Stadium");
  assert.deepEqual(slots.cardTypes, ["Negro Leagues", "All-Stars", "Snapshots", "Unsung Heroes", "Hardware Heroes"]);
  assert.deepEqual(slots.slots, { D: 12, G: 8, S: 3, B: 3, I: 0 });
  assert.deepEqual(slots.notes, ["default RE"]);
  assert.equal(slots.park, "1984 Jack Murphy Stadium");
  assert.equal(slots.cards, null, "'cards only' is not a roster size");

  const upTo = parseRestrictions("cards up to 1969, 2009 RE, DH off, Variants on, 1996 Coors Field");
  assert.equal(upTo.yearMax, 1969);
  assert.equal(upTo.reYear, 2009);
  assert.equal(upTo.dh, false);

  const onward = parseRestrictions("Cards >= 1990; 64 teams, Best of 7, 1957 RE, DH on, Variants on, 1954 Griffith Stadium");
  assert.equal(onward.yearMin, 1990);
  assert.equal(onward.yearMax, null);
  assert.equal(onward.reYear, 1957);
  assert.equal(onward.teams, 64);
  assert.equal(onward.bestOf, 7);

  // The old single-item form is unchanged by the comma-list pass.
  assert.deepEqual(parseRestrictions("64 teams, Best of 5, Snapshots cards only").cardTypes, ["Snapshots"]);

  assert.deepEqual(tierWindowFromName("Daily Low Diamond Only"), { min: 90, max: 94, basis: "Low Diamond Only" });
  assert.equal(tierWindowFromName("Daily Diamond 1990 Onward")?.max, 99);
});

test("card-type rule reader knows the Diamond Slots names", () => {
  assert.deepEqual(parseCardTypeRule("Negro Leagues"), [2]);
  assert.deepEqual(parseCardTypeRule("All-Stars"), [5]);
  assert.deepEqual(parseCardTypeRule("Unsung Heroes"), [8]);
  assert.deepEqual(parseCardTypeRule("Hardware Heroes"), [9]);
});

/**
 * OOTP's OWN tournament description, not the community shorthand. Everything
 * before this read the terse "SLOTS: P1 D18 · 2010 RE · DH on" format; pasted
 * straight from the game, the long form gave up teams and park and dropped the
 * rest on the floor — including the tier slots, because "(Unfilled slots may
 * use extra lower tier cards)" anchored the slot block on prose with no counts
 * in it.
 */
test("OOTP long-form blurb: Monday Wonky Historical Slots", () => {
  const r = parseRestrictions(
    "This is a weekly Tournament with 128 teams.  RESTRICTIONS: Only cards from 1980 and up " +
    "(excluding 2026) may be used.There are restrictions per card tier. You are allowed: 0 Perfect, " +
    "0 Diamond, 13 Gold, 0 Silver, and 0 Bronze cards on your roster. (Unfilled slots may use extra " +
    "lower tier cards)  The tournament is played with strategy & stats settings that resemble the " +
    "year 1945. The Designated Hitter rule is being used. Games will be played at 2026 Tropicana " +
    "Field (AVG .999/1.065, HR .997/1.082, 2B .965, 3B .879). The series are best-of-seven. " +
    "START TIME: Mon. 14th Sep. 11:59 AM. Simulations will occur every 10 minutes.",
  );
  assert.equal(r.yearMin, 1980);
  assert.equal(r.yearMax, 2025, "excluding 2026 is a real upper bound, not a footnote");
  assert.deepEqual(r.slots, { P: 0, D: 0, G: 13, S: 0, B: 0 });
  assert.equal(r.teams, 128);
  assert.equal(r.bestOf, 7, "best-of-seven is spelled out");
  assert.equal(r.reYear, 1945);
  assert.equal(r.dh, true);
  assert.equal(r.park, "2026 Tropicana Field");
  assert.equal(r.cards, null, "\"0 Bronze cards\" is a tier count, not a roster size");
});

test("a two-digit year range end takes the century of the start", () => {
  const r = parseRestrictions("cards from 1989-99, 1999 RE, DH on, 1998 Wrigley Field");
  assert.equal(r.yearMin, 1989);
  assert.equal(r.yearMax, 1999);
  assert.equal(r.reYear, 1999);
  assert.equal(r.dh, true);
});

test("the All-Star Hardware slot split parses with Default RE", () => {
  const r = parseRestrictions("Slots: 8 Perfect, 6 Diamond, 3 Gold, 3 Silver, 3 Bronze, 3 Iron, Default RE, DH on, 2008 McAfee Coliseum (Oakland)");
  assert.deepEqual(r.slots, { P: 8, D: 6, G: 3, S: 3, B: 3, I: 3 });
  assert.equal(r.reYear, null);
  assert.ok(r.notes.includes("default RE"));
});


test("12-07 refresh wording parses (delta post, 2026-12-04)", () => {
  // years
  assert.deepEqual([parseRestrictions("Daily Iron 1970-Present").yearMin, parseRestrictions("Daily Iron 1970-Present").yearMax], [1970, null]);
  assert.deepEqual([parseRestrictions("Daily Iron Up to 1969").yearMin, parseRestrictions("Daily Iron Up to 1969").yearMax], [1800, 1969]);
  assert.equal(parseRestrictions("Daily Diamond 1970-99").yearMax, 1999);
  assert.equal(parseRestrictions("Daily 1920-69").yearMin, 1920);
  assert.equal(parseRestrictions("Max Rebirth Era (1945) cards, 1919 RE").yearMax, 1945);
  const wonky = parseRestrictions("Diamond and below between 1940-79, Slots: 13 Diamond, 2 Gold, 7 Silver, 4 Bronze, 1920 RE, DH off, 1992 Oriole Park at Camden Yards");
  assert.deepEqual([wonky.yearMin, wonky.yearMax, wonky.valueMax, wonky.reYear], [1940, 1979, 99, 1920]);
  assert.deepEqual(wonky.slots, { D: 13, G: 2, S: 7, B: 4 });
  assert.equal(wonky.park, "1992 Oriole Park at Camden Yards");
  assert.deepEqual([parseRestrictions("Low Diamond Analytics Era to Live-Plus (2015-26), 1716 cap").yearMin, parseRestrictions("(2015-26)").yearMax], [2015, 2026]);
  // value windows and caps
  const night = parseRestrictions("Bronze Floor to 101 cards, 2055 cap, Default RE, Variant Cap 11, 2026 Constellation Field (Sugar Land)");
  assert.deepEqual([night.valueMin, night.valueMax, night.teamCap, night.variantCap], [60, 101, 2055, 11]);
  const k100 = parseRestrictions("Daily Keeping it 100 Cap, Cards up to 100 overall, 1818 cap");
  assert.deepEqual([k100.valueMax, k100.teamCap], [100, 1818], "100 Cap in the name is not the cap");
  const c95 = parseRestrictions("Daily 95-101 Cap, 2539 cap, 1996 RE");
  assert.deepEqual([c95.valueMin, c95.valueMax, c95.teamCap], [95, 101, 2539]);
  assert.equal(parseRestrictions("Daily 95-101 Cap").teamCap, null);
  assert.equal(parseRestrictions("Gold and below, Cards from 1980-Present").valueMax, 89);
  // card sets
  assert.deepEqual(parseRestrictions("All-Star and Negro League cards only, 1938 RE").cardTypes, ["All-Star", "Negro League"]);
  assert.deepEqual(parseRestrictions("Daily Diamond Star-Spangled Negro Leagues, All-Star and Negro League cards only").cardTypes?.includes("Daily Diamond Star-Spangled Negro Leagues"), false);
  assert.deepEqual(parseRestrictions("Rookie Sensations-All-Stars-Hardware Heroes cards only, 2022 RE").cardTypes, ["Rookie Sensations", "All-Stars", "Hardware Heroes"]);
  assert.deepEqual(parseRestrictions("Gold and below, Cards from 1980-Present, Only Rookie Sensations-All-Stars-Snapshots cards, Default RE").cardTypes, ["Rookie Sensations", "All-Stars", "Snapshots"]);
  assert.deepEqual(parseRestrictions("Unsung Heroes, Snapshots, Rookie Sensations cards, Slots: 14 Diamond, 6 Gold, 3 Silver, 3 Bronze").cardTypes, ["Unsung Heroes", "Snapshots", "Rookie Sensations"]);
  assert.deepEqual(parseRestrictions("including Live cards, 1983 RE, 1984 Olympic Stadium").cardTypes, [], "including Live lifts the set rule");
  for (const t of ["All-Star and Negro League cards only", "Rookie Sensations-All-Stars-Snapshots", "Unsung Heroes, Snapshots, Rookie Sensations"]) {
    assert.ok(parseCardTypeRule(t), `${t} reads as card sets`);
  }
  // LE and parks
  assert.equal(parseRestrictions("LE off, 2000 RE, DH on, 1999 Jacobs Field").noLimitedEdition, true);
  assert.equal(parseRestrictions("2026 Rogers Centre").park, "2026 Rogers Centre");
  assert.equal(parseRestrictions("1933 Baker Bowl").park, "1933 Baker Bowl");
  assert.equal(parseRestrictions("1971 RE, 2026 Las Vegas Ballpark").park, "2026 Las Vegas Ballpark");
});
