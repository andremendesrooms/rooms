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
    occupancy?: string;
    people?: string;
    housingQuery?: string;
    minPrice?: string;
    sort?: string;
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
      action="/imoveis"
      method="get"
      className="mb-6 grid grid-cols-2 gap-2 rounded-xl border border-black/5 bg-white p-3 sm:grid-cols-3 lg:grid-cols-5"
    >
      <label htmlFor="filter-near" className="col-span-2 block text-xs font-semibold text-ink sm:col-span-3 lg:col-span-5">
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

      <input type="search" name="housingQuery" maxLength={80}
        aria-label={t("Escreva aqui o que você procura")}
        placeholder={t("Ex.: casa ou flat de 3 quartos")}
        defaultValue={current.housingQuery ?? ""} className="field" />
      <select name="people" aria-label={t("Número de pessoas")}
        defaultValue={current.people ?? ""} className="field">
        <option value="">{t("Qualquer número de pessoas")}</option>
        {Array.from({ length: 8 }, (_, index) => index + 1).map(count => (
          <option key={count} value={count}>{count} {t(count === 1 ? "pessoa" : "pessoas")}</option>
        ))}
      </select>
      <select name="sort" aria-label={t("Ordenar por")} defaultValue={current.sort ?? ""} className="field">
        <option value="">{t("Disponibilidade")}</option>
        <option value="lowest">{t("Menor preço")}</option>
        <option value="highest">{t("Maior preço")}</option>
      </select>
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
      <a className="self-center text-sm underline" href="/imoveis">{t("Limpar filtros")}</a>
      <button
        type="submit"
        className="col-span-2 rounded-lg bg-ink px-4 py-2 font-medium text-paper transition hover:bg-ink/90 sm:col-span-1"
      >
        {t("Filtrar")}
      </button>
    </form>
  );
}
