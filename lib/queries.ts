import { supabase } from "./supabase";
import { createCatalogClient } from "./server/catalog-client";
import { isCatalogPhotoId } from "./catalog-photo";
import { isVisualPreview, getPreviewProperties, previewProperties } from "./preview-catalog";
import { catalogTypes, filterCatalog, type LiveProperty } from "./catalog-search";
import type { PropertyPublic, PropertyFilters, PropertyWithPhotos } from "./types";

const CATALOG_COLUMNS = "id,type,subtype,title,price,price_frequency,bedrooms,bathrooms,occupancy,postcode,region,london_zone,nearest_station,available_from,minimum_stay,move_in_conditions,deposit,bills_included,furnished,garden,balcony,parking,gym,concierge,lift,description,featured,status,created_at,updated_at,kind,capacity,adults_only,accepts_children,price_couple,no_documents,state,area,search_postcode,station_walk,market_walk,bus_walk,gym_walk,photos";
const PAGE_SIZE = 500;

function catalogue() {
  return createCatalogClient().from("website_live_catalog").select(CATALOG_COLUMNS);
}

function displayProperties(rows: LiveProperty[], people?: number): PropertyWithPhotos[] {
  return rows.flatMap(row => {
    const photos = row.photos.filter(isCatalogPhotoId).map(id => `/api/catalogo/fotos/${id}`);
    if (!photos.length) return [];
    return [{
      ...row,
      price: people === 2 && row.price_couple != null ? row.price_couple : row.price,
      photos,
    }];
  });
}

async function readLiveCatalog(): Promise<LiveProperty[]> {
  if (process.env.CATALOG_REVIEW_WITHOUT_MEDIA === "1") return [];
  const rows: LiveProperty[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await catalogue().order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error("Catálogo temporariamente indisponível.");
    rows.push(...(data as LiveProperty[]));
    if (data.length < PAGE_SIZE) return rows;
  }
}

export async function getFeaturedProperties(limit = 6): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return previewProperties.slice(0, limit);
  return displayProperties(filterCatalog(await readLiveCatalog(), {}).filter(p => p.featured)).slice(0, limit);
}

export async function getNewProperties(limit = 6): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return previewProperties.slice(0, limit);
  const rows = await readLiveCatalog();
  rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return displayProperties(rows).slice(0, limit);
}

export async function getProperties(filters: PropertyFilters = {}, limit = 24): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return getPreviewProperties(filters, limit);
  return displayProperties(filterCatalog(await readLiveCatalog(), filters), filters.people).slice(0, limit);
}

export async function getPropertyById(id: string): Promise<PropertyWithPhotos | null> {
  if (isVisualPreview) return previewProperties.find(p => p.id === id) ?? null;
  if (process.env.CATALOG_REVIEW_WITHOUT_MEDIA === "1") return null;
  const { data, error } = await catalogue().eq("id", id).maybeSingle();
  if (error) throw new Error("Catálogo temporariamente indisponível.");
  return data ? displayProperties([data as LiveProperty])[0] ?? null : null;
}

export async function getAvailableSearchOptions(): Promise<{ types: string[]; regions: string[] }> {
  if (isVisualPreview) return {
    types: [...new Set([...catalogTypes, ...previewProperties.map(row => row.type)])],
    regions: [...new Set(previewProperties.map(row => row.region).filter((v): v is string => !!v))].sort(),
  };
  const regions = new Set<string>();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("search_inventory_public")
      .select("region").in("state", ["immediate", "dated"]).order("id")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error("Catálogo temporariamente indisponível.");
    data.forEach(row => { if (row.region) regions.add(row.region); });
    if (data.length < PAGE_SIZE) return { types: catalogTypes, regions: [...regions].sort() };
  }
}

export async function getAvailableTypes() {
  return (await getAvailableSearchOptions()).types;
}

export async function getAvailableRegions() {
  return (await getAvailableSearchOptions()).regions;
}

export async function getSimilarProperties(
  reference: Pick<PropertyPublic, "region" | "type" | "price" | "id">, limit = 4,
): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return previewProperties.filter(p => p.id !== reference.id && (p.region === reference.region || p.type === reference.type)).slice(0, limit);
  const rows = await readLiveCatalog();
  return displayProperties(rows.filter(p => p.id !== reference.id && p.type === reference.type &&
    (!reference.region || p.region === reference.region))).slice(0, limit);
}
