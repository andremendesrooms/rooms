import { districtsByArea } from "./postcode-areas.js";
import { districtCentres } from "./postcode-centres.js";

const normalize = (value) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const areaKey = (value) => normalize(value).replace(/&/g, " and ").replace(/['’]/g, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const districtPattern = /^[A-Z]{1,2}\d{1,2}[A-Z]?$/;
const postcodePattern = /^([A-Z]{1,2}\d{1,2}[A-Z]?)\s*\d[A-Z]{0,2}$/;
const nearbyRadiusKm = 4;
const homeKinds = new Set(["flat", "casa", "flat-casa"]);
const allBillsIncluded = new Set(["Inclusas", "Todas as contas inclusas"]);
const housingKindWords = new Map([
  ["casa", "casa"], ["casas", "casa"],
  ["flat", "flat"], ["flats", "flat"], ["apartamento", "flat"], ["apartamentos", "flat"], ["apto", "flat"],
]);
const housingNumberWords = new Map([
  ["um", "1"], ["uma", "1"], ["dois", "2"], ["duas", "2"], ["tres", "3"], ["quatro", "4"], ["cinco", "5"],
]);
const housingConnectors = new Set(["de", "com", "e", "ou", "q", "quarto", "quartos", "dormitorio", "dormitorios"]);
export const housingQueryError = "Digite quarto, casa, flat ou uma quantidade de 1 a 5 quartos.";
const londonCalendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function exceedsReservationWindow(moveIn, now = new Date()) {
  if (!moveIn) return false;
  const { year, month, day } = Object.fromEntries(
    londonCalendar.formatToParts(now).map(({ type, value }) => [type, Number(value)]),
  );
  const deadline = new Date(Date.UTC(year, month - 1, day + 7));
  return moveIn > deadline.toISOString().slice(0, 10);
}

function advertisedBedroomCounts(listing) {
  return /\bde ([1-5])(?: ou ([1-5]))? quartos?$/.exec(listing.title)?.slice(1).filter(Boolean) ?? [];
}

function matchesKind(listing, filter) {
  if (!filter || listing.kind === filter) return true;
  const bedrooms = /^bedrooms-([1-5])$/.exec(filter)?.[1];
  if (!bedrooms || !homeKinds.has(listing.kind)) return false;
  if (bedrooms === "1" && listing.kind === "casa") return false;

  return advertisedBedroomCounts(listing).includes(bedrooms);
}

function parseHousingQuery(value) {
  const term = normalize(value ?? "");
  const kinds = new Set();
  const bedrooms = new Set();
  if (!term) return { kinds, bedrooms };
  if (term === "quarto" || term === "quartos") return { kinds: new Set(["quarto"]), bedrooms };

  const words = term.replace(/(\d)(q(?:uartos?)?)\b/g, "$1 $2").split(/[\s/,]+/).filter(Boolean);
  for (const [index, word] of words.entries()) {
    const kind = housingKindWords.get(word);
    if (kind) {
      kinds.add(kind);
      continue;
    }
    if ((word === "um" || word === "uma") && housingKindWords.has(words[index + 1])) continue;
    const number = housingNumberWords.get(word) ?? (/^[1-5]$/.test(word) ? word : null);
    if (number) bedrooms.add(number);
    else if (!housingConnectors.has(word)) return null;
  }
  return kinds.size || bedrooms.size ? { kinds, bedrooms } : null;
}

function matchesHousing(listing, { kinds, bedrooms }) {
  if (!kinds.size && !bedrooms.size) return true;
  if (kinds.has("quarto")) return listing.kind === "quarto";
  if (!homeKinds.has(listing.kind)) return false;
  if (kinds.size && listing.kind !== "flat-casa" && !kinds.has(listing.kind)) return false;
  return !bedrooms.size || advertisedBedroomCounts(listing).some((count) => bedrooms.has(count));
}

function matchesLocation(listing, query) {
  const term = normalize(query);
  if (!term) return true;
  const postcode = normalize(listing.postcode ?? "").replace(/\s/g, "");
  const postcodeTerm = term.replace(/\s/g, "");
  if (/^[a-z]{1,2}\d{1,2}[a-z]?$/.test(term)) return postcode.slice(0, -3) === term;
  if (/^[a-z]{1,2}\d{1,2}[a-z]?\s*\d[a-z]{0,2}$/.test(term)) return postcode.startsWith(postcodeTerm);
  if (/^[a-z]{1,2}$/.test(term) && postcode.startsWith(term)) return true;
  const location = normalize([listing.area, listing.region, listing.postcode].filter(Boolean).join(" "));
  return term.split(/\s+/).every((word) => location.includes(word));
}

function matchesSearchArea(listing, { location, region }) {
  return (!region || listing.region === region) && matchesLocation(listing, location);
}

function districtFor(value) {
  const text = value?.trim().toUpperCase();
  if (!text) return null;
  if (districtPattern.test(text) && districtCentres[text]) return text;
  return postcodePattern.exec(text)?.[1] ?? null;
}

function distanceKm([lat1, lon1], [lat2, lon2]) {
  const latitudeRadians = (lat1 + lat2) * Math.PI / 360;
  return 111.2 * Math.hypot(lat2 - lat1, (lon2 - lon1) * Math.cos(latitudeRadians));
}

export function nativePrice(listing, people) {
  if (!listing.price) return null;
  const { period, amounts, byPeople, unconfirmed } = listing.price;
  if (byPeople && people >= 1 && people <= 2) {
    return { period, low: amounts[people - 1], high: amounts[people - 1], unconfirmed };
  }
  return { period, low: Math.min(...amounts), high: Math.max(...amounts), byPeople, unconfirmed };
}

export function convertedPrice(listing, people, targetPeriod) {
  const price = nativePrice(listing, people);
  if (!price || price.period === "unknown") return null;
  const factor = price.period === targetPeriod ? 1 : targetPeriod === "month" ? 52 / 12 : 12 / 52;
  const convert = (amount) => Math.round(amount * factor * 100) / 100;
  return { low: convert(price.low), high: convert(price.high), approximate: factor !== 1, unconfirmed: price.unconfirmed };
}

export function getFilterError(filters) {
  if (filters.invalidBudget || [filters.minimum, filters.maximum].some((value) =>
    value !== null && (!Number.isFinite(value) || value < 0))) {
    return "Informe valores de aluguel válidos, a partir de £0.";
  }
  if (filters.minimum !== null && filters.maximum !== null && filters.minimum > filters.maximum) {
    return "O preço mínimo precisa ser menor ou igual ao máximo.";
  }
  if (filters.invalidDate) return "Informe uma data de entrada válida.";
  if (!parseHousingQuery(filters.housingQuery)) return housingQueryError;
  return "";
}

export function filterListings(listings, filters) {
  const housing = parseHousingQuery(filters.housingQuery);
  if (!housing) return [];
  return listings.filter((listing) => {
    if (listing.state !== "immediate" && listing.state !== "listed" && listing.state !== "confirmed" && (listing.state !== "dated" || !listing.availableFrom)) return false;
    if (!matchesSearchArea(listing, filters)) return false;
    if (!matchesKind(listing, filters.kind)) return false;
    if (!matchesHousing(listing, housing)) return false;
    if (filters.noDocuments && (!listing.noDocumentsRequired || listing.requiredDocuments)) return false;
    if (filters.billsIncluded && !allBillsIncluded.has(listing.bills)) return false;
    if (filters.people && (listing.capacity === null || listing.capacity < filters.people)) return false;
    if (filters.moveIn && (!listing.availableFrom || listing.availableFrom > filters.moveIn)) return false;
    if (filters.minimum !== null || filters.maximum !== null) {
      const applicableOccupancies = !filters.people && listing.price?.byPeople ? [1, 2] : [filters.people];
      return applicableOccupancies.some((people) => {
        const price = convertedPrice(listing, people, filters.period);
        return price && !price.unconfirmed && price.low >= (filters.minimum ?? 0) && price.high <= (filters.maximum ?? Infinity);
      });
    }
    return true;
  });
}

export function searchListings(listings, filters, sort, asOf) {
  if (!filters.location.trim() && !filters.region) {
    return { exact: sortListings(filterListings(listings, filters), filters, sort, asOf), nearby: [] };
  }

  const fromSearchArea = listings.filter((listing) => matchesSearchArea(listing, filters));
  const exactIds = new Set(fromSearchArea.map((listing) => listing.id));
  const searchedDistrict = districtFor(filters.location);
  const catalogDistricts = new Set(fromSearchArea.map((listing) => districtFor(listing.postcode)).filter(Boolean));
  let anchorDistricts = [...catalogDistricts];
  if (searchedDistrict && districtCentres[searchedDistrict]) anchorDistricts = [searchedDistrict];
  else if (!anchorDistricts.length) anchorDistricts = districtsByArea.get(areaKey(filters.location)) ?? [];
  const anchorCentres = anchorDistricts.map((district) => districtCentres[district]).filter(Boolean);
  const compatible = sortListings(filterListings(listings, { ...filters, location: "", region: "" }), filters, sort, asOf);
  const exact = [];
  const nearby = [];

  for (const listing of compatible) {
    if (exactIds.has(listing.id)) {
      exact.push(listing);
      continue;
    }
    const centre = districtCentres[districtFor(listing.postcode)];
    if (!centre || !anchorCentres.length) continue;
    const distance = Math.min(...anchorCentres.map((anchor) => distanceKm(anchor, centre)));
    if (distance <= nearbyRadiusKm) nearby.push({ listing, distance });
  }

  if (sort === "default") nearby.sort((a, b) => a.distance - b.distance);
  return { exact, nearby: nearby.map(({ listing }) => listing) };
}

export function sortListings(listings, filters, sort, asOf) {
  return [...listings].sort((a, b) => {
    if (sort !== "default") {
      const left = convertedPrice(a, filters.people, filters.period);
      const right = convertedPrice(b, filters.people, filters.period);
      const leftKnown = left && !left.unconfirmed;
      const rightKnown = right && !right.unconfirmed;
      if (!leftKnown || !rightKnown) return Number(Boolean(rightKnown)) - Number(Boolean(leftKnown));
      return sort === "lowest" ? left.low - right.low : right.high - left.high;
    }
    const key = (listing) => listing.availableFrom ? (listing.availableFrom < asOf ? asOf : listing.availableFrom)
      : listing.state === "listed" ? "9998-01-01" : "9999-01-01";
    return key(a).localeCompare(key(b));
  });
}
