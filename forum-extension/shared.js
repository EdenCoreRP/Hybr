// Built-in defaults: nothing here is set by hand (only the portal address and the token are stored).
// Keywords are matched as whole words, case- and accent-insensitive, against the thread title area.
// Checked in this order, so a final state wins over an intermediate one.
const HYBRIS_DEFAULTS = {
  baseUrl: "",
  token: "",
  autoSync: true,
  selector: "h1",
  keywords: {
    ANNULLATA: ["annullata", "annullato", "rifiutata", "rifiutato", "respinta", "negata", "chiusa senza esito"],
    APPROVATA: ["approvata", "approvato", "accettata", "accettato", "eseguita", "conclusa"],
    IN_ESECUZIONE: ["in esecuzione", "in corso", "autorizzata"],
    DA_VALUTARE: ["da valutare", "in valutazione", "in attesa"],
  },
};

const HYBRIS_STATUS_ORDER = ["ANNULLATA", "APPROVATA", "IN_ESECUZIONE", "DA_VALUTARE"];

const HYBRIS_STATUS_LABEL = {
  DA_VALUTARE: "Da valutare",
  IN_ESECUZIONE: "In esecuzione",
  APPROVATA: "Approvata",
  ANNULLATA: "Annullata",
};

function hybrisNormalize(s) {
  return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Returns the first status (final states first) whose keyword appears as a whole word in `text`. */
function hybrisDetectStatus(text, keywords) {
  const hay = hybrisNormalize(text);
  for (const status of HYBRIS_STATUS_ORDER) {
    for (const kw of keywords[status] || []) {
      const k = hybrisNormalize(kw);
      if (!k) continue;
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`);
      if (re.test(hay)) return status;
    }
  }
  return null;
}
