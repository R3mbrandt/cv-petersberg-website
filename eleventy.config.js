import * as yaml from "js-yaml";
import { EleventyHtmlBasePlugin } from "@11ty/eleventy";
import fs from "node:fs";
import path from "node:path";
import { imageSizeFromFile } from "image-size/fromFile";

/**
 * Eleventy-Konfiguration für die Website des Carnevalverein Petersberg e.V.
 *
 * Inhalte liegen als Markdown (Seiten, Beiträge) und YAML (Termine, Gruppen,
 * Vereinsdaten) unter src/. Normalerweise muss diese Datei nicht angefasst werden.
 */

const TZ = "Europe/Berlin";

/** Zerlegt "2027-01-23" oder "2027-01-23T19:11" ohne Zeitzonen-Überraschungen. */
function parts(value) {
  if (value instanceof Date) {
    return {
      y: value.getUTCFullYear(), m: value.getUTCMonth() + 1, d: value.getUTCDate(),
      hh: value.getUTCHours(), mm: value.getUTCMinutes(), hasTime: false,
    };
  }
  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (!match) throw new Error(`Ungültiges Datum: "${value}" – erwartet wird JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM`);
  const [, y, m, d, hh, mm] = match;
  return { y: +y, m: +m, d: +d, hh: hh ? +hh : 0, mm: mm ? +mm : 0, hasTime: hh !== undefined };
}

const asUTC = (p) => new Date(Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm));
const pad = (n) => String(n).padStart(2, "0");

