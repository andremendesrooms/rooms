import { loadSearchInventory } from "./supabase.js";
import { businessWhatsAppUrl, makeWhatsAppLink } from "./contact.js";
import { convertedPrice, exceedsReservationWindow, getFilterError, housingQueryError, nativePrice, searchListings } from "./search.js";
import { hasAnalyticsConsent, initializePrivacyControls, priceBand, trackAnalytics } from "./privacy.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#filters");
const fields = form.elements;
const resultsSection = $(".results");
const grid = $("#listing-grid");
const nearbyGrid = $("#nearby-grid");
const count = $("#results-count");
const sort = $("#sort");
const more = $("#more");
const moreNearby = $("#more-nearby");
const comparison = $("#comparison");
const compareBar = $("#compare-bar");
const openComparison = $("#open-comparison");
const selection = new Set();
const pageSize = 18;
const nearbyPageSize = 6;
const comparisonLimit = 3;
const dateInLondon = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", dateStyle: "short" });
const lastUpdateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "Europe/London", dateStyle: "short",
});
let asOf = dateInLondon.format(new Date());
let listings = [];
let catalogAvailable = false;
let lastUpdate = null;
let lastRevision = null;
let refreshing = false;
let hasSearched = false;
const listingById = new Map(listings.map((listing) => [listing.id, listing]));
const formatCurrency = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const formatDate = (date) => date.split("-").reverse().join("/");
const currency = (value) => formatCurrency.format(value);
const periods = { week: "semana", month: "mês" };
const kindLabels = {
  quarto: "Quarto",
  suite: "Suíte",
  studio: "Studio",
  "bedrooms-1": "Flat de 1 quarto",
  "bedrooms-2": "Casa / flat de 2 quartos",
  "bedrooms-3": "Casa / flat de 3 quartos",
  "bedrooms-4": "Casa / flat de 4 quartos",
  "bedrooms-5": "Casa / flat de 5 quartos",
  outro: "Outro imóvel residencial",
};
let appliedFilters = readFilters();
let results = [];
let nearbyResults = [];
let visibleCount = pageSize;
let visibleNearbyCount = nearbyPageSize;

function readFilters() {
  const toNumber = (input) => input.value === "" ? null : input.valueAsNumber;
  return {
    location: fields.location.value,
    region: fields.region.value,
    kind: fields.kind.value,
    housingQuery: fields.housingQuery.value.trim(),
    people: Number(fields.people.value),
    period: fields.period.value,
    minimum: toNumber(fields.minimum),
    maximum: toNumber(fields.maximum),
    moveIn: fields.moveIn.value,
    noDocuments: fields.noDocuments.checked,
    billsIncluded: fields.billsIncluded.checked,
    invalidBudget: !fields.minimum.validity.valid || !fields.maximum.validity.valid,
    invalidDate: !fields.moveIn.validity.valid,
  };
}

function addOption(select, title, value) {
  select.add(new Option(title, value));
}

function personCount(value) {
  return value === 1 ? "1 pessoa" : value + " pessoas";
}

function occupancy(listing) {
  if (listing.occupancyLabel) return listing.occupancyLabel;
  if (listing.adultsOnly && listing.capacity) {
    return listing.capacity === 1 ? "1 adulto" : "Até " + listing.capacity + " adultos";
  }
  const capacity = listing.capacity === 1 ? "1 pessoa"
    : listing.capacity ? "Até " + personCount(listing.capacity) : "Capacidade a confirmar";
  if (listing.adultsOnly) return capacity + " · somente adultos";
  if (listing.acceptsChildren === true) return capacity + " · aceita crianças";
  return capacity;
}

function documentationLabel(listing) {
  if (listing.requiredDocuments) {
    return ["DOCUMENTAÇÃO OBRIGATÓRIA", ...listing.requiredDocuments].join(" · ");
  }
  return listing.noDocumentsRequired ? "Sem burocracia (sem documentos)" : "A confirmar";
}

function updateReservationNotice() {
  const moveIn = fields.moveIn;
  const message = moveIn.validity.valid && exceedsReservationWindow(moveIn.value)
    ? "O prazo máximo para segurar um imóvel é de 7 dias."
    : "";
  const notice = $("#reservation-notice");
  if (notice.textContent !== message) notice.textContent = message;
}

