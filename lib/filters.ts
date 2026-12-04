import type { PropertyFilters } from "./types";
/** URL inputs are untrusted. Invalid/repeated values must not poison catalogue queries. */
export function parsePropertyFilters(
  params: Record<string, unknown>,
): PropertyFilters {
  const text = (key: string) =>
    typeof params[key] === "string" && (params[key] as string).length <= 120
      ? (params[key] as string).trim()
      : "";
  const budget = text("maxPrice");
  const minimum = text("minPrice");
  const people = text("people");
  const sharedRooms = text("sharedRooms");
  const sort = text("sort");
  const rooms = text("minBedrooms");
  const date = text("availableFrom");
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
  return {
    sharedRooms: sharedRooms === "2" ? 2 : sharedRooms === "3" ? 3 : undefined,
    housingQuery: text("housingQuery") || undefined,
    people: /^[1-8]$/.test(people) ? Number(people) : undefined,
    minPrice: minimum && Number.isFinite(Number(minimum)) && Number(minimum) >= 0
      ? Number(minimum) : undefined,
    sort: sort === "lowest" || sort === "highest" ? sort : undefined,
    type: text("type") || undefined,
    region: text("region") || undefined,
    occupancy: ["single", "couple", "family"].includes(text("occupancy"))
      ? text("occupancy")
      : undefined,
    maxPrice:
      budget && Number.isFinite(Number(budget)) && Number(budget) >= 0
        ? Number(budget)
        : undefined,
    priceFrequency: text("priceFrequency") === "month" ? "month" : "week",
    minBedrooms: /^[1-6]$/.test(rooms) ? Number(rooms) : undefined,
    billsIncluded: text("billsIncluded") === "1" || undefined,
    noDocumentation: text("noDocumentation") === "1" || undefined,
    availableFrom: validDate ? date : undefined,
  };
}
