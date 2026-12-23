// Programma wijzigen en de opstelling (patch 115): atleten verhuizen mee met hun onderdeel
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { laadApp } = require("./laad-app.js");

const rij = (discipline, starttijd, startgroep = null) => ({ discipline, starttijd, startgroep });
const plat = x => JSON.parse(JSON.stringify(x));   // objecten uit de nagebootste browser vergelijkbaar maken

test("Afgelopen competitiewedstrijd blijft twee weken op Wedstrijddag staan", async () => {
  const { w, zet } = await laadApp();
  zet(`wedstrijden = [
    { id: "a", naam: "Gisteren", datum: okDatum(-1) },
    { id: "b", naam: "Lang geleden", datum: okDatum(-15) },
    { id: "c", naam: "Vandaag", datum: okDatum(0) }];
    renderWedstrijddagLijst();`);
  const tekst = w.document.getElementById("wd-wedstrijd-lijst").textContent;
  assert.match(tekst, /Pas gespeeld[\s\S]*Gisteren/);
  assert.match(tekst, /Vandaag/);
  assert.doesNotMatch(tekst, /Lang geleden/);
  // Oudere wedstrijden: via de knop op de afgelopen kaart
  assert.match(w.eval(`wedstrijdKaartHtml(wedstrijden[1], true)`), /openWedstrijddag\('b'\)/);
  zet("wedstrijden = [];");
});

test("Onderdeel ervoor toegevoegd: atleten blijven bij hun eigen onderdeel", async () => {
  const { w } = await laadApp();
  const oud = [rij("Speerwerpen", "10:00", "A"), rij("100m", "11:00")];
  const nieuw = [rij("Kogelstoten", "09:30", "A"), rij("Speerwerpen", "10:00", "A"), rij("100m", "11:00")];
  const k = w.koppelProgrammaRijen(oud, nieuw);
  const uit = w.verhuisOpstelling({ A_0_0: "speer", A_1_0: "loper1", A_1_2: "loper3" }, "A", oud, k);
  assert.deepEqual(plat(uit), { data: { A_1_0: "speer", A_2_0: "loper1", A_2_2: "loper3" }, vervallen: [] });
});

test("Starttijden omgewisseld en onderdeel verwijderd", async () => {
  const { w } = await laadApp();
  const oud = [rij("100m", "10:00"), rij("800m", "11:00"), rij("300m", "12:00")];
  const nieuw = [rij("300m", "09:00"), rij("100m", "13:00")];
  const uit = w.verhuisOpstelling({ B_0_0: "x", B_1_1: "y", B_2_0: "z" }, "B", oud, w.koppelProgrammaRijen(oud, nieuw));
  assert.deepEqual(plat(uit.data), { B_1_0: "x", B_0_0: "z" });
  assert.deepEqual(plat(uit.vervallen), [{ ploeg: "B", atleetId: "y", discipline: "800m" }]);
});

test("Startgroepen: groep A en B blijven uit elkaar; een gewijzigde groep telt als hetzelfde onderdeel", async () => {
  const { w } = await laadApp();
  const oud = [rij("Speerwerpen", "10:00", "A"), rij("Speerwerpen", "11:00", "B")];
  assert.deepEqual(plat(w.koppelProgrammaRijen(oud, [oud[1], oud[0]])), { 0: 1, 1: 0 });
  assert.deepEqual(plat(w.koppelProgrammaRijen([oud[0]], [oud[1]])), { 0: 0 });
});