export default function (eleventyConfig) {
  // Unterordner-Betrieb (z. B. GitHub Pages unter /cv-petersberg-website/):
  // alle Links und Bilder in HTML werden automatisch angepasst.
  eleventyConfig.addPlugin(EleventyHtmlBasePlugin);

  // YAML-Datendateien, alle Werte als Text (Datumsangaben bleiben so wie eingegeben)
  eleventyConfig.addDataExtension("yaml,yml", (contents) =>
    yaml.load(contents, { schema: yaml.JSON_SCHEMA })
  );

  eleventyConfig.addPassthroughCopy({ "src/assets/fonts": "assets/fonts" });
  eleventyConfig.addPassthroughCopy({ "src/assets/img": "assets/img" });
  eleventyConfig.addPassthroughCopy({ "src/assets/js": "assets/js" });
  eleventyConfig.addPassthroughCopy({ "src/assets/css": "assets/css" });
  eleventyConfig.addPassthroughCopy({ "src/uploads": "uploads" });
  eleventyConfig.addPassthroughCopy("src/admin");
  eleventyConfig.ignores.add("src/admin/**");
  eleventyConfig.addPassthroughCopy({ "src/assets/img/favicon.png": "favicon.ico" });
  eleventyConfig.addWatchTarget("src/assets/css/");

  // ---------- Datumsfilter ----------
  eleventyConfig.addFilter("datum", (value, style = "long") => {
    const p = parts(value);
    const opts = {
      long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
      short: { day: "2-digit", month: "2-digit", year: "numeric" },
      druck: { weekday: "short", day: "2-digit", month: "2-digit" },
      day: { day: "2-digit" },
      month: { month: "short" },
      weekday: { weekday: "short" },
    }[style];
    return new Intl.DateTimeFormat("de-DE", { ...opts, timeZone: "UTC" }).format(asUTC(p)).replace(style === "month" ? "." : /$^/, "");
  });
  eleventyConfig.addFilter("uhrzeit", (value) => {
    const p = parts(value);
    return p.hasTime ? `${pad(p.hh)}:${pad(p.mm)} Uhr` : "";
  });
  eleventyConfig.addFilter("iso", (value) => {
    const p = parts(value);
    return p.hasTime ? `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.hh)}:${pad(p.mm)}` : `${p.y}-${pad(p.m)}-${pad(p.d)}`;
  });
  eleventyConfig.addFilter("rfc822", (value) => new Date(value).toUTCString());
  eleventyConfig.addFilter("icsDatum", (value) => {
    const p = parts(value);
    return p.hasTime
      ? `;TZID=${TZ}:${p.y}${pad(p.m)}${pad(p.d)}T${pad(p.hh)}${pad(p.mm)}00`
      : `;VALUE=DATE:${p.y}${pad(p.m)}${pad(p.d)}`;
  });
  /** Kalender-Ende: ganztägig -> Folgetag; mit Uhrzeit -> Beginn + 3 Stunden */
  eleventyConfig.addFilter("icsEnde", (value) => {
    const p = parts(value);
    if (!p.hasTime) {
      const n = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
      return `;VALUE=DATE:${n.getUTCFullYear()}${pad(n.getUTCMonth() + 1)}${pad(n.getUTCDate())}`;
    }
    const e = new Date(Date.UTC(p.y, p.m - 1, p.d, p.hh + 3, p.mm));
    return `;TZID=${TZ}:${e.getUTCFullYear()}${pad(e.getUTCMonth() + 1)}${pad(e.getUTCDate())}T${pad(e.getUTCHours())}${pad(e.getUTCMinutes())}00`;
  });
  eleventyConfig.addFilter("icsText", (s = "") =>
    String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")
  );

  // Bei mehreren Rollen einer Gruppe gilt wie bisher die speziellere Rolle.
  eleventyConfig.addFilter("einmarschRollen", (termin, gruppen = []) => {
    const rollen = { dabei: [], tanz: [], sonderdienst: [], freiwillig: [] };
    for (const gruppe of gruppen) {
      const rolle = ["tanz", "sonderdienst", "freiwillig", "dabei"]
        .find((name) => (termin[name] || []).includes(gruppe.id));
      if (rolle) rollen[rolle].push(gruppe);
    }
    return rollen;
  });

  /** Termine sortiert; mit "kommend" nur solche ab heute (Stand: Build). */
  eleventyConfig.addFilter("termineSortiert", (list = [], modus = "alle") => {
    // "Heute" in deutscher Zeit – wie im Browser (main.js); Termine gelten bis Tagesende
    const heute = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date());
    const tag = (t) => { const p = parts(t.datum); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
    return [...list]
      .filter((t) => modus !== "kommend" || tag(t) >= heute)
      .sort((a, b) => asUTC(parts(a.datum)) - asUTC(parts(b.datum)));
  });

  /** Pfad als Apache-Regex (für .htaccess-Weiterleitungen) */
  eleventyConfig.addFilter("htRegex", (p = "") =>
    String(p).replace(/^\//, "").replace(/\/$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  );
  /** Erster Betrag aus einem Eintritts-Text ("20,– €", "5 Euro") -> "20.00"; "frei" -> "0" */
  eleventyConfig.addFilter("preis", (text = "") => {
    const t = String(text).toLowerCase();
    if (/frei|kostenlos/.test(t)) return "0";
    const m = t.match(/(\d+)(?:[,.](\d{1,2}))?/);
    return m ? `${m[1]}.${(m[2] || "0").padEnd(2, "0")}` : "";
  });
  /** Beitrag anhand des Dateinamens (mit oder ohne Datum, ohne .md) finden */
  eleventyConfig.addFilter("beitragNach", (beitraege = [], name = "") => {
    const n = String(name || "").trim().replace(/\.md$/, "").split("/").pop();
    if (!n) return null;
    return beitraege.find((p) => path.basename(p.inputPath, ".md") === n || p.fileSlug === n) || null;
  });
  eleventyConfig.addFilter("ohne", (liste = [], eintrag) => (eintrag ? liste.filter((x) => x !== eintrag) : liste));
  /** JSON für <script>-Blöcke: wie dump, aber "<", ">" und "&" als Unicode-Escape,
   *  damit z. B. ein "</script>" in Inhalten den Block nicht beenden kann. */
  eleventyConfig.addFilter("json", (wert) =>
    JSON.stringify(wert === undefined ? null : wert)
      .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")
  );
  eleventyConfig.addFilter("limit", (arr = [], n) => arr.slice(0, n));
  eleventyConfig.addFilter("jahr", () => new Date().getFullYear());
  eleventyConfig.addFilter("absoluteUrl", (path, base) => new URL(path, base).href);
  eleventyConfig.addFilter("excerpt", (content = "", len = 180) => {
    const text = content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return text.length > len ? text.slice(0, text.lastIndexOf(" ", len)) + " …" : text;
  });

  /** Kleines Vorschaubild (WordPress-Variante "-480x…") verwenden, falls vorhanden. */
  const thumbCache = new Map();
  eleventyConfig.addFilter("thumb", (src) => {
    if (!src || !src.startsWith("/uploads/")) return src;
    if (thumbCache.has(src)) return thumbCache.get(src);
    const file = path.join("src", src);
    const dir = path.dirname(file);
    const base = path.basename(file).replace(/-scaled(?=\.\w+$)/, "").replace(/-\d+x\d+(?=\.\w+$)/, "");
    const stem = base.replace(/\.\w+$/, "");
    let result = src;
    try {
      const hit = fs.readdirSync(dir).find((f) => f.startsWith(stem + "-480x"));
      if (hit) result = "/" + path.posix.join(path.relative("src", dir).split(path.sep).join("/"), hit);
    } catch {}
    thumbCache.set(src, result);
    return result;
  });

  /** Breite eines Bildes aus src/uploads in Pixeln (0, falls unbekannt) – z. B. ob sich Vergrößern lohnt */
  const breiten = new Map();
  /** Breite und Höhe eines Bildes aus src/ ({ width: 0, height: 0 }, falls unbekannt) */
  const bildMasse = (src) => {
    if (!src || !src.startsWith("/")) return Promise.resolve({ width: 0, height: 0 });
    if (!breiten.has(src)) {
      breiten.set(src, imageSizeFromFile(path.join("src", src))
        .then((d) => ({ width: d.width || 0, height: d.height || 0 })).catch(() => ({ width: 0, height: 0 })));
    }
    return breiten.get(src);
  };
  const bildBreite = async (src) => (await bildMasse(src)).width;
  eleventyConfig.addAsyncFilter("bildBreite", bildBreite);

  /** "2026-02-10" -> "2026/02/10" (für Beitrags-URLs wie bei WordPress) */
  eleventyConfig.addFilter("datumsPfad", (d) => {
    const p = parts(d);
    return `${p.y}/${pad(p.m)}/${pad(p.d)}`;
  });
  eleventyConfig.addFilter("absaetze", (text = "") =>
    String(text).split(/\n\s*\n/).map((t) => `<p>${t.trim()}</p>`).join("")
  );

  // ---------- Spam-Schutz für E-Mail-Adressen ----------
  // Im fertigen HTML steht keine Adresse im Klartext: mailto-Links und Adressen
  // im Text werden verschlüsselt (umgedreht + Base64) und erst im Browser
  // wieder zusammengesetzt (siehe assets/js/main.js). Ohne JavaScript sieht man
  // "name (at) domain.de".
  const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  const verschluesseln = (a) => Buffer.from([...a].reverse().join(""), "utf8").toString("base64");
  const ersatztext = (a) => a.replace("@", " (at) ");
  const textSicher = (html) => html.replace(MAIL, (a) =>
    `<span data-mail-text="${verschluesseln(a)}">${ersatztext(a)}</span>`);
  eleventyConfig.addTransform("mail-schutz", function (content) {
    const out = this.page.outputPath || "";
    if (!out.endsWith(".html") || out.includes("/admin/")) return content;
    // 1. mailto-Links
    content = content.replace(/<a\b([^>]*?)\bhref="mailto:([^"?]+)(\?[^"]*)?"([^>]*)>([\s\S]*?)<\/a>/g,
      (_, vor, adr, query = "", nach, inhalt) =>
        `<a${vor}href="#" data-mail="${verschluesseln(decodeURIComponent(adr))}"` +
        (query ? ` data-mail-q="${query}"` : "") + `${nach}>${inhalt}</a>`);
    // 2. Adressen im sichtbaren Text (nicht in Tags, Skripten, Styles)
    return content.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>)/g)
      .map((teil) => (teil.startsWith("<") ? teil : textSicher(teil)))
      .join("");
  });

  // Kalenderdateien nach iCalendar-Standard (RFC 5545): CRLF-Zeilenenden und
  // Zeilen über 75 Byte "gefaltet" (Fortsetzung mit führendem Leerzeichen, UTF-8-sicher)
  eleventyConfig.addTransform("ics-format", function (content) {
    if (!(this.page.outputPath || "").endsWith(".ics")) return content;
    const falten = (zeile) => {
      const teile = []; let aktuell = ""; let bytes = 0; let grenze = 75;
      for (const zeichen of zeile) {
        const n = Buffer.byteLength(zeichen);
        if (bytes + n > grenze) { teile.push(aktuell); aktuell = ""; bytes = 0; grenze = 74; }
        aktuell += zeichen; bytes += n;
      }
      teile.push(aktuell);
      return teile.join("\r\n ");
    };
    return content.split(/\r?\n/).filter((z) => z.trim() !== "").map(falten).join("\r\n") + "\r\n";
  });

  // Bilder in Texten: verzögert laden
  // Fotos in Beiträgen per Klick vergrößern (Lightbox aus main.js). Nur Bilder ab
  // 700 px Breite, die nicht schon verlinkt sind; verweist auf die größte vorhandene Fassung.
  const BEITRAG_START = '<div class="container prose section post-body">';
  const BEITRAG_ENDE = '<p class="post-back">';
  const groessteFassung = async (src) => {
    const basis = src.replace(/-\d+x\d+(?=\.\w+$)/, "").replace(/-scaled(?=\.\w+$)/, "");
    let beste = src, breite = await bildBreite(src);
    for (const k of [basis, basis.replace(/(\.\w+)$/, "-scaled$1")]) {
      if (k === src) continue;
      const b = await bildBreite(k);
      if (b > breite) { beste = k; breite = b; }
    }
    return { beste, breite };
  };
  eleventyConfig.addTransform("beitragsbilder-zoom", async function (content) {
    const a = content.indexOf(BEITRAG_START), e = content.indexOf(BEITRAG_ENDE, a);
    if (a < 0 || e < 0) return content;
    const teil = content.slice(a, e);
    const ersetzungen = [];
    for (const m of teil.matchAll(/<img\b[^>]*>/g)) {
      const vorher = teil.slice(0, m.index);
      if (vorher.lastIndexOf("<a ") > vorher.lastIndexOf("</a>")) continue; // schon verlinkt
      const src = (m[0].match(/\bsrc="([^"]+)"/) || [])[1];
      if (!src || !src.startsWith("/uploads/")) continue;
      // Hochformat-Fotos schmaler darstellen, damit sie nicht den ganzen Bildschirm füllen
      const masse = await bildMasse(decodeURI(src));
      const tag = masse.height > masse.width * 1.1 ? m[0].replace("<img", '<img class="hochformat"') : m[0];
      const { beste, breite } = await groessteFassung(decodeURI(src));
      if (breite < 700) { if (tag !== m[0]) ersetzungen.push([m.index, m[0], tag]); continue; }
      const alt = (m[0].match(/\balt="([^"]*)"/) || [])[1] || "";
      ersetzungen.push([m.index, m[0], `<a class="zoom zoom--beitrag" href="${encodeURI(beste)}" data-lightbox="beitrag" data-caption="${alt}" aria-label="Foto vergrößern${alt ? ": " + alt : ""}"${tag !== m[0] ? ' data-hochformat' : ""}>${tag}</a>`]);
    }
    let neu = teil;
    for (const [i, alt, ersatz] of ersetzungen.reverse()) neu = neu.slice(0, i) + ersatz + neu.slice(i + alt.length);
    return content.slice(0, a) + neu + content.slice(e);
  });

  eleventyConfig.addTransform("lazy-images", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return content.replace(/<img(?![^>]*\bloading=)/g, '<img loading="lazy" decoding="async"');
  });

  // ---------- Sammlungen ----------
  eleventyConfig.addCollection("beitraege", (api) =>
    api.getFilteredByGlob("src/aktuelles/*.md").filter((p) => !p.data.entwurf).reverse()
  );
  eleventyConfig.addCollection("beitragsJahre", (api) => {
    const jahre = new Map();
    for (const p of api.getFilteredByGlob("src/aktuelles/*.md").filter((p) => !p.data.entwurf).reverse()) {
      const j = p.date.getUTCFullYear();
      if (!jahre.has(j)) jahre.set(j, []);
      jahre.get(j).push(p);
    }
    return [...jahre].map(([jahr, beitraege]) => ({ jahr, beitraege }));
  });

  return {
    pathPrefix: process.env.PATH_PREFIX || "/",
    dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
    templateFormats: ["md", "njk", "html"],
  };
}
