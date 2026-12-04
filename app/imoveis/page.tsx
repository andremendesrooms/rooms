import { groupSharedRooms } from "@/lib/shared-rooms";
import PropertyComparison from "@/components/PropertyComparison";
import SearchSort from "@/components/SearchSort";
import FullSearchLink from "@/components/FullSearchLink";
import { parseHousing } from "@/lib/catalog-search";
import { getTranslator } from "@/lib/i18n-server";

import FilterBar from "@/components/FilterBar";
import PropertyGrid from "@/components/PropertyGrid";
import NearbyPropertyGrid from "@/components/NearbyPropertyGrid";
import TrackSearch from "@/components/TrackSearch";
import {
  getAvailableSearchOptions,
  getProperties,
} from "@/lib/queries";
import { parsePropertyFilters } from "@/lib/filters";
import { resolveLondonLocation, resolvePropertyPostcodes } from "@/lib/nearby-service";
import { selectAreaAlternatives } from "@/lib/nearby";
import type { AreaSearchResult } from "@/lib/nearby";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{
    type?: string;
    sharedRooms?: string;
    occupancy?: string;
    people?: string;
    housingQuery?: string;
    minPrice?: string;
    sort?: string;
    region?: string;
    near?: string;
    maxPrice?: string;
    priceFrequency?: string;
    availableFrom?: string;
    minBedrooms?: string;
    billsIncluded?: string;
    noDocumentation?: string;
  }>;
}

