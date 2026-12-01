import { supabase } from "./supabase";
import { isVisualPreview, getPreviewProperties, previewProperties } from "./preview-catalog";
const PUBLIC_PROPERTY_COLUMNS = "id,type,subtype,title,price,price_frequency,bedrooms,bathrooms,occupancy,postcode,region,london_zone,nearest_station,available_from,minimum_stay,move_in_conditions,deposit,bills_included,furnished,garden,balcony,parking,gym,concierge,lift,description,featured,status,created_at,updated_at";
function publicCatalog() {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
    throw new Error("Catálogo não configurado.");
  return supabase.from("properties_public");
}
import type {
  PropertyPublic,
  PropertyPhoto,
  PropertyFilters,
  PropertyWithPhotos,
} from "./types";
import { isTrustedPropertyPhotoUrl } from "./photo-url";

// Opções consistentes em toda a jornada, mesmo com o catálogo público vazio.
// Cada fonte mantém seu tipo original; apenas o filtro de UI é normalizado.
const STANDARD_TYPES = ["Single Room", "Double Room", "En-suite", "Studio", "Flat", "House"];
function aliasesForType(type: string): string[] {
  switch (type) {
    case "Single Room": return ["Single Room", "Single", "Quarto individual"];
    case "Double Room": return ["Double Room", "Double", "Quarto casal"];
    case "En-suite": return ["En-suite", "Suíte", "Suite", "Ensuite"];
    case "Flat": return ["Flat", "Apartamento"];
    case "House": return ["House", "Casa"];
    default: return [type];
  }
}
function canonicalType(type: string): string {
  for (const standard of STANDARD_TYPES) {
    if (aliasesForType(standard).some(alias => alias.toLowerCase() === type.toLowerCase()))
      return standard;
  }
  return type;
}

function formatBudgetForQuery(value: number): string {
  return (Math.ceil(value * 1000000) / 1000000).toString();
}

// ----------------------------------------------------------------------------
// REGRA DE OURO: todo acesso a imóvel neste arquivo lê de `properties_public`,
// nunca de `properties`. A view deve garantir status='available', hidden=false
// e validation_status='ok'. status também é filtrado aqui. hidden e
// validation_status não são colunas públicas: o contrato da view/RLS
// precisa ser verificado no ambiente de homologação antes do lançamento.
// ----------------------------------------------------------------------------

async function attachPhotos<T extends PropertyPublic>(
  properties: T[],
): Promise<(T & { photos: string[] })[]> {
  if (properties.length === 0) return [];

  const ids = properties.map((p) => p.id);
  const { data: photos, error } = await supabase
    .from("property_photos")
    .select("property_id, url, sort_order")
    .in("property_id", ids)
    .order("sort_order", { ascending: true });

  if (error) {
    console.error("[queries] erro ao buscar fotos:", error.message);
  }

  const photosByProperty = new Map<string, string[]>();
  for (const photo of (photos ?? []) as Pick<
    PropertyPhoto,
    "property_id" | "url" | "sort_order"
  >[]) {
    const list = photosByProperty.get(photo.property_id) ?? [];
    if (isTrustedPropertyPhotoUrl(photo.url)) list.push(photo.url);
    photosByProperty.set(photo.property_id, list);
  }

  return properties.map((p) => ({
    ...p,
    photos: photosByProperty.get(p.id) ?? [],
  }));
}

export async function getFeaturedProperties(
  limit = 6,
): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return previewProperties.slice(0, limit);
  const { data, error } = await publicCatalog()
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq("status", "available")
    .eq("featured", true)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[queries] erro ao buscar destaques:", error.message);
    throw new Error("Catálogo temporariamente indisponível.");
  }
  return attachPhotos((data ?? []) as PropertyPublic[]);
}

export async function getNewProperties(
  limit = 6,
): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return previewProperties.slice(0, limit);
  const { data, error } = await publicCatalog()
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq("status", "available")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[queries] erro ao buscar novidades:", error.message);
    throw new Error("Catálogo temporariamente indisponível.");
  }
  return attachPhotos((data ?? []) as PropertyPublic[]);
}

export async function getProperties(
  filters: PropertyFilters = {},
  limit = 24,
): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return getPreviewProperties(filters, limit);
  let query = publicCatalog()
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq("status", "available");

  if (filters.type) query = query.in("type", aliasesForType(filters.type));
  if (filters.occupancy) query = query.eq("occupancy", filters.occupancy);
  if (filters.region) query = query.eq("region", filters.region);
  // Compare orçamentos na mesma unidade: mensal = semanal * 52 / 12.
  // Nunca descartar flats mensais porque o usuário escolheu preço semanal.
  if (
    filters.maxPrice != null &&
    Number.isFinite(filters.maxPrice) &&
    filters.maxPrice >= 0
  ) {
    const monthly = filters.priceFrequency === "month"
      ? filters.maxPrice : filters.maxPrice * 52 / 12;
    const weekly = filters.priceFrequency === "month"
      ? filters.maxPrice * 12 / 52 : filters.maxPrice;
    query = query.or(
      `and(price_frequency.eq.week,price.lte.${formatBudgetForQuery(weekly)}),` +
      `and(price_frequency.eq.month,price.lte.${formatBudgetForQuery(monthly)})`,
    );
  }
  if (filters.minBedrooms) query = query.gte("bedrooms", filters.minBedrooms);
  if (filters.billsIncluded) query = query.eq("bills_included", true);
  // Sem documentação só inclui anúncios explicitamente identificados assim.
  // Dados omissos não podem ser apresentados como "sem burocracia".
  if (filters.noDocumentation) query = query.or(
    "move_in_conditions.ilike.%sem burocracia%,move_in_conditions.ilike.%sem documentação%",
  );
  if (filters.availableFrom)
    query = query.lte("available_from", filters.availableFrom);

  const { data, error } = await query
    .order("featured", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("[queries] erro ao buscar imóveis:", error.message);
    throw new Error("Catálogo temporariamente indisponível.");
  }
  return attachPhotos((data ?? []) as PropertyPublic[]);
}

