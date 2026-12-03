import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadSearchInventory } from "../dist/supabase.js";
import { convertedPrice, filterListings } from "../dist/search.js";

const rows = JSON.parse(await readFile(process.argv[2], "utf8"));
assert.ok(rows.some((row) => row.id.startsWith("src-")));
assert.ok(rows.some((row) => row.id.startsWith("l2-") && row.documentation_required && row.state === "listed"));

const fetchOriginal = globalThis.fetch;
try {
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, "/rest/v1/rpc/read_search_inventory");
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "omit");
    assert.match(options.headers.apikey, /^sb_publishable_/);
    return Response.json(rows);
  };
  const first = await loadSearchInventory();
  const second = await loadSearchInventory();
  assert.deepEqual(first.listings, rows);
  assert.equal(first.revision, second.revision);

  // Model a subsequent read after one official row is removed.
  rows.pop();
  const refreshed = await loadSearchInventory();
  assert.notEqual(first.revision, refreshed.revision);
  assert.equal(refreshed.listings.length, first.listings.length - 1);

  globalThis.fetch = async () => new Response("", { status: 503 });
  await assert.rejects(loadSearchInventory, /HTTP 503/);
} finally {
  globalThis.fetch = fetchOriginal;
}

const monthly = rows.find((row) => row.price_period === "month" && row.price_monthly > 0);
assert.ok(monthly);
const listing = { price: { period: "month", amounts: [monthly.price_monthly] } };
assert.equal(convertedPrice(listing, 1, "week").low, Math.round(monthly.price_monthly * 12 / 52 * 100) / 100);

const toConfirm = rows.find((row) => row.state === "listed");
const searchListing = {
  ...toConfirm,
  noDocumentsRequired: false,
  requiredDocuments: [],
  availableFrom: null,
};
const filters = {
  housingQuery: "", location: "", region: "", kind: "", people: 0,
  minimum: null, maximum: null, period: "week",
};
assert.equal(filterListings([searchListing], filters).length, 1);
assert.equal(filterListings([searchListing], { ...filters, noDocuments: true }).length, 0);
assert.equal(filterListings([searchListing], { ...filters, moveIn: toConfirm.source_snapshot_date }).length, 0);

console.log("Leitura dinâmica, revisão, falha HTTP, conversão e filtros validados.");
