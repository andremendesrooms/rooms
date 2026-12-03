import type { PropertyFilters, PropertyWithPhotos } from "./types";

export type LiveProperty = PropertyWithPhotos & {
  kind: string;
  price_couple: number | null;
  no_documents: boolean;
  state: "immediate" | "dated";
};

export const catalogTypes = [
  "quarto", "suite", "studio", "bedrooms-1", "bedrooms-2", "bedrooms-3",
  "bedrooms-4", "bedrooms-5", "outro", "Single Room", "Double Room", "Flat", "House",
];

export const catalogTypeLabels: Record<string, string> = {
  quarto: "Quarto", suite: "Suíte", studio: "Studio", outro: "Outro imóvel residencial",
  "bedrooms-1": "Flat de 1 quarto", "bedrooms-2": "Casa ou flat de 2 quartos",
  "bedrooms-3": "Casa ou flat de 3 quartos", "bedrooms-4": "Casa ou flat de 4 quartos",
  "bedrooms-5": "Casa ou flat de 5 quartos",
};

const kindWords: Record<string, string> = {
  casa: "casa", casas: "casa", house: "casa", houses: "casa",
  flat: "flat", flats: "flat", apartamento: "flat", apartamentos: "flat",
  apartment: "flat", apartments: "flat", room: "quarto", rooms: "quarto",
  studio: "studio", suite: "suite",
  piso: "flat", appartamento: "flat", appartement: "flat", mieszkanie: "flat",
  maison: "casa", dom: "casa", habitacion: "quarto", chambre: "quarto",
  camera: "quarto", pokoj: "quarto",
};
const numberWords = ["", "um uma one", "dois duas two", "tres three", "quatro four", "cinco five"];
const connectors = new Set("de com e ou q quarto quartos dormitorio dormitorios bedroom bedrooms bed beds and or with of".split(" "));
const home = (kind: string) => ["flat", "casa", "flat-casa"].includes(kind);

export function parseHousing(value = "") {
  const normalized = value.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
  const kinds = new Set<string>();
  const bedrooms = new Set<number>();
  if (/^quartos?$/.test(normalized)) kinds.add("quarto");
  const words = normalized.replace(/(\d)(q(?:uartos?)?)\b/g, "$1 $2").split(/[\s/,]+/).filter(Boolean);
  for (const [index, word] of words.entries()) {
    if (Object.hasOwn(kindWords, word)) {
      kinds.add(kindWords[word]);
    } else if (["um", "uma", "one"].includes(word) && Object.hasOwn(kindWords, words[index + 1] ?? "")) {
      continue;
    } else {
      const count = /^[1-5]$/.test(word) ? Number(word) : numberWords.findIndex(entry => entry.split(" ").includes(word));
      if (count > 0) bedrooms.add(count);
      else if (!connectors.has(word)) return null;
    }
  }
  return normalized && !kinds.size && !bedrooms.size ? null : { kinds, bedrooms };
}

function convertedPrices(row: LiveProperty, filters: PropertyFilters) {
  const prices = [row.price, row.price_couple].filter((price): price is number => price != null);
  const selected = row.price_couple != null && filters.people === 2 ? [row.price_couple]
    : filters.people === 1 ? prices.slice(0, 1) : prices;
  const factor = row.price_frequency === (filters.priceFrequency ?? "week") ? 1
    : filters.priceFrequency === "month" ? 52 / 12 : 12 / 52;
  return selected.map(price => Math.round(price * factor * 100) / 100);
}

export function filterCatalog(rows: LiveProperty[], filters: PropertyFilters) {
  const housing = parseHousing(filters.housingQuery);
  if (!housing) return [];
  const bedrooms = /^bedrooms-([1-5])$/.exec(filters.type ?? "");
  const priceLow = Number.isFinite(filters.minPrice) ? filters.minPrice! : 0;
  const priceHigh = Number.isFinite(filters.maxPrice) ? filters.maxPrice! : Infinity;
  const matched = rows.filter(row => {
    if (bedrooms) {
      if (!home(row.kind) || (bedrooms[1] === "1" && row.kind === "casa") || row.bedrooms !== Number(bedrooms[1])) return false;
    } else if (filters.type && filters.type !== row.type && filters.type !== row.kind) return false;
    if (housing.kinds.size && !housing.kinds.has(row.kind) &&
      !(row.kind === "flat-casa" && (housing.kinds.has("flat") || housing.kinds.has("casa")))) return false;
    if (housing.bedrooms.size && (!home(row.kind) || !housing.bedrooms.has(row.bedrooms ?? 0))) return false;
    if (filters.region && row.region !== filters.region) return false;
    if (filters.occupancy && row.occupancy !== filters.occupancy) return false;
    if (filters.people && (row.capacity ?? 0) < filters.people) return false;
    if (filters.minBedrooms && (row.bedrooms ?? 0) < filters.minBedrooms) return false;
    if (filters.availableFrom && (!row.available_from || row.available_from > filters.availableFrom)) return false;
    if (filters.billsIncluded && row.bills_included !== true) return false;
    if (filters.noDocumentation && !row.no_documents) return false;
    return convertedPrices(row, filters).some(price => price >= priceLow && price <= priceHigh);
  });
  return matched.sort((a, b) => {
    if (filters.sort === "lowest" || filters.sort === "highest") {
      const prices = (row: LiveProperty) => Math.min(...convertedPrices(row, filters));
      const difference = prices(a) - prices(b);
      if (difference) return filters.sort === "lowest" ? difference : -difference;
    }
    return Number(a.state === "dated") - Number(b.state === "dated")
      || (a.available_from ?? "").localeCompare(b.available_from ?? "")
      || Number(b.featured) - Number(a.featured)
      || a.id.localeCompare(b.id);
  });
}
