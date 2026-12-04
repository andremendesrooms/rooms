import { getTranslator } from "@/lib/i18n-server";
import { catalogTypeLabels } from "@/lib/catalog-search";
const OCCUPANCY_LABELS: Record<string, string> = {
  single: "Single",
  couple: "Casal",
  family: "Família",
};

export default async function FilterBar({
  types,
  regions,
  current,
}: {
  types: string[];
  regions: string[];
  current: {
    type?: string;
    sharedRooms?: string;
    occupancy?: string;
    people?: string;
    housingQuery?: string;
    minPrice?: string;
    region?: string;
    maxPrice?: string;
    priceFrequency?: string;
    availableFrom?: string;
    near?: string;
    minBedrooms?: string;
    billsIncluded?: string;
    noDocumentation?: string;
  };
}) {
  const t = await getTranslator();
  return (
    <form
      id="property-filters"
      action="/imoveis"
      method="get"
      className="grid min-w-0 gap-4 rounded-2xl border border-emerald-950/10 bg-white p-5 [&_.field]:mt-2 [&_.field]:w-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-950/10 pb-4">
        <h2 className="text-lg font-semibold">{t("Filtros")}</h2>
        <a className="text-sm font-semibold text-route-green underline" href="/imoveis">{t("Limpar filtros")}</a>
      </div>
      <label htmlFor="filter-near" className="block text-sm font-semibold text-ink">
        {t("Perto de qual estação, região ou postcode?")}
        <input id="filter-near" type="search" name="near"
          maxLength={80} autoComplete="off"
          defaultValue={current.near ?? ""}
          placeholder={t("Ex.: London Bridge, Brixton ou SW16")}
          className="field mt-2 w-full"
        />
        <span className="mt-1 block text-xs font-normal text-slate-soft">
          {t("Proximidade geográfica; compare o tempo de transporte público no Google Maps.")}
        </span>
      </label>
      <label className="text-sm font-semibold">
        {t("Quartos na mesma casa")}
        <select name="sharedRooms" defaultValue={current.sharedRooms ?? ""} className="field">
          <option value="">{t("Qualquer imóvel")}</option>
          <option value="2">{t("2 quartos na mesma casa")}</option>
          <option value="3">{t("3 quartos na mesma casa")}</option>
        </select>
        <span className="mt-1 block text-xs font-normal text-slate-soft">
          {t("O preço e a ocupação dos filtros valem por quarto.")}
        </span>
      </label>
      <label className="text-sm font-semibold">{t("Região")}
      <select
        aria-label={t("Região")}
        name="region"
        defaultValue={current.region ?? ""}
        className="field"
      >
        <option value="">{t("Todas as regiões")}</option>
        {regions.map((region) => (
          <option key={region} value={region}>
            {region}
          </option>
        ))}
      </select>
      </label>
      <label className="text-sm font-semibold">{t("Tipo de imóvel")}
      <select
        aria-label={t("Tipo de imóvel")}
        name="type"
        defaultValue={current.type ?? ""}
        className="field"
      >
        <option value="">{t("Todos os tipos")}</option>
        {types.map((type) => (
          <option key={type} value={type}>
            {t(catalogTypeLabels[type] ?? type)}
          </option>
        ))}
      </select>
      </label>
      <label className="text-sm font-semibold">{t("Escreva aqui o que você procura")}
      <input type="search" name="housingQuery" maxLength={80}
        aria-label={t("Escreva aqui o que você procura")}
        placeholder={t("Ex.: casa ou flat de 3 quartos")}
        defaultValue={current.housingQuery ?? ""} className="field" />
      </label>
      <label className="text-sm font-semibold">{t("Número de pessoas")}
      <select name="people" aria-label={t("Número de pessoas")}
        defaultValue={current.people ?? ""} className="field">
        <option value="">{t("Qualquer número de pessoas")}</option>
        {Array.from({ length: 8 }, (_, index) => index + 1).map(count => (
          <option key={count} value={count}>{count} {t(count === 1 ? "pessoa" : "pessoas")}</option>
        ))}
      </select>
      </label>
      <label className="text-sm font-semibold">{t("Ocupação")}
      <select
        aria-label={t("Ocupação")}
        name="occupancy"
        defaultValue={current.occupancy ?? ""}
        className="field"
      >
        <option value="">{t("Qualquer ocupação")}</option>
        {Object.entries(OCCUPANCY_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {t(label)}
          </option>
        ))}
      </select>
      </label>
      <input type="number" name="minPrice" min={0} step="0.01"
        aria-label={t("Preço mínimo (£)")} placeholder={t("Preço mínimo (£)")}
        defaultValue={current.minPrice ?? ""} className="field" />

      <label className="sr-only" htmlFor="maxPrice">
        {t("Preço máximo (£)")}
      </label>
      <input
        id="maxPrice"
        type="number"
        name="maxPrice"
        placeholder={t("Preço máximo (£)")}
        aria-label={t("Preço máximo (£)")}
        defaultValue={current.maxPrice ?? ""}
        min={0}
        step="0.01"
        className="field"
      />

      <input
        aria-label={t("Disponível até")}
        type="date"
        name="availableFrom"
        defaultValue={current.availableFrom ?? ""}
        className="field"
      />

      <select
        name="priceFrequency"
        aria-label={t("Período")}
        defaultValue={current.priceFrequency ?? "week"}
        className="field"
      >
        <option value="week">{t("Por semana")}</option>
        <option value="month">{t("Por mês")}</option>
      </select>
      <select name="minBedrooms" aria-label={t("Quantidade mínima de quartos")}
        defaultValue={current.minBedrooms ?? ""} className="field">
        <option value="">{t("Quantidade de quartos")}</option>
        {[1, 2, 3, 4, 5, 6].map((value) => (
          <option key={value} value={value}>{value}+ {t("quartos")}</option>
        ))}
      </select>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="billsIncluded" value="1" defaultChecked={current.billsIncluded === "1"} className="h-4 w-4 accent-orange-600" />
        {t("Contas inclusas")}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
        <input type="checkbox" name="noDocumentation" value="1" defaultChecked={current.noDocumentation === "1"} className="h-4 w-4 accent-orange-600" />
        {t("Sem burocracia")}
      </label>
      <button
        type="submit"
        className="min-h-11 rounded-lg bg-emerald-900 px-4 py-2 font-semibold text-white transition hover:bg-emerald-800"
      >
        {t("Filtrar")}
      </button>
    </form>
  );
}