export default async function ImoveisPage({ searchParams }: PageProps) {
  const t = await getTranslator();
  const params = await searchParams;
  const near = typeof params.near === "string" && params.near.length <= 80
    ? params.near.trim() : "";
  const filters = parsePropertyFilters(params);

  const filterError = !parseHousing(filters.housingQuery)
    ? "Digite quarto, casa, flat ou uma quantidade de 1 a 5 quartos."
    : filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice
      ? "O preço mínimo precisa ser menor ou igual ao máximo."
      : "";
  let unavailable = false;
  const [options, properties] = await Promise.all([
    getAvailableSearchOptions(),
    getProperties(filters, Number.MAX_SAFE_INTEGER),
  ]).catch(() => {
    unavailable = true;
    return [
      { types: [], regions: [] },
      [] as import("@/lib/types").PropertyWithPhotos[],
    ] as [{ types: string[]; regions: string[] }, import("@/lib/types").PropertyWithPhotos[]];
  });
  const { types, regions } = options;

  const groups = filters.sharedRooms ? groupSharedRooms(properties, filters.sharedRooms) : [];
  const locationCandidates = filters.sharedRooms ? groups.map(group => group.rooms[0]) : properties;

  let result: AreaSearchResult = {
    kind: "empty", entries: [], radiusKm: null, located: 0,
  };

  if (!unavailable && !filterError && near && locationCandidates.length) {
    const location = await resolveLondonLocation(near);
    const coordinates = location
      ? await resolvePropertyPostcodes(locationCandidates.map(p => p.postcode))
      : new Map();
    result = selectAreaAlternatives(
      locationCandidates, near, location?.point ?? null, coordinates, 12,
    );
  }

  const groupsByRoom = new Map(groups.map(group => [group.rooms[0].id, group]));
  const visibleGroups = near ? result.entries.map(entry => groupsByRoom.get(entry.property.id)!) : groups;
  const resultCount = filters.sharedRooms ? visibleGroups.length : near ? result.entries.length : properties.length;

  return (
    <div className="bg-[#f2f7f4]">
      <div className="mx-auto max-w-[100rem] px-4 pb-12 pt-5 sm:px-6 lg:px-8">
        <header className="mb-7 rounded-3xl border border-emerald-900/10 bg-gradient-to-br from-[#e6f1ea] to-[#d9eee4] px-6 py-10 sm:px-12 sm:py-14">
          <h1 className="text-4xl font-bold tracking-tight text-emerald-950 sm:text-6xl">
            {t("Busca de imóveis")}
          </h1>
          <p className="mt-4 max-w-2xl text-base text-emerald-950/85 sm:text-lg">
            {t("Encontre imóveis em Londres e veja as fotos de cada anúncio.")}
          </p>
        </header>
        <div className="grid items-start gap-6 md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)]">
          <aside aria-label={t("Filtros")}>
            <FilterBar types={types} regions={regions} current={params} />
          </aside>
          <section aria-labelledby="property-results" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="property-results" className="text-2xl font-bold tracking-tight text-emerald-950 sm:text-3xl">
                  {t(filters.sharedRooms ? "Casas com quartos disponíveis" : "Imóveis encontrados")}
                </h2>
                {!unavailable && !filterError && (
                  <p role="status" className="mt-1 text-sm text-emerald-950/85">
                    {t(filters.sharedRooms
                      ? resultCount === 1 ? "{count} casa encontrada" : "{count} casas encontradas"
                      : resultCount === 1 ? "{count} imóvel encontrado" : "{count} imóveis encontrados")
                      .replace("{count}", String(resultCount))}
                  </p>
                )}
              </div>
              <SearchSort sort={filters.sort} />
            </div>
              {filterError && <p className="mb-4 text-red-800" role="alert">{t(filterError)}</p>}
              {near && !unavailable && !filterError && (
                <section className="mb-6 rounded-2xl border border-orange-200 bg-orange-50 p-4"
                  aria-live="polite">
                  <h2 className="text-lg font-semibold text-ink">
                    {result.kind === "exact"
                      ? <>{t("Encontramos imóveis na região solicitada:")} {near}</>
                      : result.kind === "nearby"
                        ? <>{t("Não encontramos imóveis no local solicitado:")} {near}</>
                        : result.kind === "distant"
                          ? <>{t("Não encontramos imóveis próximos de")} {near}</>
                          : result.kind === "text"
                            ? <>{t("Encontramos correspondências para")} {near}</>
                            : <>{t("Nenhum imóvel encontrado para")} {near}</>}
                  </h2>
                  <p className="mt-1 text-sm text-slate-soft">
                    {result.kind === "nearby"
                      ? <>{t("Estas são as opções reais disponíveis nos arredores, até")} {result.radiusKm} {t("km em linha reta. Veja o trajeto de transporte público no Google Maps.")}</>
                      : result.kind === "exact"
                        ? t("Estas opções correspondem ao local que você procurou.")
                        : result.kind === "distant"
                          ? t("Não temos opções nos arredores imediatos. Veja os imóveis mais próximos do catálogo, mesmo que sejam mais distantes.")
                          : result.kind === "text"
                            ? t("A estação ou região não pôde ser localizada no mapa. Estas são correspondências pelo nome, sem distância confirmada.")
                            : t("Não encontramos opções que atendam aos filtros ou não foi possível localizar a região. Tente informar uma estação ou postcode completo.")}
                  </p>
                  <p className="mt-2 text-xs text-slate-soft">
                    {t("A busca considera apenas anúncios disponíveis que atendem aos demais filtros.")}
                  </p>
                </section>
              )}

              {filterError ? null : unavailable ? (
                <p role="status">
                  {t(
                    "Catálogo temporariamente indisponível. Você pode enviar suas preferências pelo WhatsApp.",
                  )}
                </p>
              ) : filters.sharedRooms ? (
                visibleGroups.length ? (
                  <div className="grid gap-5">
                    {visibleGroups.map(({ rooms, availableFrom }) => (
                      <section key={rooms[0].id} className="rounded-2xl border border-emerald-900/15 bg-white p-4 sm:p-5">
                        <h3 className="text-xl font-bold text-emerald-950">
                          {t(filters.sharedRooms === 2 ? "2 quartos na mesma casa" : "3 quartos na mesma casa")}
                          {rooms[0].area ? ` · ${rooms[0].area}` : ""}
                        </h3>
                        <p className="mb-4 mt-1 text-sm text-slate-soft">
                          {t("Entrada para todos a partir de {date}").replace("{date}", availableFrom.split("-").reverse().join("/"))}
                        </p>
                        <PropertyGrid properties={rooms} />
                      </section>
                    ))}
                  </div>
                ) : <p role="status">{t("Nenhuma casa tem essa quantidade de quartos disponíveis para os filtros escolhidos.")}</p>
              ) : (
                <PropertyComparison key={JSON.stringify(filters) + near} listings={
                  (near ? result.entries.map(entry => entry.property) : properties).map(({
                    id, type, area, region, price, price_frequency, capacity, bedrooms, bills_included, available_from,
                  }) => ({ id, type, area, region, price, price_frequency, capacity, bedrooms, bills_included, available_from }))
                }>
                  {near ? <NearbyPropertyGrid entries={result.entries} near={near} /> : <PropertyGrid properties={properties} />}
                </PropertyComparison>
              )}

              {!unavailable && !filterError && (
                <TrackSearch filters={{ ...filters, near: near || undefined }}
                  resultCount={resultCount} />
              )}
            <div className="mt-6"><FullSearchLink /></div>
          </section>
        </div>
      </div>
    </div>
  );
}
