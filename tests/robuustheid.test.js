// Robuustheid (patch 114): PR veilig vervangen, algemene foutvanger en de pdf.js-instelling
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { laadApp } = require("./laad-app.js");

// Nep-database voor de tabel prestaties: houdt bij wat er gebeurt en kan een fout geven
function nepPrestaties(w, { insertFout = false, deleteFout = false } = {}) {
  const log = [];
  const origFrom = w.eval("sb.from");
  w.eval("sb").from = (tabel) => {
    const q = {};
    let actie = null;
    ["select", "eq", "in", "order"].forEach(m => q[m] = () => q);
    q.insert = (rij) => { actie = "insert"; log.push(["insert", rij]); return q; };
    q.delete = () => { actie = "delete"; return q; };
    q.single = async () => insertFout
      ? { data: null, error: { message: "Load failed" } }
      : { data: { id: 999, ...log[log.length - 1][1] }, error: null };
    q.then = (ok, fout) => {
      if (actie === "delete") log.push(["delete"]);
      return Promise.resolve({ data: null, error: (actie === "delete" && deleteFout) ? { message: "kapot" } : null }).then(ok, fout);
    };
    return q;
  };
  return { log, herstel: () => { w.eval("sb").from = origFrom; } };
}

const OUD = { id: 1, atleet_id: 7, atleetId: 7, discipline: "60m", resultaat: "9,10" };
const NIEUW = { categorie_id: "c16", atleet_id: 7, discipline: "60m", resultaat: "8,95", eenheid: "sec" };

// Deze test eerst: na de eerste test sluit laad-app.js het nagebootste document
test("Algemene foutvanger: onverwachte fout geeft een melding, ruis niet", async () => {
  const { w, zet } = await laadApp();
  const toast = w.document.getElementById("toast");
  zet("_laatsteFoutMelding = 0;");
  toast.textContent = "";
  w.meldOnverwachteFout(new w.Error("ResizeObserver loop limit exceeded"), "");
  w.meldOnverwachteFout("Script error.", "");
  w.meldOnverwachteFout(new w.Error("iets"), "chrome-extension://abc/x.js");
  assert.equal(toast.textContent, "", "ruis geeft geen melding");
  w.meldOnverwachteFout(new w.Error("x is undefined"), "");
  assert.match(toast.textContent, /Er ging iets mis: x is undefined/);
  // Binnen 4 seconden geen tweede melding
  w.meldOnverwachteFout(new w.Error("tweede"), "");
  assert.doesNotMatch(toast.textContent, /tweede/);
  // Verbindingsfout wordt de bekende "Geen verbinding"-melding
  zet("_laatsteFoutMelding = 0;");
  w.meldOnverwachteFout(new w.TypeError("Load failed"), "");
  assert.match(toast.textContent, /Geen verbinding/);
});

test("PR vervangen: mislukt het opslaan van de nieuwe, dan blijft de oude bestaan", async () => {
  const { w, zet } = await laadApp();
  zet(`prestaties = [${JSON.stringify(OUD)}];`);
  const nep = nepPrestaties(w, { insertFout: true });
  await assert.rejects(() => w.vervangPRVeilig("c16", [1], NIEUW));
  assert.deepEqual(nep.log.map(x => x[0]), ["insert"], "er mag niets gewist zijn");
  assert.equal(w.eval("prestaties").length, 1);
  assert.equal(w.eval("prestaties")[0].resultaat, "9,10");
  nep.herstel();
});

test("PR vervangen: eerst opslaan, daarna de oude wissen", async () => {
  const { w, zet } = await laadApp();
  zet(`prestaties = [${JSON.stringify(OUD)}];`);
  const nep = nepPrestaties(w);
  await w.vervangPRVeilig("c16", [1], NIEUW);
  assert.deepEqual(nep.log.map(x => x[0]), ["insert", "delete"]);
  const lijst = w.eval("prestaties");
  assert.equal(lijst.length, 1);
  assert.equal(lijst[0].resultaat, "8,95");
  assert.equal(lijst[0].atleetId, 7);
  nep.herstel();
});

test("PR vervangen: lukt het wissen van de oude niet, dan blijft de nieuwe gewoon staan", async () => {
  const { w, zet } = await laadApp();
  zet(`prestaties = [${JSON.stringify(OUD)}];`);
  const nep = nepPrestaties(w, { deleteFout: true });
  await w.vervangPRVeilig("c16", [1], NIEUW);   // geen fout naar buiten
  assert.equal(w.eval("prestaties").length, 2);
  nep.herstel();
  zet("prestaties = [];");
});

test("pdf.js: eval staat uit (CVE-2024-4367)", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8");
  const aanroepen = html.match(/getDocument\(\{[^}]*\}\)/g) || [];
  assert.ok(aanroepen.length >= 1);
  for (const a of aanroepen) assert.match(a, /isEvalSupported:\s*false/);
});

test("Opstarten geeft geen onverwachte fouten", async () => {
  const { fouten } = await laadApp();
  assert.deepEqual(fouten, []);
});
