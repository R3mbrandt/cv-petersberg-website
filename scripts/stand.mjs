import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const marker = "cvp-stand.txt";

export function pruefsumme(dir) {
  const hash = createHash("sha256");
  for (const name of readdirSync(dir, { recursive: true }).sort()) {
    const pfad = join(dir, name);
    if (name === marker || !statSync(pfad).isFile()) continue;
    let inhalt = readFileSync(pfad);
    // Eleventy setzt DTSTAMP bei jedem Build neu, auch bei identischen Terminen.
    if (name.endsWith(".ics")) {
      inhalt = inhalt.toString("utf8").replace(/^DTSTAMP:\d{8}T\d{6}Z$/gm, "DTSTAMP:");
    }
    hash.update(name).update("\0").update(createHash("sha256").update(inhalt).digest());
  }
  return hash.digest("hex");
}

export async function geaendert(hash, antwort) {
  if (antwort.status === 404) return true;
  if (antwort.status !== 200) throw new Error(`Stand nicht abrufbar (HTTP ${antwort.status})`);
  const stand = (await antwort.text()).trim();
  if (!/^[a-f0-9]{64}$/.test(stand)) throw new Error("Ungültige Prüfsumme am Ziel");
  return hash !== stand;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const url = new URL(marker, process.argv[2].replace(/\/?$/, "/"));
  url.searchParams.set("check", Date.now());
  const hash = pruefsumme("_site");
  const abruf = execFileSync("curl", [
    "--silent", "--show-error", "--location", "--max-time", "20", "--retry", "2",
    "--write-out", "%{http_code}", url.href,
  ], { encoding: "utf8" });
  const antwort = new Response(abruf.slice(0, -3), { status: Number(abruf.slice(-3)) });
  const upload = await geaendert(hash, antwort);
  console.log(url.origin, hash, upload ? "Veröffentlichung erforderlich" : "Unverändert – kein Upload");
  if (upload) writeFileSync(marker, hash + "\n");
  appendFileSync(process.env.GITHUB_OUTPUT, `upload=${upload}\n`);
}