function dateLabel(listing) {
  if (listing.state === "listed") return "Disponibilidade a confirmar";
  if (listing.state === "confirmed") return "Disponibilidade confirmada";
  if (listing.state === "immediate") return "Entrada imediata";
  if (listing.availableWindowStart && listing.availableFrom) {
    return "Entre " + formatDate(listing.availableWindowStart) + " e " + formatDate(listing.availableFrom);
  }
  return (listing.availableFrom <= asOf ? "Desde " : "A partir de ") + formatDate(listing.availableFrom);
}

function place(listing) {
  return [listing.area, listing.region].filter(Boolean).join(" · ");
}

function postcodeLabel(listing) {
  return listing.postcode ?? "Postcode a confirmar";
}

function title(listing) {
  if (!listing.unit) return listing.title;
  if (listing.unit.startsWith(listing.title)) return listing.unit;
  return listing.title + " · " + listing.unit;
}

function priceLabel(price) {
  const from = currency(price.low);
  if (price.low === price.high) return from;
  const to = currency(price.high);
  return from + (price.unconfirmed ? " ou " : "–") + to;
}

function advertisedPrice(listing) {
  const price = nativePrice(listing, appliedFilters.people);
  if (!price) return ["Sob consulta", ""];
  let detail = price.period === "unknown" ? "período a confirmar" : "por " + periods[price.period];
  if (price.unconfirmed) detail += " · valor a confirmar";
  if (price.byPeople) {
    const [onePerson, twoPeople] = listing.price.amounts.map(currency);
    return [onePerson + " / " + twoPeople, detail + " · 1 pessoa / 2 pessoas"];
  }
  return [priceLabel(price), detail];
}

function describeSearch(filters) {
  const { location, region, kind, housingQuery, people, minimum, maximum, period, moveIn,
    noDocuments, billsIncluded } = filters;
  let budget = "";
  if (minimum !== null && maximum !== null) budget = currency(minimum) + " a " + currency(maximum);
  else if (minimum !== null) budget = "A partir de " + currency(minimum);
  else if (maximum !== null) budget = "Até " + currency(maximum);
  return [
    location.trim() && ["Postcode ou bairro", location.trim()],
    region && ["Região", region],
    kind && ["Tipo", kindLabels[kind]],
    housingQuery && ["Casa, flat ou quartos", housingQuery],
    people && ["Ocupação", personCount(people)],
    budget && ["Orçamento", budget + " por " + periods[period]],
    moveIn && ["Entrada", formatDate(moveIn)],
    noDocuments && ["Documentação", "Sem burocracia (sem documentos)"],
    billsIncluded && ["Contas", "Inclusas"],
  ].filter(Boolean);
}

function refreshContact() {
  const criteria = describeSearch(appliedFilters);
  const selected = selection.size > 0;
  const panel = $("#contact-panel");
  panel.hidden = criteria.length === 0 && !selected;
  if (panel.hidden) return;
  const listingsToSend = selected ? [...selection].map((id) => listingById.get(id)) : results.slice(0, comparisonLimit);
  const describeOption = (listing) => [
    title(listing), postcodeLabel(listing), place(listing), advertisedPrice(listing).filter(Boolean).join(" "), dateLabel(listing),
  ].join(" · ");
  const link = makeWhatsAppLink({
    criteria,
    count: results.length + nearbyResults.length,
    options: listingsToSend.map(describeOption),
    nearbyCount: nearbyResults.length,
    nearbyOptions: selected ? [] : nearbyResults.slice(0, comparisonLimit).map(describeOption),
    selected,
  });
  const button = $("#send-results");
  button.href = link;
  button.textContent = selected ? "Enviar opções por WhatsApp" : "Enviar busca por WhatsApp";
  $("#contact-hint").textContent = selected
    ? "Envie sua busca e os imóveis selecionados ao André."
    : "Envie sua busca ao André para confirmar opções ou encontrar alternativas.";
  $("#send-comparison").href = link;
}

