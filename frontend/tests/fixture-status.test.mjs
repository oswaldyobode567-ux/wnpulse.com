import test from "node:test";
import assert from "node:assert/strict";
import { fixtureStatus } from "../src/lib/fixtureStatus.mjs";

test("only future schedule-only fixtures without an existing or protected pick await odds", () => {
  const match = { schedule_only: true, commence_time: new Date(Date.now() + 3600000).toISOString() };
  assert.equal(fixtureStatus(match, "fr")[0], "Cotes en attente");
  for (const change of [{ prediction: { pick: "Home" } }, { prediction: { locked: true } },
    { is_live: true }, { schedule_only: false }, { commence_time: "2020-01-01T00:00:00Z" }]) {
    assert.equal(fixtureStatus({ ...match, ...change }, "fr"), null);
  }
});

test("future analysis distinguishes missing quotes, history and rejected markets", () => {
  const match = { commence_time: new Date(Date.now() + 86400000).toISOString() };
  for (const [reason, title] of [["awaiting_quotes", "Cotes en attente"],
    ["insufficient_history", "Analyse en cours"], ["no_eligible_selection", "Aucune sélection retenue"]]) {
    const prediction = {unavailable_reason: reason};
    assert.equal(fixtureStatus({...match, prediction}, "fr")[0], title);
    for (const flag of ["locked", "pick", "is_live", "is_finished"]) {
      assert.equal(fixtureStatus({...match, prediction: {...prediction, [flag]: true}}, "fr"), null);
    }
  }
});

import { sportingOutlook } from "../src/lib/fixtureStatus.mjs";

test("show both teams and draw only when the model provides a complete distribution without a bet", () => {
  const match = {commence_time:"2099-01-01T10:00:00Z", prediction:{outlook:[45,24.5,30.5]}};
  assert.deepEqual(sportingOutlook(match,"fr").sides, ["Domicile","Nul","Extérieur"]);
  for (const change of [{pick:"A"}, {locked:true}, {is_live:true}, {is_finished:true},
    {outlook:[111,-11]}, {outlook:[45,25]}, {outlook:["50",50]}, {outlook:[NaN,40,60]}]) {
    assert.equal(sportingOutlook({...match,prediction:{...match.prediction,...change}},"fr"),null);
  }
  match.prediction.outlook = [67,33];
  assert.deepEqual(sportingOutlook(match,"de").sides, ["Heim","Auswärts"]);
});

test("explain the actual publication gate in every supported language", () => {
  const match = {commence_time:"2099-01-01T10:00:00Z",prediction:{unavailable_reason:"no_eligible_selection"}};
  for (const locale of ["fr","de","pt","es","en","ar"]) {
    const explanations = new Set();
    for (const blocker of ["sources","return","probability","odds","freshness","evidence","consistency","settlement"]) {
      match.prediction.selection_check = {compared:10,blocker};
      explanations.add(fixtureStatus(match,locale)[1]);
    }
    assert.equal(explanations.size,8);
  }
});

import { forecastFor } from "../src/lib/fixtureStatus.mjs";

test("pre-match forecasts survive cached views but never replace a protected or settled pick", () => {
  const match = {commence_time:"2099-01-01T10:00:00Z",sport_key:"soccer_epl",
    prediction:{outlook:[33.15,26.19,40.66], has_prediction:false}};
  assert.equal(forecastFor(match).side, "X2");
  match.prediction.forecast = {market:"btts",side:"Yes",probability:71,source:"model"};
  assert.equal(forecastFor(match).side,"Yes");
  for (const change of [{pick:"A"}, {locked:true}, {is_live:true}, {is_finished:true}, {has_prediction:true}]) {
    assert.equal(forecastFor({...match,prediction:{...match.prediction,...change}}),null);
  }
  assert.equal(forecastFor({...match,commence_time:"2020-01-01"}),null);
  assert.equal(forecastFor({...match,prediction:{forecast:{side:"home",market:"h2h",probability:111,source:"market"}}}),null);
});

test("forecasts require a known team and a supported half line",()=>{
  const game = {commence_time:"2099-01-01T10:00:00Z",sport_key:"soccer_epl"};
  const get = f=>forecastFor({...game,prediction:{forecast:{probability:75,source:"model",...f}}});
  assert.equal(get({market:"team_totals",side:"Over",point:1.5,team:"away"}).side,"Over");
  assert.equal(get({market:"team_totals",side:"Over",point:1.5}),null);
  assert.equal(get({market:"spreads",side:"home",point:-1.5}).side,"home");
  assert.equal(get({market:"spreads",side:"away",point:1.25}),null);
});

test("basketball forecasts keep exact full-match points",()=>{
  const forecast={market:"team_totals",team:"away",side:"Under",point:107.5,probability:76,source:"model"};
  const match={commence_time:"2099-01-01T10:00:00Z",sport_key:"basketball_nba",prediction:{forecast}};
  assert.equal(forecastFor(match).point,107.5);
  assert.equal(forecastFor({...match,sport_key:"soccer_epl"}),null);
});
