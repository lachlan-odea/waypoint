import type { Hub } from "./types";

// Countries for a location, as ISO 3166-1 alpha-2 codes. The code is what
// gets stored (Hub.countryCode): it is what a public-holiday calendar is
// keyed by, and it doesn't change when a country's English name does. The
// names shown come from the browser (Intl.DisplayNames), so nothing here
// needs translating or keeping up to date.
const CODES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ " +
  "NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ " +
  "UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW";

export const COUNTRY_CODES: readonly string[] = CODES.split(" ");

let names: Intl.DisplayNames | null | undefined;

// "AU" → "Australia". Falls back to the code where the browser can't name it.
export function countryName(code: string | undefined): string {
  if (!code) return "";
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      names = null;
    }
  }
  try {
    return names?.of(code) ?? code;
  } catch {
    return code;
  }
}

let options: { code: string; name: string }[] | undefined;

// Every country, by name, for a picker.
export function countryOptions(): { code: string; name: string }[] {
  options ??= COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return options;
}

// What a location made from a city and country is called: the city and
// the two-letter country code, "Sydney, AU". This is the name on its
// sidebar clock and everywhere else the location is listed.
export function hubName(city: string, countryCode: string): string {
  return `${city.trim()}, ${countryCode.toUpperCase()}`;
}

// A location's city: the stored one, or its name without a ", AU" ending.
export function hubCity(hub: Pick<Hub, "name" | "city">): string {
  return hub.city?.trim() || hub.name.replace(/,\s*[A-Za-z]{2}$/, "").trim();
}

// A location as "City, CC": "Sydney, AU". Just the name for one that has
// no country yet (those set up before countries were asked for).
export function hubPlace(hub: Pick<Hub, "name" | "city" | "countryCode">): string {
  return hub.countryCode ? hubName(hubCity(hub), hub.countryCode) : hub.name;
}

// Case and accents aside: "São Paulo" and "sao paulo" are one city.
function cityKey(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// The id a location made from a city and country is stored under, so two
// people entering the same place land on the same location.
export function hubIdFor(city: string, countryCode: string): string {
  const slug = cityKey(city)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "location"}-${countryCode.toLowerCase()}`;
}

// The existing location a city and country mean, if there is one: the
// same city in the same country, or a location of that name that hasn't
// been given a country yet.
export function findHub(hubs: Hub[], city: string, countryCode: string): Hub | undefined {
  const want = cityKey(city);
  return (
    hubs.find((h) => h.countryCode === countryCode && cityKey(hubCity(h)) === want) ??
    hubs.find((h) => !h.countryCode && cityKey(hubCity(h)) === want)
  );
}
