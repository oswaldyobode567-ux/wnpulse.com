import { test } from "node:test";
import assert from "node:assert/strict";
import { ticketArt, selection } from "../src/components/tickets/ticketArt.mjs";

const t = {market:"BTTS",yes:"Oui",no:"Non",under:"Moins de % buts",winner:"Vainqueur",
  transcript:"Retranscription",matches:"matchs",stake:"Mise",payout:"Gain affiché",printed:"Cote affichée"};

test("Ticket picks keep moneyline and totals distinct from BTTS",()=>{
  const pick = value => selection("A","B",value,t,"fr-FR");
  assert.deepEqual(pick("away"),["Vainqueur","B"]);
  assert.deepEqual(pick("home"),["Vainqueur","A"]);
  assert.deepEqual(pick("under_2.5"),["","Moins de 2,5 buts"]);
  assert.deepEqual(pick("under_3.5"),["","Moins de 3,5 buts"]);
  assert.deepEqual(pick(false),["BTTS","Non"]);
  assert.deepEqual(pick(true),["BTTS","Oui"]);
});

test("The graphic preserves the displayed total, escapes team names and has readable alt text",()=>{
  const {src,alt} = ticketArt({legs:[["<A>","B & C","47–25","home",1.77],["X","Y","91–93","away",1.65]],
    count:2,date:"25/12",stake:50000,payout:289000,odds:5.78},t,"fr-FR");
  assert.match(src,/^data:image\/svg\+xml/);
  const svg = decodeURIComponent(src);
  assert.match(svg,/&lt;A&gt;/);
  assert.match(svg,/B &amp; C/);
  assert.match(alt,/91–93 · Y · Vainqueur · Y/);
  assert.match(alt,/Cote affichée · 5,78/);
});