export async function getPropertyById(
  id: string,
): Promise<PropertyWithPhotos | null> {
  if (isVisualPreview) return previewProperties.find(p => p.id === id) ?? null;
  const { data, error } = await publicCatalog()
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq("status", "available")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("[queries] erro ao buscar imóvel:", error.message);
    throw new Error("Catálogo temporariamente indisponível.");
  }
  if (!data) return null;

  const [withPhotos] = await attachPhotos([data as PropertyPublic]);
  return withPhotos;
}

// Filtros dinâmicos: nascem do que existe de fato em `properties_public`,
// nunca de uma lista fixa no código. Se não houver Studio hoje, Studio não
// aparece; se surgir amanhã, aparece sozinho na próxima visita.
// A home e o catálogo consultam os dois conjuntos de filtros de uma só vez.
// Esta função não usa cache persistente: disponibilidade e visibilidade são
// recalculadas em cada navegação e nunca ficam congeladas em uma CDN.
export async function getAvailableSearchOptions(): Promise<{
  types: string[];
  regions: string[];
}> {
  if (isVisualPreview) return {
    types: Array.from(new Set([
      ...STANDARD_TYPES,
      ...previewProperties.map(p => canonicalType(p.type)),
    ])).sort(),
    regions: [...new Set(previewProperties.map(p => p.region).filter((v): v is string => !!v))].sort(),
  };
  const { data, error } = await publicCatalog()
    .select("type,region")
    .eq("status", "available");
  if (error) throw new Error("Catálogo temporariamente indisponível.");
  const rows = data ?? [];
  return {
    types: Array.from(new Set([
      ...STANDARD_TYPES,
      ...rows.map(row => canonicalType(row.type)),
    ])).sort(),
    regions: Array.from(new Set(
      rows.map(row => row.region)
        .filter((region): region is string => Boolean(region)),
    )).sort(),
  };
}

export async function getAvailableTypes(): Promise<string[]> {
  if (isVisualPreview) return [...new Set(previewProperties.map(p => p.type))].sort();
  const { data, error } = await publicCatalog()
    .select("type")
    .eq("status", "available");
  if (error) throw new Error("Catálogo temporariamente indisponível.");
  if (!data) return [];
  return Array.from(new Set(data.map((row) => row.type))).sort();
}

export async function getAvailableRegions(): Promise<string[]> {
  if (isVisualPreview) return [...new Set(previewProperties.map(p => p.region).filter((v): v is string => !!v))].sort();
  const { data, error } = await publicCatalog()
    .select("region")
    .eq("status", "available");
  if (error) throw new Error("Catálogo temporariamente indisponível.");
  if (!data) return [];
  return Array.from(
    new Set(
      data
        .map((row) => row.region)
        .filter((region): region is string => Boolean(region)),
    ),
  ).sort();
}

// Sugestões quando um imóvel não está mais disponível: mesma região, tipo
// semelhante. Não promete equivalência de preço.
//
// LIMITAÇÃO CONHECIDA: como `properties_public` só contém imóveis
// `status='available'`, um imóvel alugado desaparece inteiramente da view —
// não há como recuperar sua região/tipo depois disso sem ler a tabela
// privada (que o anon não pode). Por isso esta função só é útil quando já
// temos os dados do imóvel de referência em mãos (ex. "imóveis parecidos"
// numa página que carregou com sucesso), não para o caso de um ID que sumiu.
// Para esse segundo caso, a página usa um fallback genérico (getNewProperties).
export async function getSimilarProperties(
  reference: Pick<PropertyPublic, "region" | "type" | "price" | "id">,
  limit = 4,
): Promise<PropertyWithPhotos[]> {
  if (isVisualPreview) return previewProperties.filter(p => p.id !== reference.id && (p.region === reference.region || p.type === reference.type)).slice(0, limit);
  let query = publicCatalog()
    .select(PUBLIC_PROPERTY_COLUMNS)
    .eq("status", "available")
    .neq("id", reference.id);

  if (reference.region) query = query.eq("region", reference.region);
  if (reference.type) query = query.eq("type", reference.type);

  const { data, error } = await query.limit(limit);
  if (error) {
    console.error(
      "[queries] erro ao buscar imóveis semelhantes:",
      error.message,
    );
    throw new Error("Catálogo temporariamente indisponível.");
  }
  return attachPhotos((data ?? []) as PropertyPublic[]);
}
