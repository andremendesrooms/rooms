"use client";

import { useTranslation } from "./LanguageProvider";

export default function SearchSort({ sort }: { sort?: "lowest" | "highest" }) {
  const t = useTranslation();
  return (
    <label className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
      {t("Ordenar por")}
      <select key={sort} name="sort" form="property-filters" defaultValue={sort ?? ""} className="field bg-white"
        onChange={event => event.currentTarget.form?.requestSubmit()}>
        <option value="">{t("Disponibilidade")}</option>
        <option value="lowest">{t("Menor preço")}</option>
        <option value="highest">{t("Maior preço")}</option>
      </select>
    </label>
  );
}
