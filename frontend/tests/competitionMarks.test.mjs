import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { competitionFiles } from "../src/lib/competitionFiles.mjs";
import { competitionLogo, competitionInitials } from "../src/lib/competitionMarks.mjs";

test("each mapped competition references a nonempty local image", () => {
  const root = new URL("../public/", import.meta.url);
  for (const [sport_key, filename] of Object.entries(competitionFiles)) {
    const path = competitionLogo({ sport_key });
    assert.equal(path, "/marks/leagues/" + filename);
    const image = new URL(path.slice(1), root);
    assert.ok(image.href.startsWith(root.href + "marks/"));
    assert.match(image.pathname, /\.(svg|png|jpg|webp|gif)$/);
    assert.ok(statSync(image).size > 0, sport_key);
  }
});

test("calendar competitions select their own mark by sport key", () => {
  const expected = {
    americanfootball_ncaaf: "ncaa", americanfootball_nfl: "nfl",
    basketball_euroleague: "euroleague", basketball_nba: "nba",
    basketball_nbl: "nbl", basketball_ncaab: "ncaa",
    icehockey_ahl: "ahl", icehockey_liiga: "liiga", icehockey_nhl: "nhl",
    icehockey_pwhl: "pwhl", icehockey_sweden_hockey_league: "shl",
    soccer_australia_aleague: "a-league", soccer_belgium_first_div: "belgium",
    soccer_brazil_maranhense_super_cup: "maranhao-fmf",
    soccer_efl_champ: "championship", soccer_england_league1: "league-one",
    soccer_england_league2: "league-two", soccer_epl: "premier-league",
    soccer_france_ligue_one: "ligue-1", soccer_france_ligue_two: "ligue-2",
    soccer_italy_serie_a: "serie-a", soccer_italy_serie_b: "serie-b",
    soccer_portugal_primeira_liga: "liga-portugal", soccer_saudi_arabia_pro_league: "saudi-pro",
    soccer_spain_la_liga: "la-liga", soccer_spain_segunda_division: "la-liga-2", soccer_spl: "scotland",
  };
  for (const [sport_key, mark] of Object.entries(expected)) {
    assert.equal(competitionLogo({ sport_key }), "/marks/leagues/" + mark + ".png");
  }
});

test("secondary feeds, saved preferences and prediction cards resolve consistently", () => {
  for (const [match, mark] of [
    [{sport_key:"soccer_minor_leagues", league:"Italy - Coppa Italia"}, "coppa-italia"],
    [{sport_key:"icehockey_minor_leagues", league:"Russia - KHL"}, "khl"],
    [{sport_key:"basketball_minor_leagues", league:"International - Eurocup, Group A"}, "eurocup"],
    [{sport_key:"icehockey_minor_leagues", league:"Sweden - Allsvenskan"}, "hockeyallsvenskan"],
    [{sport_key:"soccer_minor_leagues", league:"Sweden - Allsvenskan"}, "allsvenskan"],
    [{sport_title:"NBA"}, "nba"], [{league_name:"Brazil Série A"}, "brasileirao"],
    [{prediction:{sport_key:"basketball_wnba"}}, "wnba"],
    [{league:{slug:"soccer_uefa_champs_league_women"}}, "womens-champions-league"],
    [{sport_key:"tennis_wta_wimbledon"}, "wimbledon"],
    [{sport_key:"tennis_atp_new_tournament"}, "atp"],
    [{sport_key:"mma_mixed_martial_arts", sport_title:"UFC Fight Night"}, "ufc"],
  ]) assert.equal(competitionLogo(match), "/marks/leagues/" + mark + ".png");
});

test("a missing or generic league gets initials, never an arbitrary URL or a guessed promotion", () => {
  const mma = {sport_key:"mma_mixed_martial_arts", league:"MMA"};
  assert.equal(competitionLogo(mma), null);
  assert.equal(competitionInitials(mma), "MMA");
  assert.equal(competitionLogo({sport_key:"https://example.com/image.png"}), null);
  assert.equal(competitionLogo({sport_key:"constructor"}), null);
  assert.equal(competitionInitials({league:"Élite du Nord"}), "ÉDN");
  assert.equal(competitionLogo(), null);
  assert.equal(competitionInitials(), "WP");
});
