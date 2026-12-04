"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "./LanguageProvider";
import { formatPrice } from "@/lib/format";
import type { PropertyWithPhotos } from "@/lib/types";

type Listing = Pick<PropertyWithPhotos, "id" | "type" | "area" | "region" | "price" |
  "price_frequency" | "capacity" | "bedrooms" | "bills_included" | "available_from">;

const Selection = createContext<{ ids: string[]; toggle: (id: string) => void } | null>(null);

export function CompareProperty({ id }: { id: string }) {
  const t = useTranslation();
  const selection = useContext(Selection);
  if (!selection) return null;
  return (
    <label className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-lg border border-emerald-900/20 text-sm font-semibold text-emerald-950">
      <input type="checkbox" checked={selection.ids.includes(id)} onChange={() => selection.toggle(id)} />
      {t("Selecionar para comparar")}
    </label>
  );
}

export default function PropertyComparison({ listings, children }: { listings: Listing[]; children: ReactNode }) {
  const t = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  const selected = listings.filter(listing => ids.includes(listing.id));
  const fields = [
    ["Região", (l: Listing) => l.area || l.region],
    ["Preço", (l: Listing) => formatPrice(l.price, l.price_frequency, t)],
    ["Número de pessoas", (l: Listing) => l.capacity],
    ["Quartos", (l: Listing) => l.bedrooms],
    ["Contas inclusas", (l: Listing) => l.bills_included == null ? null : t(l.bills_included ? "Sim" : "Não")],
    ["Disponibilidade", (l: Listing) => l.available_from?.split("-").reverse().join("/")],
  ] as const;
  return (
    <Selection.Provider value={{ ids, toggle: (id) => setIds(current => current.includes(id)
      ? current.filter(value => value !== id) : [...current, id]) }}>
      {selected.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" disabled={selected.length < 2} onClick={() => dialog.current?.showModal()}
            className="rounded-lg bg-emerald-900 px-4 py-2 text-white disabled:opacity-60">
            {t("Comparar imóveis")} ({selected.length})
          </button>
          <button type="button" className="px-2 underline" onClick={() => setIds([])}>{t("Limpar seleção")}</button>
        </div>
      )}
      {children}
      <dialog ref={dialog} aria-label={t("Comparar imóveis")}
        className="m-auto w-[min(94vw,65rem)] rounded-xl bg-white p-5 backdrop:bg-black/60">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold">{t("Comparar imóveis")}</h2>
          <button type="button" className="min-h-11 underline" onClick={() => dialog.current?.close()}>{t("Fechar comparação")}</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr><td />{selected.map(item => (
              <th key={item.id} scope="col" className="min-w-32 px-3 py-2">
                <a className="underline" href={`/property/${item.id}`}>{item.type} · {item.area || item.region}</a>
              </th>
            ))}</tr></thead>
            <tbody>{fields.map(([label, value]) => (
              <tr key={label} className="border-t border-emerald-900/10">
                <th scope="row" className="p-2">{t(label)}</th>
                {selected.map(item => <td key={item.id} className="px-3 py-2">{value(item) ?? "—"}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </dialog>
    </Selection.Provider>
  );
}