function makeCard(listing) {
  const card = $("#listing-card").content.firstElementChild.cloneNode(true);
  const status = card.querySelector(".status");
  const [amount, detail] = advertisedPrice(listing);
  card.querySelector(".postcode").textContent = postcodeLabel(listing);
  status.textContent = dateLabel(listing);
  status.dataset.state = listing.state;
  card.querySelector(".listing-title").textContent = title(listing);
  if (listing.requiredDocuments) {
    const notice = card.querySelector(".listing-documents");
    notice.textContent = documentationLabel(listing);
    notice.hidden = false;
  }
  const where = card.querySelector(".listing-location");
  where.textContent = place(listing);
  const noteText = [listing.locationNote, listing.listingNote].filter(Boolean).join(" · ");
  if (noteText) {
    const note = document.createElement("span");
    note.className = "location-note";
    note.textContent = noteText;
    where.append(note);
  }
  card.querySelector(".listing-price strong").textContent = amount;
  card.querySelector(".listing-price span").textContent = detail;
  card.querySelector(".listing-people").textContent = occupancy(listing);
  card.querySelector(".listing-bills").textContent = listing.bills;
  card.querySelector(".select-card").dataset.id = listing.id;
  return card;
}

function refreshSelection() {
  for (const button of resultsSection.querySelectorAll(".select-card")) {
    const selected = selection.has(button.dataset.id);
    button.setAttribute("aria-pressed", selected);
    button.disabled = !selected && selection.size === comparisonLimit;
    button.querySelector(".select-label").textContent = selected ? "Selecionado" : "Selecionar para comparar";
    button.closest(".listing-card").classList.toggle("selected", selected);
  }
  compareBar.hidden = selection.size === 0;
  document.body.classList.toggle("has-selection", selection.size > 0);
  $("#selection-count").textContent = selection.size === 1 ? "1 imóvel selecionado" : selection.size + " imóveis selecionados";
  openComparison.disabled = selection.size < 2;
  refreshContact();
}

function renderGroup(listingGrid, moreButton, matches, limit, append = false) {
  const previouslyVisible = append ? listingGrid.children.length : 0;
  const cards = matches.slice(previouslyVisible, limit).map(makeCard);
  if (append) {
    listingGrid.append(...cards);
    cards[0]?.querySelector(".select-card").focus({ preventScroll: true });
  } else {
    listingGrid.replaceChildren(...cards);
  }
  observeListingCards(listingGrid);
  moreButton.hidden = limit >= matches.length;
}

function recordPropertyView(card) {
  if (!hasAnalyticsConsent() || card.dataset.analyticsSeen === "true") return;
  const listing = listingById.get(card.querySelector(".select-card")?.dataset.id);
  if (!listing) return;
  const amounts = listing.price?.amounts ?? [];
  const sent = trackAnalytics("property_view", {
    property_type: listing.kind,
    region: listing.region,
    price_band: priceBand(amounts.length ? Math.min(...amounts) : null, amounts.length ? Math.max(...amounts) : null),
  });
  if (sent) card.dataset.analyticsSeen = "true";
}

function observeListingCards(container) {
  for (const card of container.querySelectorAll(".listing-card")) {
    if ("IntersectionObserver" in window) propertyObserver.observe(card);
    else recordPropertyView(card);
  }
}

const propertyObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) recordPropertyView(entry.target);
    }
  }, { threshold: 0.5 })
  : null;

document.addEventListener("amr:analytics-consent", () => {
  for (const card of document.querySelectorAll(".listing-card")) {
    const bounds = card.getBoundingClientRect();
    if (bounds.top < window.innerHeight && bounds.bottom > 0) recordPropertyView(card);
  }
});

function render() {
  renderGroup(grid, more, results, visibleCount);
  renderGroup(nearbyGrid, moreNearby, nearbyResults, visibleNearbyCount);
  const exactCount = results.length === 1 ? "1 opção" : results.length + " opções";
  count.textContent = nearbyResults.length
    ? exactCount + " na região procurada · " + nearbyResults.length + " nas proximidades"
    : exactCount + (results.length === 1 ? " encontrada" : " encontradas");
  $("#empty").hidden = results.length > 0 || nearbyResults.length > 0;
  $("#nearby-results").hidden = nearbyResults.length === 0;
  $("#jump-to-nearby").hidden = !results.length || !nearbyResults.length;
  refreshSelection();
}

function refreshResults(resetPagination = true) {
  if (resetPagination) {
    visibleCount = pageSize;
    visibleNearbyCount = nearbyPageSize;
  }
  const visibleListings = hasSearched ? listings : listings.filter((listing) => !listing.searchOnly);
  ({ exact: results, nearby: nearbyResults } = searchListings(visibleListings, appliedFilters, sort.value, asOf));
  const allowed = new Set([...results, ...nearbyResults].map((listing) => listing.id));
  for (const id of selection) {
    if (!allowed.has(id)) selection.delete(id);
  }
  render();
}

