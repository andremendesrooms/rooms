export const businessWhatsAppUrl = "https://wa.me/447955899832";

export function makeWhatsAppLink({ criteria, count, options, selected, nearbyCount = 0, nearbyOptions = [] }) {
  const message = ["Olá, André! Usei o buscador do André Mendes Rooms e gostaria de ajuda com a minha busca."];
  if (criteria.length) {
    message.push("", "Minha busca", ...criteria.map(([label, value]) => label + ": " + value));
  }
  message.push("", count === 1 ? "Resultado: 1 opção encontrada." : "Resultado: " + count + " opções encontradas.");
  if (nearbyCount) {
    message.push("Na região procurada: " + (count - nearbyCount) + " · Nas proximidades: " + nearbyCount);
  }
  if (options.length) {
    const heading = selected ? "Imóveis que selecionei" : nearbyCount ? "Na região procurada" : "Primeiras opções da lista";
    message.push("", heading, ...options.map((option) => "• " + option));
  }
  if (nearbyOptions.length) {
    message.push("", "Opções nas proximidades", ...nearbyOptions.map((option) => "• " + option));
  }
  return businessWhatsAppUrl + "?text=" + encodeURIComponent(message.join("\n"));
}
