import { getTranslator } from "@/lib/i18n-server";

export default async function FullSearchLink() {
  const t = await getTranslator();
  return (
    <a href="https://andre-mendes-rooms-busca-privada.shimmeringislet17.chatgpt.site/"
       className="inline-flex min-h-11 items-center rounded-full border border-route-gold px-4 py-2 font-semibold text-route-gold">
      {t("Abrir buscador completo, incluindo imóveis sem fotos")}
    </a>
  );
}
