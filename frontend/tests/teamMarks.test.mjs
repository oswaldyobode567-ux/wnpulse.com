import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const marks = JSON.parse(readFileSync(new URL("../src/lib/teamMarks.json", import.meta.url)));

test("supplementary team badges match the competition, never just a city", () => {
  assert.equal(marks.soccer_belgium_first_div.leuven, "soccer-5579.png");
  assert.equal(marks.americanfootball_ncaaf["north carolina tar heels"], "ncaa-153.png");
  assert.equal(marks.americanfootball_ncaaf["illinois fighting illini"], "ncaa-356.png");
  assert.equal(marks.icehockey_pwhl["minnesota frost"], "pwhl-135284.png");
  assert.equal(marks.americanfootball_ncaaf["pittsburgh"], undefined);
  assert.equal(marks.icehockey_minor_leagues["linkopings hc"], marks.icehockey_sweden_hockey_league["linköping hc"]);
  assert.equal(marks.basketball_euroleague["real madrid"], "basket-real-madrid.png");
  assert.equal(marks.basketball_euroleague["žalgiris"], "basket-zalgiris.png");
});

test("mapped files are local PNGs with recorded provenance", () => {
  const base = new URL("../public/marks/teams/", import.meta.url);
  const sources = readFileSync(new URL("README.md", base), "utf8");
  for (const teams of Object.values(marks)) {
    for (const [name, filename] of Object.entries(teams)) {
      assert.equal(name, name.trim().toLowerCase());
      assert.match(filename, /^[a-z]+-[a-z0-9-]+\.png$/);
      assert.ok(sources.includes(filename));
      assert.equal(readFileSync(new URL(filename, base)).subarray(0,8).toString("hex"), "89504e470d0a1a0a");
    }
  }
});
