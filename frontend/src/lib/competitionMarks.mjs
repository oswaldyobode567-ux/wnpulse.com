import { competitionFiles } from "./competitionFiles.mjs";

const slug = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");

// Some secondary feeds share a single *_minor_leagues key across many competitions.
const aliases = new Map([
  ["epl", "soccer_epl"], ["english_premier_league", "soccer_epl"],
  ["premier_league_england", "soccer_epl"], ["championship", "soccer_efl_champ"],
  ["league_1", "soccer_england_league1"], ["league_2", "soccer_england_league2"],
  ["ligue_1_france", "soccer_france_ligue_one"], ["ligue_2_france", "soccer_france_ligue_two"],
  ["coupe_de_france", "soccer_france_coupe_de_france"],
  ["la_liga", "soccer_spain_la_liga"], ["la_liga_spain", "soccer_spain_la_liga"],
  ["la_liga_2_spain", "soccer_spain_segunda_division"], ["serie_a_italy", "soccer_italy_serie_a"],
  ["serie_b_italy", "soccer_italy_serie_b"], ["coppa_italia", "soccer_italy_coppa_italia"],
  ["bundesliga", "soccer_germany_bundesliga"], ["primeira_liga_portugal", "soccer_portugal_primeira_liga"],
  ["premiership_scotland", "soccer_spl"], ["saudi_pro_league", "soccer_saudi_pro_league"],
  ["eliteserien", "soccer_norway_eliteserien"], ["veikkausliiga", "soccer_finland_veikkausliiga"],
  ["superligaen", "soccer_denmark_superligaen"], ["allsvenskan", "soccer_sweden_allsvenskan"],
  ["a_league", "soccer_australia_aleague"], ["super_league_greece", "soccer_greece_super_league"],
  ["efl_trophy", "soccer_england_efl_trophy"], ["frauen_bundesliga", "soccer_germany_bundesliga_women"],
  ["dutch_eredivisie", "soccer_netherlands_eredivisie"], ["3_liga_germany", "soccer_germany_liga3"],
  ["bundesliga_germany", "soccer_germany_bundesliga"], ["bundesliga_2_germany", "soccer_germany_bundesliga2"],
  ["swiss_superleague", "soccer_switzerland_superleague"], ["j_league", "soccer_japan_j_league"],
  ["mls", "soccer_usa_mls"], ["copa_del_rey", "soccer_spain_copa_del_rey"],
  ["ekstraklasa_poland", "soccer_poland_ekstraklasa"], ["primera_division_chile", "soccer_chile_campeonato"],
  ["liga_mx", "soccer_mexico_ligamx"], ["eliteserien_norway", "soccer_norway_eliteserien"],
  ["austrian_football_bundesliga", "soccer_austria_bundesliga"],
  ["primera_division_argentina", "soccer_argentina_primera_division"],
  ["k_league_1", "soccer_korea_kleague1"], ["premier_league_russia", "soccer_russia_premier_league"],
  ["allsvenskan_sweden", "soccer_sweden_allsvenskan"],
]);

// Saved preferences can contain just the display name. Ignore ambiguous
// names shared by different sports unless we also have the sport key.
const byName = new Map();
for (const [key, file] of Object.entries(competitionFiles)) {
  const name = key.slice(key.indexOf("_") + 1);
  byName.set(name, byName.has(name) && byName.get(name) !== file ? null : file);
}

const namedEvents = [
  [/uefa_(?:womens_champions_league|champions_league_women)/, "soccer_uefa_champs_league_women"],
  [/uefa_champions_league/, "soccer_uefa_champs_league"],
  [/uefa_(?:europa_)?conference_league/, "soccer_uefa_conference_league"],
  [/uefa_europa_league/, "soccer_uefa_europa_league"],
  [/uefa_super_cup/, "soccer_uefa_super_cup"],
  [/caf_champions_league/, "soccer_caf_champions_league"],
  [/caf_confederation_cup/, "soccer_caf_confederation_cup"],
  [/african?_cup_of_nations|afcon/, "soccer_africa_cup_of_nations"],
  [/fiba_(?:basketball_)?world_cup/, "basketball_fiba_world_cup"],
  [/world_cup_(?:qualification|qualifiers|african_qualifiers)/, "soccer_world_wc_qualification_africa"],
  [/(?:^|_)eurocup(?:_group_\w+)?$/, "basketball_eurocup"],
  [/(?:^|_)ufc(?:_|$)/, "mma_ufc"],
];

function findFile(key) {
  return Object.hasOwn(competitionFiles,key) ? competitionFiles[key] : null;
}

export function competitionName(match) {
  return match?.sport_title || match?.league_name || match?.competition_name || match?.league?.name ||
    (typeof match?.league === "string" && match.league) || match?.prediction?.sport_title ||
    match?.sport_key?.replaceAll("_"," ") || "";
}

export function competitionLogo(match) {
  const key = slug(match?.sport_key || match?.prediction?.sport_key);
  const title = slug(competitionName(match));
  const family = key.split("_")[0];
  const sport = family === "football" ? "soccer" : family === "hockey" ? "icehockey" : family;
  const direct = findFile(key);
  if (direct) return "/marks/leagues/" + direct;
  for (const value of [slug(match?.league?.slug), title]) {
    if (!value) continue;
    const file = findFile(value) || findFile(sport+"_"+value) || findFile(aliases.get(value)) || byName.get(value);
    if (file) return "/marks/leagues/" + file;
  }
  for (const [pattern, target] of namedEvents) {
    if (pattern.test(key) || pattern.test(title)) return "/marks/leagues/" + competitionFiles[target];
  }
  // Prefer the tour over an unrelated tournament when a new event appears.
  const tour = key.match(/^(tennis_(?:atp|wta))_/);
  if (tour) return "/marks/leagues/" + competitionFiles[tour[1]];
  return null;
}

export function competitionInitials(match) {
  const name = competitionName(match);
  const words = name.match(/[\p{L}\p{N}]+/gu) || [];
  const short = words.length > 1 ? words.map(word => word[0]).join("") : words[0];
  return short?.slice(0,3).toUpperCase() || "WP";
}