function mapLiveListing(row) {
  const period = ["week", "month"].includes(row.price_period) ? row.price_period : "unknown";
  let amounts = [];
  let byPeople = false;
  if (row.price_single != null && row.price_couple != null) {
    amounts = [Number(row.price_single), Number(row.price_couple)];
    byPeople = true;
  } else {
    const amount = period === "month" ? row.price_monthly : row.price_weekly;
    if (amount != null || row.price_single != null) amounts = [Number(amount ?? row.price_single)];
  }
  const price = amounts.length ? { period, amounts, byPeople } : null;
  return {
    id: row.id,
    searchOnly: row.id.startsWith("l2-"),
    kind: row.kind,
    title: row.title,
    unit: row.unit || null,
    postcode: row.postcode,
    area: row.area || "",
    region: row.region || "",
    capacity: row.capacity == null ? null : Number(row.capacity),
    adultsOnly: row.adults_only === true,
    acceptsChildren: row.accepts_children,
    occupancyLabel: row.occupancy_label || undefined,
    price,
    bills: row.bills || "A confirmar",
    state: row.state,
    availableFrom: row.available_from || null,
    noDocumentsRequired: row.no_documents_required === true,
    requiredDocuments: row.documentation_required ? [] : undefined,
    sourceSnapshotDate: row.source_snapshot_date,
  };
}

