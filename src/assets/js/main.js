// Carnevalverein Petersberg – kleines, abhängigkeitsfreies Skript.
// Die Seite funktioniert auch ohne JavaScript; hier gibt es nur Komfort.

document.addEventListener("DOMContentLoaded", () => {
  // Mobiles Menü
  const toggle = document.querySelector("[data-nav-toggle]");
  const nav = document.querySelector("[data-nav]");
  if (toggle && nav) {
    const setOpen = (open) => {
      toggle.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("is-open", open);
    };
    toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) setOpen(false); });
    matchMedia("(max-width: 65rem)").addEventListener("change", () => setOpen(false));
  }

  // E-Mail-Adressen entschlüsseln (Spam-Schutz, siehe eleventy.config.js)
  const entschluesseln = (s) => {
    try { return [...new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))].reverse().join(""); }
    catch { return ""; }
  };
  document.querySelectorAll("[data-mail-text]").forEach((el) => {
    const adr = entschluesseln(el.dataset.mailText);
    if (adr) el.replaceWith(document.createTextNode(adr));
  });
  document.querySelectorAll("a[data-mail]").forEach((a) => {
    const adr = entschluesseln(a.dataset.mail);
    if (adr) a.href = "mailto:" + adr + (a.dataset.mailQ || "");
  });

  // Kalender-Abo: Link auf die Adresse, unter der die Seite gerade läuft,
  // mit webcal:// – so öffnet sich direkt die Kalender-App zum Abonnieren.
  document.querySelectorAll("a[data-webcal]").forEach((a) => {
    a.href = a.href.replace(/^https?:/, "webcal:");
  });

  // Abo-Hinweis: Adresse der aktuellen Seite eintragen und kopieren
  const aboLink = document.querySelector("a[data-webcal]");
  document.querySelectorAll("[data-abo-url]").forEach((input) => {
    if (aboLink) input.value = aboLink.href.replace(/^webcal:/, location.protocol);
    input.addEventListener("focus", () => input.select());
  });
  document.querySelectorAll("[data-abo-kopieren]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const input = btn.parentElement.querySelector("[data-abo-url]");
      try { await navigator.clipboard.writeText(input.value); }
      catch { input.select(); document.execCommand?.("copy"); }
      const alt = btn.textContent; btn.textContent = "Kopiert ✓";
      setTimeout(() => { btn.textContent = alt; }, 2000);
    });
  });

  // Schalter helles/dunkles Design (Auswahl bleibt im Browser gespeichert)
  const designKnopf = document.querySelector("[data-theme-toggle]");
  if (designKnopf) {
    const root = document.documentElement;
    const aktuell = () => (root.dataset.theme === "dark" ? "dark" : "light");
    const beschriften = () => {
      const dunkel = aktuell() === "dark";
      designKnopf.setAttribute("aria-label", dunkel ? "Zum hellen Design wechseln" : "Zum dunklen Design wechseln");
      designKnopf.title = dunkel ? "Helles Design" : "Dunkles Design";
    };
    designKnopf.hidden = false;
    beschriften();
    designKnopf.addEventListener("click", () => {
      const neu = aktuell() === "dark" ? "light" : "dark";
      root.dataset.theme = neu;
      try { neu === "dark" ? localStorage.setItem("cvp-design", "dark") : localStorage.removeItem("cvp-design"); } catch {}
      beschriften();
    });
  }

  // Schatten am Header beim Scrollen
  const header = document.querySelector("[data-header]");
  if (header) {
    const onScroll = () => header.classList.toggle("is-scrolled", scrollY > 8);
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // ---------------------------------------------------------------
  //  Termine im Browser aktuell halten – die Seite ist statisch und wird
  //  nur nachts neu gebaut. Alle Termine sind in deutscher Zeit (Europe/Berlin)
  //  angegeben; ein Termin gilt bis zum Ende seines Tages – unabhängig davon,
  //  in welcher Zeitzone der Besucher gerade ist.
  // ---------------------------------------------------------------
  const TZ = "Europe/Berlin";
  /** Heutiges Datum in Berlin als "JJJJ-MM-TT" */
  const heute = () => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date());
  /** Abstand Berliner Ortszeit zu UTC (ms) für einen Zeitpunkt */
  const versatz = (ms) => {
    const t = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+t.year, +t.month - 1, +t.day, +t.hour, +t.minute) - ms;
  };
  /** "JJJJ-MM-TT" oder "JJJJ-MM-TTTHH:MM" (Berliner Zeit) -> Zeitpunkt */
  const beginn = (iso) => {
    const [d, z = "00:00"] = iso.split("T");
    const [y, m, t] = d.split("-").map(Number), [hh, mm] = z.split(":").map(Number);
    const wand = Date.UTC(y, m - 1, t, hh, mm);
    return new Date(wand - versatz(wand - versatz(wand)));
  };
  const vorbei = (iso) => iso.slice(0, 10) < heute();

  // Listen: vergangene Termine entfernen, höchstens "data-termine-max" zeigen
  document.querySelectorAll("[data-termine]").forEach((list) => {
    list.querySelectorAll("[data-datum]").forEach((el) => {
      if (vorbei(el.dataset.datum)) el.remove();
    });
    const max = Number(list.dataset.termineMax) || Infinity;
    [...list.children].forEach((el, i) => { el.hidden = i >= max; });
    if (!list.children.length) {
      list.hidden = true;
      list.parentElement.querySelector("[data-termine-leer]")?.removeAttribute("hidden");
    }
  });

  // Karte "Nächster Termin" mit Countdown
  const card = document.querySelector("[data-next-card]");
  const datenEl = document.getElementById("termine-daten");
  if (card && datenEl) {
    let termine = [];
    try { termine = JSON.parse(datenEl.textContent); } catch {}
    const titleEl = card.querySelector("[data-next-title]");
    const dateEl = card.querySelector("[data-next-date]");
    const out = card.querySelector("[data-countdown-out]");
    const tick = () => {
      const t = termine.find((x) => !vorbei(x.start));
      if (!t) { card.hidden = true; return; }
      titleEl.textContent = t.titel;
      dateEl.textContent = t.text;
      const diff = beginn(t.start) - Date.now();
      if (diff <= 0) { out.textContent = "Heute – wir sehen uns!"; return; }
      const tage = Math.floor(diff / 864e5), h = Math.floor(diff / 36e5) % 24, m = Math.floor(diff / 6e4) % 60;
      out.textContent = tage > 0 ? `Noch ${tage} ${tage === 1 ? "Tag" : "Tage"}, ${h} Std.` : `Noch ${h} Std. ${m} Min.`;
    };
    tick();
    setInterval(tick, 30000);
  }

  // ---------------------------------------------------------------
  //  Einmarschplan (Für Aktive): Gruppe filtern (?gruppe=… in der Adresse,
  //  zum Teilen/Lesezeichen), Auswahl merken, Termine suchen und drucken.
  // ---------------------------------------------------------------
  const plan = document.querySelector("[data-emp]");
  if (plan) {
    const auswahl = plan.querySelector("[data-emp-gruppe]");
    const tage = [...plan.querySelectorAll("[data-emp-tag]")];
    const vergangenKnopf = plan.querySelector("[data-emp-vergangene]");
    const druckKnopf = plan.querySelector("[data-emp-drucken]");
    const suchknopf = plan.querySelector("[data-emp-suchknopf]");
    const suche = plan.querySelector("[data-emp-suche]");
    const suchfeld = plan.querySelector("[data-emp-suchfeld]");
    const ergebnis = plan.querySelector("[data-emp-ergebnis]");
    const leer = plan.querySelector("[data-emp-leer]");
    const druck = plan.querySelector("[data-emp-druck]");
    const drucktermine = druck?.querySelectorAll("[data-emp-drucktermin]");
    let zeigeVergangene = false;
    const istVergangen = (tag) => tag.dataset.datum < heute();
    const gruppenSpeicher = "cvp-einmarschgruppe";
    const gruppenIds = new Set([...auswahl.options].map((option) => option.value));
    const normalisieren = (text) => text.toLocaleLowerCase("de-DE")
      .replaceAll("ß", "ss").normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const suchtext = (eintrag, tag) => {
      const inhalt = [...eintrag.querySelectorAll(".emp-zeit, .emp-inhalt")]
        .map((element) => element.textContent.trim()).join(" ");
      return normalisieren(`${inhalt} ${tag.querySelector(".emp-datum").textContent} ${tag.dataset.datum}`);
    };
    const passtZumSuchbegriff = (wort, text, datum) => {
      const muster = wort.match(/^(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4})?)?$/);
      if (!muster) return text.includes(wort);
      const [jahr, monat, tagzahl] = datum.split("-");
      return Number(muster[1]) === Number(tagzahl) && Number(muster[2]) === Number(monat)
        && (!muster[3] || jahr.endsWith(muster[3]));
    };

    const anwenden = () => {
      const gruppe = auswahl.value;
      const suchbegriffe = normalisieren((suchfeld?.value || "").trim()).split(/\s+/).filter(Boolean);
      let sichtbar = 0, vergangen = 0;
      tage.forEach((tag) => {
        let treffer = 0;
        tag.querySelectorAll("[data-emp-eintrag]").forEach((e) => {
          const mitglied = gruppe && e.querySelector(`[data-gruppe="${CSS.escape(gruppe)}"]`);
          e.querySelectorAll("[data-gruppe]").forEach((g) => {
            g.classList.toggle("is-meine", g === mitglied);
          });
          const status = mitglied ? mitglied.dataset.rolle : "gesamt";
          e.querySelectorAll("[data-emp-status]").forEach((anzeige) => {
            anzeige.hidden = anzeige.dataset.empStatus !== status;
          });
          const passtZurGruppe = !gruppe || !!mitglied || e.hasAttribute("data-emp-alle");
          const text = suchbegriffe.length ? suchtext(e, tag) : "";
          const passt = passtZurGruppe && suchbegriffe.every((wort) => passtZumSuchbegriff(wort, text, tag.dataset.datum));
          e.hidden = !passt;
          if (passt) treffer++;
        });
        const alt = istVergangen(tag);
        if (alt && treffer) vergangen++;
        tag.hidden = !treffer || (alt && !zeigeVergangene);
        if (!tag.hidden) sichtbar += treffer;
      });
      leer.hidden = sichtbar > 0;
      leer.textContent = suchbegriffe.length ? "Keine passenden Termine gefunden." : "Für diese Gruppe stehen keine weiteren Einmärsche im Plan.";
      const gruppenname = auswahl.selectedOptions[0].textContent.trim();
      const einheit = suchbegriffe.length ? "Treffer" : sichtbar === 1 ? "Termin" : "Termine";
      ergebnis.textContent = `${sichtbar} ${einheit} · ${gruppenname}`;
      vergangenKnopf.hidden = !vergangen || zeigeVergangene;
      vergangenKnopf.textContent = `Vergangene Einmärsche anzeigen (${vergangen})`;
    };

    const aktualisiereAdresse = () => {
      const url = new URL(location.href);
      if (auswahl.value) url.searchParams.set("gruppe", auswahl.value);
      else url.searchParams.delete("gruppe");
      history.replaceState(null, "", url);
    };
    const start = new URLSearchParams(location.search).get("gruppe");
    let gespeichert = null;
    try { gespeichert = localStorage.getItem(gruppenSpeicher); } catch {}
    if (gruppenIds.has(start)) auswahl.value = start;
    else if (gruppenIds.has(gespeichert)) {
      auswahl.value = gespeichert;
      aktualisiereAdresse();
    }
    auswahl.addEventListener("change", () => {
      try {
        if (auswahl.value) localStorage.setItem(gruppenSpeicher, auswahl.value);
        else localStorage.removeItem(gruppenSpeicher);
      } catch {}
      aktualisiereAdresse();
      anwenden();
    });
    suchknopf?.addEventListener("click", () => {
      suche.hidden = !suche.hidden;
      const offen = !suche.hidden;
      suchknopf.setAttribute("aria-expanded", String(offen));
      suchknopf.setAttribute("aria-label", offen ? "Suche schließen" : "Termine suchen");
      suchknopf.title = offen ? "Suche schließen" : "Termine suchen";
      if (offen) suchfeld.focus();
      else {
        suchfeld.value = "";
        anwenden();
      }
    });
    suchfeld?.addEventListener("input", anwenden);
    vergangenKnopf.addEventListener("click", () => { zeigeVergangene = true; anwenden(); });
    druckKnopf.addEventListener("click", () => window.print());

    // Die Tabelle folgt der sichtbaren Auswahl, auch bei Strg/Cmd+P.
    window.addEventListener("beforeprint", () => {
      if (!druck) return;
      const einzeln = Boolean(auswahl.value);
      druck.classList.toggle("emp-gruppenplan", einzeln);
      druck.querySelector("[data-emp-kopf]").colSpan = einzeln ? 5 : gruppenIds.size + 4;
      druck.querySelector("[data-emp-name]").textContent = auswahl.selectedOptions[0].textContent;
      druck.querySelector("[data-emp-anzahl]").textContent = ergebnis.textContent.split(" · ")[0];
      const suchtext = suchfeld?.value.trim();
      const drucksuche = druck.querySelector("[data-emp-drucksuche]");
      drucksuche.hidden = !suchtext;
      drucksuche.textContent = suchtext ? `Suche: ${suchtext}` : "";
      plan.querySelectorAll("[data-emp-eintrag]").forEach((eintrag, index) => {
        const zeile = drucktermine[index];
        zeile.hidden = eintrag.hidden || eintrag.closest("[data-emp-tag]").hidden;
        if (!einzeln || zeile.hidden) return;
        const status = eintrag.querySelector("[data-emp-status]:not([hidden])");
        const rolle = zeile.querySelector("[data-emp-rolle]");
        rolle.textContent = { dabei: "Dabei", gesamt: "Gruppen offen" }[status.dataset.empStatus]
          || status.textContent.trim();
        rolle.classList.toggle("emp-tanz", status.dataset.empStatus === "tanz");
      });
    });
    plan.querySelector("[data-emp-werkzeuge]").hidden = false;
    anwenden();
  }

  // ---------------------------------------------------------------
  //  Bildvergrößerung: Links mit data-lightbox öffnen das große Foto.
  //  Ohne JavaScript öffnet der Link einfach die Bilddatei.
  // ---------------------------------------------------------------
  const zoomLinks = [...document.querySelectorAll("a[data-lightbox]")];
  if (zoomLinks.length && "HTMLDialogElement" in window) {
    const dlg = document.createElement("dialog");
    dlg.className = "lightbox";
    dlg.setAttribute("aria-label", "Bildansicht");
    dlg.innerHTML = `
      <figure class="lightbox-figure"><img alt=""><figcaption></figcaption></figure>
      <button type="button" class="lightbox-btn lightbox-close" aria-label="Schließen">×</button>
      <button type="button" class="lightbox-btn lightbox-prev" aria-label="Vorheriges Foto">‹</button>
      <button type="button" class="lightbox-btn lightbox-next" aria-label="Nächstes Foto">›</button>`;
    document.body.append(dlg);
    const img = dlg.querySelector("img"), cap = dlg.querySelector("figcaption");
    let gruppe = [], pos = 0;

    const zeige = (i) => {
      pos = (i + gruppe.length) % gruppe.length;
      const a = gruppe[pos];
      img.src = a.href;
      img.alt = a.querySelector("img")?.alt || "";
      cap.textContent = a.dataset.caption || "";
      dlg.classList.toggle("is-single", gruppe.length < 2);
    };
    zoomLinks.forEach((a) => a.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // neuer Tab bleibt möglich
      e.preventDefault();
      gruppe = zoomLinks.filter((x) => x.dataset.lightbox === a.dataset.lightbox);
      zeige(gruppe.indexOf(a));
      dlg.showModal();
    }));
    dlg.querySelector(".lightbox-close").addEventListener("click", () => dlg.close());
    dlg.querySelector(".lightbox-prev").addEventListener("click", () => zeige(pos - 1));
    dlg.querySelector(".lightbox-next").addEventListener("click", () => zeige(pos + 1));
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.classList.contains("lightbox-figure")) dlg.close(); });
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") zeige(pos - 1);
      if (e.key === "ArrowRight") zeige(pos + 1);
    });
    dlg.addEventListener("close", () => { img.removeAttribute("src"); });
    // Wischen auf dem Handy
    let startX = null;
    dlg.addEventListener("touchstart", (e) => { startX = e.touches[0].clientX; }, { passive: true });
    dlg.addEventListener("touchend", (e) => {
      if (startX === null) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 50) zeige(pos + (dx < 0 ? 1 : -1));
      startX = null;
    });
  }
});
