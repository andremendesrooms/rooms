const SUPABASE_URL = "https://piavfxoxewaakkisqfpv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4E_JMuqaZfsKnRHB3UiZXw_seM9HOSx";
async function catalogRevision(rows) {
  const serialized = JSON.stringify(rows);
  if (!globalThis.crypto?.subtle) return serialized;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function loadSearchInventory() {
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/read_search_inventory", {
    cache: "no-store",
    credentials: "omit",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error("Supabase: HTTP " + response.status);
  const listings = await response.json();
  if (!Array.isArray(listings) || listings.some((row) => typeof row?.id !== "string")) {
    throw new Error("Resposta inválida do catálogo");
  }
  const snapshots = listings.map((listing) => listing.source_snapshot_date).filter(Boolean).sort();
  const updatedAt = snapshots.length ? snapshots[snapshots.length - 1] + "T12:00:00.000Z" : null;
  return { listings, updated_at: updatedAt, revision: await catalogRevision(listings) };
}