function refreshRegionOptions() {
  const selected = fields.region.value;
  const regions = [...new Set(listings.map((listing) => listing.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  fields.region.replaceChildren(new Option("Todas as regiões", ""), ...regions.map((region) => new Option(region, region)));
  if (regions.includes(selected)) fields.region.value = selected;
}

async function refreshInventoryFromSupabase() {
  if (refreshing) return;
  refreshing = true;
  const syncStatus = $("#inventory-sync-status");
  try {
    const { listings: rows, updated_at: updatedAt, revision } = await loadSearchInventory();
    catalogAvailable = true;
    const today = dateInLondon.format(new Date());
    if (revision !== lastRevision || today !== asOf) {
      asOf = today;
      listings = rows.map(mapLiveListing);
      listingById.clear();
      for (const listing of listings) listingById.set(listing.id, listing);
      $("#snapshot").textContent = updatedAt ? lastUpdateFormat.format(new Date(updatedAt)) : "—";
      lastUpdate = updatedAt;
      lastRevision = revision;
      refreshRegionOptions();
      refreshResults(false);
    }
    syncStatus.textContent = "Atualização automática ativa";
  } catch (error) {
    console.error("Falha ao atualizar o catálogo do Supabase.", error);
    catalogAvailable = false;
    listings = [];
    listingById.clear();
    lastUpdate = null;
    lastRevision = null;
    $("#snapshot").textContent = "—";
    refreshResults(false);
    syncStatus.textContent = "Catálogo temporariamente indisponível. Tentando reconectar…";
  } finally {
    refreshing = false;
  }
}

function showError(error, filters) {
  const errorElement = $("#filter-error");
  errorElement.textContent = error;
  errorElement.hidden = !error;
  const invalid = error ? (error === housingQueryError ? fields.housingQuery
    : filters.invalidDate ? fields.moveIn
    : !fields.minimum.validity.valid ? fields.minimum : fields.maximum) : null;
  for (const input of [fields.housingQuery, fields.minimum, fields.maximum, fields.moveIn]) {
    input.toggleAttribute("aria-invalid", input === invalid);
  }
  invalid?.focus();
}

function openCompareDialog() {
  const selected = [...selection].map((id) => listingById.get(id));
  const { period, people } = appliedFilters;
  const table = document.createElement("table");
  const row = table.createTHead().insertRow();
  const corner = document.createElement("th");
  corner.scope = "col";
  corner.textContent = "Critério";
  row.append(corner);
  for (const listing of selected) {
    const header = document.createElement("th");
    header.scope = "col";
    header.textContent = title(listing);
    row.append(header);
  }
  const tbody = table.createTBody();

  function addRow(label, getValue, highlighted) {
    const row = tbody.insertRow();
    const labelCell = document.createElement("th");
    labelCell.scope = "row";
    labelCell.textContent = label;
    row.append(labelCell);
    for (const listing of selected) {
      const cell = row.insertCell();
      cell.textContent = getValue(listing);
      if (highlighted?.(listing)) cell.classList.add("documents-required");
    }
  }

  addRow("Localização", (listing) => postcodeLabel(listing) + " · " + place(listing));
  addRow("Preço anunciado", (listing) => advertisedPrice(listing).filter(Boolean).join(" "));
  addRow("Preço por " + periods[period], (listing) => {
    const price = convertedPrice(listing, people, period);
    if (!price || price.unconfirmed) return "A confirmar";
    return (price.approximate ? "≈ " : "") + priceLabel(price);
  });
  addRow("Disponibilidade", dateLabel);
  addRow("Ocupação", occupancy);
  addRow("Contas", (listing) => listing.bills);
  if (selected.some((listing) => listing.requiredDocuments || listing.noDocumentsRequired)) {
    addRow("Documentação", documentationLabel, (listing) => Boolean(listing.requiredDocuments));
  }
  if (selected.some((listing) => listing.locationNote)) {
    addRow("Proximidade", (listing) => listing.locationNote ?? "A confirmar");
  }
  if (selected.some((listing) => listing.listingNote)) {
    addRow("Observações", (listing) => listing.listingNote ?? "—");
  }

  $("#comparison-period").textContent = "Conversão aproximada entre semana e mês, usando 52 semanas por ano.";
  $("#comparison-content").replaceChildren(table);
  comparison.showModal();
}

$("#contact-business").href = businessWhatsAppUrl;
refreshRegionOptions();
for (const [value, label] of Object.entries(kindLabels)) {
  addOption(fields.kind, label, value);
}
for (let number = 1; number <= 8; number += 1) {
  addOption(fields.people, personCount(number), number);
}

fields.moveIn.addEventListener("input", updateReservationNotice);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  updateReservationNotice();
  const filters = readFilters();
  const error = getFilterError(filters);
  showError(error, filters);
  if (error) return;
  hasSearched = true;
  appliedFilters = filters;
  refreshResults();
  if (filters.location.trim()) trackAnalytics("search_location", { location_type: "postcode_or_area" });
  if (filters.region) trackAnalytics("search_region", { region: filters.region });
  if (filters.kind) trackAnalytics("search_accommodation_type", { property_type: filters.kind });
  if (filters.minimum !== null || filters.maximum !== null) {
    trackAnalytics("search_price_range", {
      price_period: filters.period,
      price_band: priceBand(filters.minimum, filters.maximum),
    });
  }
  if (catalogAvailable && results.length === 0 && nearbyResults.length === 0) trackAnalytics("search_no_results");
  if (window.matchMedia("(max-width: 760px)").matches) {
    $("#results-title").scrollIntoView({ block: "start" });
  }
});
form.addEventListener("reset", () => {
  requestAnimationFrame(() => {
    hasSearched = false;
    appliedFilters = readFilters();
    updateReservationNotice();
    showError("", appliedFilters);
    refreshResults();
  });
});
sort.addEventListener("change", () => refreshResults());
more.addEventListener("click", () => {
  visibleCount += pageSize;
  renderGroup(grid, more, results, visibleCount, true);
  refreshSelection();
});
moreNearby.addEventListener("click", () => {
  visibleNearbyCount += nearbyPageSize;
  renderGroup(nearbyGrid, moreNearby, nearbyResults, visibleNearbyCount, true);
  refreshSelection();
});
resultsSection.addEventListener("click", (event) => {
  const button = event.target.closest(".select-card");
  if (!button) return;
  const id = button.dataset.id;
  if (selection.has(id)) selection.delete(id);
  else if (selection.size < comparisonLimit) selection.add(id);
  refreshSelection();
});
document.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || !/^https?:\/\/(?:wa\.me|api\.whatsapp\.com)\//i.test(link.href)) return;
  const source = link.id === "contact-business" ? "header"
    : link.id === "send-comparison" ? "comparison" : "search";
  trackAnalytics("whatsapp_click", { source });
});
$("#clear-selection").addEventListener("click", () => {
  const firstSelected = resultsSection.querySelector('.select-card[aria-pressed="true"]');
  selection.clear();
  refreshSelection();
  (firstSelected ?? $("#results-title")).focus();
});
openComparison.addEventListener("click", () => {
  trackAnalytics("property_comparison", { item_count: selection.size });
  openCompareDialog();
});
initializePrivacyControls();
updateReservationNotice();
refreshResults();
refreshInventoryFromSupabase();
window.setInterval(refreshInventoryFromSupabase, 60_000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshInventoryFromSupabase();
});
