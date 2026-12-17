import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, renameSync, unlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pruefsumme, geaendert } from "./stand.mjs";

test("Nur der Erstellungszeitpunkt im Kalender darf sich unbemerkt ändern", t => {
  const dir = mkdtempSync(join(tmpdir(), "cvp-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const kalender = (zeit, titel) => writeFileSync(join(dir, "termine.ics"),
    `DTSTAMP:${zeit}Z\r\nSUMMARY:${titel}\r\n`);
  kalender("20261217T090000", "Sitzung");
  const alt = pruefsumme(dir);
  kalender("20261218T090000", "Sitzung");
  assert.equal(pruefsumme(dir), alt);
  kalender("20261218T090000", "Umzug");
  const neu = pruefsumme(dir);
  assert.notEqual(neu, alt);
  writeFileSync(join(dir, ".htaccess"), "Test");
  const mitDatei = pruefsumme(dir);
  assert.notEqual(mitDatei, neu);
  renameSync(join(dir, ".htaccess"), join(dir, "index.html"));
  assert.notEqual(pruefsumme(dir), mitDatei);
  unlinkSync(join(dir, "index.html"));
  assert.equal(pruefsumme(dir), neu);
});

test("Vergleich je Ziel, bei Abruffehlern kein blinder Upload", async () => {
  const hash = "a".repeat(64);
  assert.equal(await geaendert(hash, new Response(hash + "\n")), false);
  assert.equal(await geaendert(hash, new Response("b".repeat(64))), true);
  assert.equal(await geaendert(hash, new Response(null, {status: 404})), true);
  await assert.rejects(geaendert(hash, new Response(null, {status: 503})));
  await assert.rejects(geaendert(hash, new Response("<html>Fehler</html>")));
});
