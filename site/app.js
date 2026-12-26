"use strict";
/* Lei Seca. Site estático: lê os arquivos de dados/ e monta a página. Sem servidor, sem rastreamento.
   O texto da lei chega pronto do extrator; aqui nada é reescrito, só organizado na tela. */

const L = {};                       // leis carregadas
const CAT = {};                     // catálogo: id -> sigla, nome, ramo, apelidos, artigos alterados por ano
let ORDEM = [], RAMOS = [];
let SIT = { leis: {} }, HIST = { entradas: [] };
let atual = null, vista = null;     // lei em foco; "mudancas" ou id da lei exibida
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dobra = s => s.normalize("NFD").replace(/[\u0300-\u036f\u00ad\u200b\ufeff]/g, "").toLowerCase();
const guarda = { ler(k) { try { return localStorage.getItem("leiseca." + k) } catch { return null } }, por(k, v) { try { localStorage.setItem("leiseca." + k, v) } catch { } } };

/* ---------- carga dos dados ---------- */
window.SITUACAO = d => SIT = d;
window.HISTORICO = d => HIST = d;
window.CATALOGO = d => {
  RAMOS = d.ramos; ORDEM = d.leis.map(l => l.id);
  for (const l of d.leis) { l.chave = dobra([l.sigla, l.nome, l.titulo, l.numero || "", ...(l.apelidos || [])].join(" ") + " " + (l.numero ? (+l.numero).toLocaleString("pt-BR") : "")); CAT[l.id] = l }
  const st = document.createElement("style"); st.textContent = RAMOS.map(r => `[data-ramo=${r.id}]{--cor:${r.cor}}`).join(""); document.head.append(st);
};
const cor = id => `data-ramo="${CAT[id].ramo}"`;
window.LEI = d => { L[d.id] = preparar(d) };
const pend = {};
function script(nome) {
  return pend[nome] ??= new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "dados/" + nome + ".js?" + (SIT.leis[nome]?.verificado || Date.now()).toString().replace(/\W/g, "");
    s.onload = ok; s.onerror = () => { delete pend[nome]; erro(new Error("Não foi possível carregar " + nome)) };
    document.head.append(s);
  });
}
const lei = async id => { if (!L[id]) await script(id); return L[id] };

/* ---------- organização dos blocos ---------- */
const ROMI = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#x27;": "'" };
const puro = h => h.replace(/<\/?(?:a|b|i|s|sup|span)\b[^<>]*>/g, "").replace(/&(?:amp|lt|gt|quot|#x27);/g, m => ENT[m]);
const vigente = h => puro(h.replace(/<s>.*?<\/s>/g, ""));
function rotulo(b, est) {           // endereço de cada parágrafo, inciso e alínea: art-5-liv, art-1022-pu
  const m = b.h.match(/<b>(.*?)<\/b>/), r = m ? dobra(puro(m[1])).replace(/ª|º/g, "") : "";
  if (b.t === "par") { est.par = /unico/.test(r) ? "-pu" : "-p" + (r.match(/\d+(-[a-z]+)?/) || ["x"])[0]; est.inc = est.ali = ""; return est.par }
  if (b.t === "inc") { est.inc = "-" + m[1].replace(/l/g, "I").toLowerCase().replace(/<[^>]*>|[^a-z-]/g, "").replace(/-+$/, ""); est.ali = ""; return est.par + est.inc }
  if (b.t === "ali") { est.ali = "-" + r.replace(/[^a-z-]/g, ""); return est.par + est.inc + est.ali }
  return "";
}
function preparar(d) {
  d.grupos = []; d.arts = []; d.cabs = []; d.porId = {}; d.pre = []; d.fim = []; d.indice = []; d.riscados = 0;
  const deArt = new Set(d.blocos.filter(b => b.t === "art").map(b => b.id));
  let art = null, cab = null, pro = [], pilha = [];
  for (const b of d.blocos) {
    if (b.r === 1 && b.t !== "pre") d.riscados++;
    if (b.t === "pre") { d.pre.push(b); continue }
    if (b.t === "indice") { d.indice.push(b); continue }
    if (b.t === "fim") { (d.arts.length && !d.temFim ? d.fim : d.fim).push(b); art = null; continue }
    if (b.t === "cab") {
      if (d.fim.length && d.arts.length) { d.grupos.push({ g: "fim", bs: d.fim }); d.fim = [] }
      while (pilha.length && pilha.at(-1).nivel >= b.nivel) pilha.pop();
      cab = { g: "cab", id: b.id, nivel: b.nivel, rot: b.rot, nome: b.nome, bs: [b], pai: pilha.at(-1) || null, de: d.arts.length, ate: -1, filhos: [] };
      pilha.push(cab); (cab.pai ? cab.pai.filhos : (d.raizes ??= [])).push(cab);
      d.cabs.push(cab); d.grupos.push(cab); d.porId[b.id] = cab; art = null; continue;
    }
    if (b.t === "nome") { (cab && d.grupos.at(-1) === cab ? cab.bs : (art || d.grupos.at(-1)).bs).push(b); continue }
    if (b.pro) { pro.push(b); continue }
    if (b.t === "art") {
      art = { g: "art", id: b.id, n: b.n, rub: b.rub, ate: b.ate, bs: [...pro, b], subs: {}, cab: pilha.at(-1) || null, i: d.arts.length, est: { par: "", inc: "", ali: "" } };
      art.rev = b.r; pro = []; d.arts.push(art); d.grupos.push(art); d.porId[b.id] = art; continue;
    }
    if (art) {
      const s = b.r === 1 && !art.rev || b.t === "cit" ? "" : rotulo(b, art.est);
      if (s && !art.subs[s]) { art.subs[s] = 1; b.id = art.id + s + (deArt.has(art.id + s) ? "_" : ""); d.porId[b.id] = { g: "sub", art, id: b.id } }
      art.bs.push(b);
    } else if (d.grupos.at(-1)?.g === "solto") d.grupos.at(-1).bs.push(b);
    else d.grupos.push({ g: "solto", bs: [b], cab });
  }
  if (pro.length) d.grupos.push({ g: "solto", bs: pro });
  for (const a of d.arts) for (let c = a.cab; c; c = c.pai) c.ate = a.i;
  return d;
}
const rotArt = n => { const [a, ...r] = n.split("-"); const k = +a; return (k < 10 ? k + "º" : k.toLocaleString("pt-BR")) + (r.length ? "-" + r.join("-") : "") };
const ehAdct = a => a.id.startsWith("adct");
const nomeArt = a => (ehAdct(a) ? "ADCT, " : "") + (a.ate ? `arts. ${rotArt(a.n)} a ${rotArt(String(a.ate))}` : "art. " + rotArt(a.n));
const faixaCab = (d, c) => c.ate < c.de ? "" : c.de === c.ate ? "art. " + rotArt(d.arts[c.de].n) : `arts. ${rotArt(d.arts[c.de].n)} a ${rotArt(d.arts[c.ate].ate ? String(d.arts[c.ate].ate) : d.arts[c.ate].n)}`;

/* ---------- desenho ---------- */
const CLASSE = { art: "art", par: "p", inc: "inc", ali: "ali", item: "item", rub: "rub", cit: "cit", txt: "txt", nota: "txt", old: "art" };
const p = (b, d, ids) => `<p class="${CLASSE[b.t] || "txt"}${b.cent ? " cent" : ""}${b.r === 2 ? " r2" : b.r ? " r" : ""}"${ids && b.id && b.t !== "art" ? ` id="${d.id}-${b.id}"` : ""}>${b.h}</p>`;
function corpo(bs, d, ids) {           // parágrafos e, onde a fonte tem tabela de verdade, tabela
  let o = "";
  for (let i = 0; i < bs.length;) {
    const t = bs[i].tb; let j = i + 1;
    if (t) while (j < bs.length && bs[j].tb && bs[j].tb[0] === t[0]) j++;
    const T = bs.slice(i, j);
    if (t && T.some(b => b.tb[2] > 1) && T.some(b => b.tb[1] !== t[1])) {
      const L = []; for (const b of T) { const [, l, c] = b.tb, u = L.at(-1); let lin = u && u.l === l ? u : (L.push({ l, cs: [] }), L.at(-1)); let ce = lin.cs.at(-1); if (!ce || ce.c !== c) lin.cs.push(ce = { c, x: b.tb, bs: [] }); ce.bs.push(b) }
      o += `<div class="tab"><table class="${T.every(b => b.r === 1) ? "r" : ""}">` + L.map(l => { let n = 1, h = ""; for (const c of l.cs) { while (n < c.c) { h += "<td></td>"; n++ } h += `<td${c.x[3] > 1 ? ` colspan="${c.x[3]}"` : ""}${c.x[4] > 1 ? ` rowspan="${c.x[4]}"` : ""}>${c.bs.map(b => p(b, d, ids)).join("")}</td>`; n++ } return `<tr>${h}</tr>` }).join("") + `</table></div>`;
    } else o += T.map(b => p(b, d, ids)).join("");
    i = j;
  }
  return o;
}
function hCab(c, d, tela) {
  const [b, ...r] = c.bs, tag = "h" + Math.min(6, c.nivel + 1);
  // o cabeçalho pode trazer rótulo e nome na mesma linha; o texto exibido é sempre o da fonte
  return `<${tag} class="cab n${c.nivel}"${tela ? ` id="${d.id}-${c.id}"` : ""}><span class="rot">${b.h}</span>${r.map(x => `<span class="nom">${x.h}</span>`).join("")}${tela ? `<button class="mais" type="button" data-mais="${c.id}">Imprimir esta parte</button>` : ""}</${tag}>`;
}
const icone = d => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${d}</svg>`, fb = t => `<button type="button" title="${t}" aria-label="${t}" `;
const FER = [fb("Copiar o artigo"), icone('<path d="M9 8.5h10.5V20H9zM5 15.5H4.500V4H15v1.500"/>') + "</button>" + fb("Copiar o link do artigo"), icone('<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>') + "</button>" + fb("Incluir na lista de impressão"), icone('<path d="M7 9V4h10v5M7 17H4.500V9h15v8H17M7 14h10v6H7z"/>') + "</button>"];
const hArt = (a, d, tela) => `<article${tela ? ` id="${d.id}-${a.id}" data-i="${a.i}"` : ""}${a.rev ? ' class="rev"' : ""}>${tela ? `<div class="fer">${FER[0]}data-copia="${a.i}">${FER[1]}data-elo="${a.i}">${FER[2]}data-junta="${a.i}">${FER[3]}</div>` : ""}${corpo(a.bs, d, tela)}</article>`;
const dia = iso => iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" }) : "data não informada";
const hora = iso => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" });

function desenhar(d) {
  const s = SIT.leis[d.id] || {}, m = [];
  const c = CAT[d.id], ramo = RAMOS.find(r => r.id === c.ramo);
  m.push(`<header><p class="ramo"><i class="marcador"></i>${esc(ramo.nome)}${c.grupo ? ", " + esc(c.grupo.toLowerCase()) : ""}</p><h1>${esc(d.nome)}</h1>
  <dl class="ficha"><div><dt>Norma</dt><dd>${esc(d.titulo)}</dd></div><div><dt>Página oficial modificada em</dt><dd>${dia(s.modificado)}</dd></div>${s.verificado ? `<div><dt>Conferida com o Planalto em</dt><dd>${dia(s.verificado)}, às ${hora(s.verificado)}</dd></div>` : ""}</dl>
  <a class="bt" href="${esc(d.url)}" target="_blank" rel="noopener">Ver no Planalto</a>
  ${d.riscados ? `<p class="dados risc"><span><span class="se-ocultas">A página oficial mantém ${d.riscados} trechos inteiramente riscados (redações superadas), recolhidos aqui.</span><span class="se-visiveis">Os trechos inteiramente riscados são redações superadas.</span></span><button type="button" data-antigas>${document.body.classList.contains("antigas") ? "Ocultar riscados" : "Mostrar riscados"}</button></p>` : ""}
  <details class="oficial"><summary>Cabeçalho e remissões do texto oficial</summary>${corpo(d.pre, d)}</details></header>`);
  for (const g of d.grupos) m.push(g.g === "cab" ? hCab(g, d, true) : g.g === "art" ? hArt(g, d, true) : g.g === "fim" ? `<div class="fim">${corpo(g.bs, d)}</div>` : `<div class="solto">${corpo(g.bs, d)}</div>`);
  if (d.fim.length) m.push(`<div class="fim">${corpo(d.fim, d)}</div>`);
  if (d.indice.length) m.push(`<details class="oficial"><summary>Índice que acompanha a página oficial</summary>${corpo(d.indice, d)}</details>`);
  $("#texto").className = ""; $("#texto").innerHTML = m.join(""); scrollTo(0, 0);
  arvore(d); observar(d);
}
function arvore(d) {
  const no = c => `<li><div>${c.filhos.length ? `<button class="gira" type="button" aria-expanded="${!c.pai && d.raizes.length < 6}" aria-label="Abrir ou fechar ${esc(c.rot || c.nome)}"></button>` : `<span class="vao"></span>`}<a href="#${d.id}-${c.id}" data-c="${c.id}"><b>${esc(c.rot || c.nome)}</b>${c.rot && c.nome ? " " + esc(c.nome) : ""}<small>${faixaCab(d, c)}</small></a></div>${c.filhos.length ? `<ul${!c.pai && d.raizes.length < 6 ? "" : " hidden"}>${c.filhos.map(no).join("")}</ul>` : ""}</li>`;
  $("#arvore").innerHTML = !d.raizes ? `<p class="vazio">Esta lei não se divide em títulos ou capítulos. Use o campo de busca para ir a um artigo.</p>` : `<ul>${(d.raizes || []).map(no).join("")}</ul>`;
  $("#sum-abrir").textContent = "Abrir tudo"; $("#sumario").scrollTop = 0; ultimoCab = null; $("#sum-nome").textContent = d.nome; $("#v-sum").disabled = false;
}
function abre(bt, sim) { bt.setAttribute("aria-expanded", sim); bt.closest("li").querySelector(":scope>ul").hidden = !sim }
$("#arvore").addEventListener("click", e => {
  const g = e.target.closest(".gira"); if (g) return abre(g, g.getAttribute("aria-expanded") !== "true");
  if (e.target.closest("a")) gaveta(false);
});
$("#sum-abrir").onclick = e => { const sim = e.target.textContent === "Abrir tudo"; document.querySelectorAll("#arvore .gira").forEach(b => abre(b, sim)); e.target.textContent = sim ? "Fechar tudo" : "Abrir tudo" };

/* ---------- onde estou ---------- */
let quadro = 0, ultimoCab = null, arts = [];
function observar() { const d = L[atual]; arts = [...document.querySelectorAll("#texto article, #texto .cab")].filter(x => x.tagName === "ARTICLE" || d.porId[x.id.slice(d.id.length + 1)]?.ate < d.porId[x.id.slice(d.id.length + 1)]?.de); situar() }
function situar() {
  quadro = 0; if (!L[vista]) { $("#onde").textContent = ""; return }
  const d = L[atual], y = $("#barra").getBoundingClientRect().bottom + 60;
  let a = 0, b = arts.length - 1;                    // busca binária: primeiro artigo ainda visível
  while (a < b) { const m = (a + b) >> 1; arts[m].getBoundingClientRect().bottom < y ? a = m + 1 : b = m }
  if (!arts[a]) return;
  const el = arts[a], art = el.dataset.i ? d.arts[+el.dataset.i] : null, tr = []; for (let c = art ? art.cab : d.porId[el.id.slice(d.id.length + 1)]; c; c = c.pai) tr.unshift(c);
  const topo = scrollY < 120;
  $("#onde").textContent = topo ? "" : `${d.sigla}${art ? ", " + nomeArt(art) : ""}${tr.length ? "  |  " + tr.map(c => c.rot || c.nome).join(", ") : ""}`;
  const cab = topo ? null : tr.at(-1)?.id;
  if (cab === ultimoCab) return; ultimoCab = cab;
  document.querySelectorAll("#arvore [aria-current]").forEach(x => x.removeAttribute("aria-current"));
  const x = cab && $(`#arvore [data-c="${cab}"]`); if (!x) return;
  x.setAttribute("aria-current", "location");
  for (let u = x.closest("ul"); u && u.parentElement.tagName === "LI"; u = u.parentElement.closest("ul")) abre(u.parentElement.querySelector(".gira"), true);
  if ($("#menu-sum").hidden) return;
  const s = $("#sumario"), r = x.getBoundingClientRect(), q = s.getBoundingClientRect();
  if (r.top < q.top + 60 || r.bottom > q.bottom - 20) s.scrollTop += r.top - q.top - q.height / 3;
}
addEventListener("scroll", () => quadro ||= requestAnimationFrame(situar), { passive: true });

/* ---------- rotas: #cc, #cc-art-421, #cf-art-5-liv, #cp-parte-especial-titulo-i, #mudancas ---------- */
let destaque = "";
async function rota() {
  const h = decodeURIComponent(location.hash.slice(1)), id = h.split("-")[0], ult = guarda.ler("lei");
  if (h === "texto") return;
  if (h === "mudancas") return mudancas();
  if (!h || h === "inicio") return inicio();
  document.body.classList.remove("no-inicio"); dizMenu();
  const alvo = ORDEM.includes(id) ? id : ORDEM.includes(ult) ? ult : "cc"; guarda.por("hash", h);
  let d; if (!L[alvo]) $("#onde").textContent = "Carregando " + CAT[alvo].nome + "…"; try { d = await lei(alvo) } catch (e) { $("#texto").innerHTML = `<p>Não foi possível carregar esta lei. Verifique a conexão e recarregue a página.</p>`; return }
  if (vista !== d.id) { atual = vista = d.id; document.body.dataset.ramo = CAT[d.id].ramo; abas(); desenhar(d); menuLeis(); vistaMenu("sum"); avisos(); scrollTo(0, 0); guarda.por("lei", d.id); encheTitulos() }
  document.title = d.nome + " | Lei Seca";
  document.querySelectorAll(".alvo").forEach(x => x.classList.remove("alvo"));
  const resto = h.slice(id.length + 1); if (!resto) { if (h) scrollTo(0, 0); marcar(); return }
  const el = document.getElementById(h);
  if (!el) return avisar("Este endereço não existe na versão atual da lei.");
  const x = d.porId[resto];
  if (x && x.g !== "cab") { document.title = `${d.sigla}, ${nomeArt(x.art || x)} | Lei Seca`; el.classList.add("alvo"); if (x.g === "sub") el.closest("article").classList.add("alvo-pai") }
  ate(el); marcar();
}
function ate(el) {                    // as alturas fora da tela são estimadas; corrige até estabilizar
  let k = 0, fim = 0, fontes = document.fonts?.status === "loaded"; const y = () => Math.round(scrollY);
  const vai = () => { if (!el.isConnected) return; el.scrollIntoView({ block: "start" }); fim = y(); if (++k < 6) requestAnimationFrame(vai); else { situar(); if (!fontes) { fontes = true; document.fonts.ready.then(() => { if (el.isConnected && Math.abs(y() - fim) < 60) { k = 0; vai() } }) } } }; vai();
}
addEventListener("hashchange", rota);
const ir = h => { if (location.hash === "#" + h) rota(); else location.hash = h };
/* ---------- menu de leis e abas fixadas ---------- */
const PADRAO = ["cf", "cc", "cpc", "cdc", "cp", "cpp", "ctn", "clt"];
let fixas = PADRAO;
const lerFixas = () => { try { const f = JSON.parse(guarda.ler("fixas")); if (Array.isArray(f)) fixas = f.filter(i => CAT[i]).slice(0, 9) } catch { } };
const curta = l => l.sigla.length <= 9 ? l.sigla : l.numero ? (+l.numero).toLocaleString("pt-BR") : l.sigla.slice(0, 9);
function abas() {
  const ids = fixas.includes(vista) || !CAT[vista] ? fixas : [...fixas, vista];     // a lei aberta sempre tem aba
  const h = ids.map(i => `<a href="#${i}" ${cor(i)} title="${esc(CAT[i].nome)}"${vista === i ? ' aria-current="page"' : ""}><i></i>${esc(curta(CAT[i]))}</a>`).join("");
  for (const n of document.querySelectorAll(".abas")) { n.innerHTML = h; const a = n.querySelector("[aria-current]"); if (a && n.scrollWidth > n.clientWidth) n.scrollLeft = a.offsetLeft - n.offsetLeft - n.clientWidth / 2 + a.offsetWidth / 2 }
}
/* ---------- página inicial: todas as leis, por ramo ---------- */
function inicio() {
  vista = "inicio"; document.body.classList.add("no-inicio"); dizMenu(); document.title = "Lei Seca: legislação federal com o texto do Planalto"; abas(); menuLeis(); vistaMenu("leis");
  const v = Object.values(SIT.leis).map(x => x.verificado).filter(Boolean).sort(), uh = guarda.ler("hash") || "", ui = CAT[uh.split("-")[0]], na = uh.match(/^[a-z0-9]+-(art|adct)-(\d+(?:-[a-z](?![a-z]))?)/);
  $("#texto").className = "ini"; $("#texto").innerHTML = `<h1>Legislação federal com o texto do Planalto</h1>
  <p class="guia">São ${ORDEM.length} leis em ${RAMOS.length} ramos. Digite no alto o que procura, como “cdc 6 VIII” ou “boa-fé”, ou escolha uma lei abaixo.${v.length ? ` Última conferência: ${dia(v[0])}, às ${hora(v[0])}.` : ""}</p>
  <div class="acoes-ini">${ui ? `<a class="bt forte" href="#${esc(uh)}">Continuar em ${esc(ui.sigla)}${na ? `, ${na[1] === "adct" ? "ADCT, " : ""}art. ${rotArt(na[2].toUpperCase())}` : ""}</a>` : ""}<a class="bt" href="#mudancas">Ver o que mudou em ${new Date().getFullYear()}</a></div>
  <div class="indice">${RAMOS.map(r => `<section data-ramo="${r.id}"><h2><i class="marcador"></i>${esc(r.nome)}</h2><ul>${ORDEM.map(i => CAT[i]).filter(l => l.ramo === r.id).map(l => `<li><a href="#${l.id}"><span>${esc(l.nome)}</span><small>${esc(l.id === "cf" ? "1988" : (l.titulo.startsWith("Lei C") ? "LC " : l.titulo.startsWith("Decreto-") ? "DL " : l.titulo.startsWith("Decreto") ? "Dec. " : "") + (+l.numero).toLocaleString("pt-BR") + "/" + l.titulo.slice(-4))}</small></a></li>`).join("")}</ul></section>`).join("")}</div>`;
  $("#avisos").innerHTML = ""; situar(); scrollTo(0, 0);
}
const norma = l => l.id === "cf" ? "1988" : l.titulo.replace(/, de .*?(\d{4})$/, "/$1");
let abertos = new Set();
function menuLeis() {
  const q = dobra($("#filtro").value).split(/\s+/).filter(Boolean), at = CAT[vista] || CAT[atual]; let achou = 0;
  if (at && !q.length) abertos.add(at.ramo);
  $("#ramos").innerHTML = RAMOS.map(r => {
    const todas = ORDEM.map(i => CAT[i]).filter(l => l.ramo === r.id), ls = q.length ? todas.filter(l => q.every(t => l.chave.includes(t) || dobra(r.nome).includes(t))) : todas; achou += ls.length; if (!ls.length) return "";
    const ab = q.length > 0 || abertos.has(r.id); let g = null;
    return `<section data-ramo="${r.id}"><h3><button type="button" data-abre="${r.id}" aria-expanded="${ab}"><i></i><span>${esc(r.nome)}</span><small>${ls.length}</small></button></h3><ul${ab ? "" : " hidden"}>${ls.map(l => {
      const sub = l.grupo && l.grupo !== g && !q.length && todas.length > 5 ? `<li class="grupo">${esc(g = l.grupo)}</li>` : "", tem = !(l.numero && l.sigla.includes((+l.numero).toLocaleString("pt-BR"))) && dobra(l.sigla) !== dobra(l.nome) && l.sigla.length < 8, fx = fixas.includes(l.id);
      return `${sub}<li><a href="#${l.id}"${vista === l.id ? ' aria-current="page"' : ""}>${tem ? `<b>${esc(l.sigla)}</b> ` : ""}${esc(l.nome)}<small>${esc(norma(l))}</small></a><button type="button" data-fixa="${l.id}" aria-pressed="${fx}" title="${fx ? "Tirar das abas" : "Fixar nas abas"}" aria-label="${fx ? "Tirar das abas: " : "Fixar nas abas: "}${esc(l.nome)}"><svg viewBox="0 0 16 20" width="16" height="20" aria-hidden="true"><path d="M2 1.5h12v16.5l-6-4.6-6 4.6z"/></svg></button></li>`;
    }).join("")}</ul></section>`;
  }).join("") || `<p class="vazio">Nenhuma lei com esse nome ou número. Para procurar palavras dentro das leis, use o campo no alto da página.</p>`;
}
function vistaMenu(v) {
  const leis = v === "leis"; $("#menu-leis").hidden = !leis; $("#menu-sum").hidden = leis;
  $("#v-leis").setAttribute("aria-selected", leis); $("#v-sum").setAttribute("aria-selected", !leis);
  if (leis) document.querySelector("#ramos [aria-current]")?.scrollIntoView({ block: "center" }); else { $("#sumario").scrollTop = 0; ultimoCab = null; situar() }
}
$("#v-leis").onclick = () => vistaMenu("leis"); $("#v-sum").onclick = () => vistaMenu("sum");
$("#filtro").addEventListener("input", menuLeis);
$("#filtro").addEventListener("keydown", e => { if (e.key === "Enter") { const a = $("#ramos li a"); if (a) { gaveta(false); ir(a.getAttribute("href").slice(1)); e.target.value = ""; menuLeis() } } });
$("#ramos").addEventListener("click", e => {
  const a = e.target.closest("[data-abre]"), f = e.target.closest("[data-fixa]");
  if (a) { const r = a.dataset.abre, sim = a.getAttribute("aria-expanded") !== "true"; sim ? abertos.add(r) : abertos.delete(r); a.setAttribute("aria-expanded", sim); a.closest("section").querySelector("ul").hidden = !sim; return }
  if (f) {
    const i = f.dataset.fixa, tem = fixas.includes(i);
    if (!tem && fixas.length >= 9) return avisar("São no máximo nove abas. Tire uma antes de fixar outra.");
    fixas = tem ? fixas.filter(x => x !== i) : [...fixas, i]; guarda.por("fixas", JSON.stringify(fixas)); abas(); const y = $("#sumario").scrollTop; menuLeis(); $("#sumario").scrollTop = y; $(`[data-fixa="${i}"]`)?.focus(); return;
  }
  const l = e.target.closest("a"); if (l) { gaveta(false); if (l.getAttribute("href") === location.hash) vistaMenu("sum") }
});
function marcar() {
  if (!window.Highlight || !CSS.highlights) return; CSS.highlights.delete("busca"); if (!destaque) return;
  const alvo = document.querySelector("article.alvo"); if (!alvo) return;
  const faixas = [], tw = document.createTreeWalker(alvo, NodeFilter.SHOW_TEXT), ts = termos(destaque);
  for (let n; n = tw.nextNode();) { const [t, mapa] = dobraMapa(n.data); for (const q of ts) for (let i = -1; (i = t.indexOf(q, i + 1)) >= 0;) { const r = new Range(); r.setStart(n, mapa[i]); r.setEnd(n, mapa[i + q.length - 1] + 1); faixas.push(r) } }
  CSS.highlights.set("busca", new Highlight(...faixas));
}

/* ---------- leitura do que foi digitado ---------- */
let ALIAS = [];                       // apelidos do catálogo, dos mais longos aos mais curtos
function montarAlias() {
  const e = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), o = [["adct", "adct"], ["disposicoes transitorias", "adct"]];
  for (const l of Object.values(CAT)) for (const a of new Set([l.id, dobra(l.sigla), dobra(l.nome), ...(l.apelidos || []).map(dobra)])) if (!/^(lei|lc|decreto) [\d.]+$/.test(a)) o.push([a, l.id]);
  ALIAS = o.sort((a, b) => b[0].length - a[0].length).map(([a, i]) => [new RegExp("(?<![a-z0-9])" + e(a) + "(?![a-z0-9])"), i]);
}
const POR_NUMERO = /(?<![a-z0-9])(lei complementar|lei|lc|decreto-lei|decreto lei|dl|decreto)\s*(?:n[.o]?\s*)?(\d{1,2}\.\d{3}|\d{2,5})(?:\s?\/\s?\d{2,4})?(?![\d.])/;
function entender(txt) {              // "cf 5 LIV", "cdc 6 viii", "lei 9.099 art. 3", "121-A cp", "adct 10"
  let t = " " + dobra(txt).replace(/[ºª°]/g, "").replace(/,/g, " ") + " ", l = null;
  const nm = t.match(POR_NUMERO);
  if (nm) {
    const tipo = /^(lei c|lc)/.test(nm[1]) ? "Lei Complementar" : /^(decreto.lei|dl)/.test(nm[1]) ? "Decreto-Lei" : nm[1] === "decreto" ? "Decreto nº" : "Lei nº", num = nm[2].replace(".", ""), x = Object.values(CAT).find(c => c.numero === num && c.titulo.startsWith(tipo));
    if (!x) return { falta: `${nm[0].trim()}: esta norma ainda não está no site.` };
    l = x.id; t = t.replace(nm[0], " ");
  } else for (const [r, i] of ALIAS) if (r.test(t)) { l = i; t = t.replace(r, " "); break }
  t = t.replace(/(?<![a-z])(d[aoe]|c\/c)(?![a-z])/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return l ? { lei: l === "adct" ? "cf" : l, sub: l === "adct" ? "adct" : "" } : null;
  const m = t.match(/^(?:arts?\.?|artigos?)?\s*(\d{1,3}(?:\.\d{3})|\d{1,4})(?:\s?-\s?([a-z]{1,2}(?:-[a-z]{1,2})?)|([a-z])(?=\s|$))?(?=\s|$|\.|§)\.?\s*(.*)$/);
  if (!m) return null;
  let r = m[4], s = "", x;
  if (x = r.match(/^(?:§\s*|par(?:agrafo)?\.?\s*|p)(\d+(?:-[a-z])?)\s*/)) { s = "-p" + x[1]; r = r.slice(x[0].length) }
  else if (x = r.match(/^(?:§\s*unico|p\.?\s?u\.?|par(?:agrafo)?\.? unico|unico)(?=\s|$)\s*/)) { s = "-pu"; r = r.slice(x[0].length) }
  else if (x = r.match(/^caput\s*/)) r = r.slice(x[0].length);
  if (x = r.match(/^(?:inc(?:iso)?\.?\s*)?([ivxlcdm]+(?:-[a-z])?)(?=\s|$)\s*/)) { s += "-" + x[1]; r = r.slice(x[0].length) }
  if (x = r.match(/^(?:al(?:inea)?\.?\s*)?["'“]?([a-z])["'”)]*$/)) { s += "-" + x[1]; r = "" }
  if (r) return null;
  return { lei: l === "adct" ? "cf" : l || atual || "cc", adct: l === "adct", num: +m[1].replace(".", ""), letra: m[2] || m[3] || "", sub: s };
}
function acharArt(d, num, letra, adct) {
  const pre = adct ? "adct-" : "art-", k = pre + num + (letra ? "-" + letra : ""), a = d.porId[k];
  if (a) return { a, outras: [2, 3].map(z => d.porId[k + "-" + z]).filter(Boolean) };   // a própria fonte repete alguns números
  const f = !letra && d.arts.find(x => x.ate && x.id.startsWith(pre) && parseInt(x.n) <= num && x.ate >= num); if (f) return { a: f };
  const g = d.arts.filter(x => x.id.startsWith(pre)), fim = g.at(-1), nome = `art. ${rotArt(num + (letra ? "-" + letra.toUpperCase() : ""))}`;
  if (num > (fim.ate || parseInt(fim.n)) || num < 1) return { erro: `${adct ? "O ADCT" : d.nome}: a numeração vai do art. 1º ao art. ${rotArt(fim.n)}.` };
  return { erro: letra ? `Não há ${nome} ${adct ? "no ADCT" : "em " + d.sigla}.` : `O ${nome} não consta do texto compilado do Planalto (${d.sigla}).` };
}

/* ---------- busca ---------- */
function dobraMapa(s) { let t = ""; const m = []; for (let i = 0; i < s.length; i++) { const c = dobra(s[i]); for (const k of c) { t += k; m.push(i) } } return [t, m] }
const termos = q => { const o = []; dobra(q).replace(/"([^"]+)"|(\S+)/g, (_, a, b) => { const x = (a || b).trim(); if (x.length > 1) o.push(x) }); return o };
const limpo = d => d.busca ??= d.arts.map(a => { const t = a.bs.filter(b => b.r !== 1 || a.rev).map(b => vigente(b.h)).join("\n"); return [t, dobra(t)] });
let escopo = "esta", sel = -1, pedido = 0;
async function buscar() {
  const q = $("#campo").value.trim(), n = ++pedido, R = $("#resultados"); sel = -1;
  if (!q) return fecharBusca();
  const e = entender(q); let html = "";
  if (e?.falta) html = `<p>${esc(e.falta)}</p>`;
  else if (e && (e.num || e.sub)) {
    const d = await lei(e.lei); if (n !== pedido) return;
    if (!e.num) html = item(e.lei, `${e.lei}${e.sub ? "-" + e.sub : ""}`, "Abrir o ADCT", "");
    else {
      const x = acharArt(d, e.num, e.letra, e.adct);
      if (x.erro) html = `<p>${esc(x.erro)}</p>`;
      else {
        const sid = e.sub && [x.a.id + e.sub, x.a.id + e.sub + "_"].find(k => d.porId[k]?.g === "sub"), temSub = !!sid, b = temSub ? x.a.bs.find(b => b.id === sid) : x.a.bs.find(b => b.t === "art");
        html = item(d.id, d.id + "-" + (sid || x.a.id), `Ir para ${d.sigla}, ${nomeArt(x.a)}${x.a.rub ? " (" + x.a.rub + ")" : ""}`, esc(corta(puro(b.h), 170)));
        for (const y of x.outras || []) html += item(d.id, d.id + "-" + y.id, `${d.sigla}, ${nomeArt(y)}: segunda ocorrência do número na página oficial`, esc(corta(puro(y.bs.find(b => b.t === "art").h), 170)));
        if (e.sub && !temSub) html += `<p>O artigo existe, mas não localizei nele essa subdivisão.</p>`;
      }
    }
  } else {
    const ts = termos(q); if (!ts.length) return fecharBusca();
    const nomes = Object.values(CAT).filter(l => e ? l.id === e.lei : ts.every(t => l.chave.includes(t))).slice(0, 4).map(l => item(l.id, l.id, `Abrir ${l.nome}`, esc(norma(l)))).join("");
    const ramo = CAT[atual]?.ramo, semLei = escopo === "esta" && !L[atual], ids = semLei ? [] : escopo === "esta" ? [atual] : escopo === "ramo" ? ORDEM.filter(i => CAT[i].ramo === ramo) : ORDEM, falta = ids.filter(i => !L[i]);
    if (falta.length) {
      R.innerHTML = `<p id="prog">Carregando ${falta.length} ${falta.length > 1 ? "leis" : "lei"}…</p>`; mostraBusca(); let k = 0; const fila = [...falta];
      await Promise.all(Array.from({ length: 6 }, async () => { while (fila.length) { await lei(fila.shift()).catch(() => 0); if (n === pedido && $("#prog")) $("#prog").textContent = `Carregando as leis: ${++k} de ${falta.length}` } }));
      if (n !== pedido) return;
    }
    let total = 0, nl = 0; const it = [];
    for (const i of ids) { const d = L[i]; if (!d) continue; let aqui = 0; limpo(d).forEach(([t, f], k) => { if (ts.every(x => f.includes(x))) { total++; aqui = 1; if (it.length < 100) it.push(item(i, i + "-" + d.arts[k].id, `${d.sigla}, ${nomeArt(d.arts[k])}${d.arts[k].rub ? " (" + d.arts[k].rub + ")" : ""}`, trecho(t, ts))) } }); nl += aqui }
    const bt = (v, t) => `<button type="button" data-esc="${v}" aria-pressed="${escopo === v}">${esc(t)}</button>`;
    if (semLei) html = `${nomes}<div class="topo"><span>Procurar “${esc(q)}” dentro das leis</span>${bt("todas", "Todas as leis")}</div>`;
    else html = nomes + `<div class="topo"><span>${total ? total + (total > 1 ? " artigos" : " artigo") + (ids.length > 1 ? ` em ${nl} ${nl > 1 ? "leis" : "lei"}` : "") + (total > 100 ? ", 100 primeiros" : "") : "Nenhum artigo contém essas palavras"}</span>${bt("esta", "Só " + (CAT[atual]?.sigla || "esta lei"))}${bt("ramo", RAMOS.find(r => r.id === ramo)?.nome || "Este ramo")}${bt("todas", "Todas as leis")}</div>${it.join("") || `<p>Tente menos palavras, ou amplie a busca. Aspas buscam a expressão exata.</p>`}`;
  }
  R.innerHTML = html; mostraBusca(); R.scrollTop = 0;
}
const item = (l, h, t, s) => `<a href="#${h}" ${cor(l)}><strong>${esc(t)}</strong>${s ? `<span>${s}</span>` : ""}</a>`;
const corta = (s, n) => s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + "…" : s;
function trecho(t, ts) {
  const [f, m] = dobraMapa(t), i = f.indexOf(ts[0]), a = Math.max(0, m[Math.max(0, i - 70)]), b = Math.min(t.length, a + 230), ini = a ? t.indexOf(" ", a) + 1 : 0;
  const s = t.slice(ini, b), [g, mm] = dobraMapa(s), on = new Uint8Array(s.length);
  for (const q of ts) for (let k = -1; (k = g.indexOf(q, k + 1)) >= 0;) on.fill(1, mm[k], mm[k + q.length - 1] + 1);
  let o = ""; for (let k = 0; k < s.length;) { let j = k; while (j < s.length && on[j] === on[k]) j++; const x = esc(s.slice(k, j)); o += on[k] ? `<mark>${x}</mark>` : x; k = j }
  return (ini ? "…" : "") + o + (b < t.length ? "…" : "");
}
const mostraBusca = () => { $("#resultados").hidden = false; $("#campo").setAttribute("aria-expanded", "true"); ajustes(false) };
const fecharBusca = () => { pedido++; $("#resultados").hidden = true; $("#campo").setAttribute("aria-expanded", "false") };
let espera; $("#campo").addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(buscar, 130) });
$("#campo").addEventListener("focus", () => { if ($("#campo").value.trim()) buscar() });
$("#ir").addEventListener("submit", async e => { e.preventDefault(); clearTimeout(espera); if (sel < 0) await buscar(); const a = [...document.querySelectorAll("#resultados a")][Math.max(0, sel)]; if (a) escolher(a); else if (!L[atual] && $("#campo").value.trim()) { escopo = "todas"; buscar() } });
$("#campo").addEventListener("keydown", e => {
  const as = [...document.querySelectorAll("#resultados a")];
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && as.length) { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + as.length) % as.length; as.forEach((a, i) => a.classList.toggle("sel", i === sel)); as[sel].scrollIntoView({ block: "nearest" }) }
  if (e.key === "Escape") { fecharBusca(); e.target.blur() }
});
function escolher(a) { const q = $("#campo").value.trim(); destaque = entender(q) ? "" : q; fecharBusca(); $("#campo").blur(); if (entender(q)) $("#campo").value = ""; ir(a.getAttribute("href").slice(1)) }
$("#resultados").addEventListener("click", e => { const b = e.target.closest("[data-esc]"); if (b) { escopo = b.dataset.esc; return buscar() } const a = e.target.closest("a"); if (a) { e.preventDefault(); escolher(a) } });
document.addEventListener("pointerdown", e => { if (!e.target.closest("#ir")) fecharBusca(); if (!e.target.closest("#ajustes,#bt-ajustes")) ajustes(false) });
document.addEventListener("keydown", e => {
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !$("#painel").open) { e.preventDefault(); $("#campo").focus(); $("#campo").select() }
  if (e.key === "Escape") { gaveta(false); ajustes(false) }
  if (/^m$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !$("#painel").open) alternarMenu();
});

/* ---------- copiar, link, incluir na impressão ---------- */
let tAviso; const avisar = t => { const a = $("#aviso-curto"); a.textContent = t; a.classList.add("on"); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove("on"), 2600) };
async function copiar(t, ok) { try { await navigator.clipboard.writeText(t); avisar(ok) } catch { avisar("O navegador bloqueou a cópia. Selecione o texto e copie manualmente.") } }
function textoArt(a) {               // sem as notas de redação quando elas estão ocultas na tela
  const sem = document.body.classList.contains("sem-notas");
  const ant = document.body.classList.contains("antigas"); return a.bs.filter(b => ant || b.r !== 1 || a.rev).map(b => { const t = document.createElement("template"); t.innerHTML = b.h; if (b.r !== 1) t.content.querySelectorAll("s").forEach(x => { if (/\p{L}{3}/u.test(x.textContent)) x.textContent = `[riscado na página oficial: ${x.textContent.trim()}] ` }); if (sem) t.content.querySelectorAll(".n").forEach(x => x.remove()); return t.content.textContent.trim() }).filter(Boolean).join("\n");
}
$("#texto").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const d = L[atual], s = b.dataset;
  if (s.copia) { const a = d.arts[+s.copia]; copiar(textoArt(a) + `\n(${ehAdct(a) ? "art. " + rotArt(a.n) + " do ADCT" : nomeArt(a) + " " + d.citacao})`, "Artigo copiado.") }
  if (s.elo) copiar(location.href.split("#")[0] + `#${d.id}-${d.arts[+s.elo].id}`, "Link copiado.");
  if (s.junta) { incluir({ lei: d.id, de: +s.junta, ate: +s.junta }); avisar("Incluído na lista de impressão.") }
  if (s.mais) { const c = d.porId[s.mais]; incluir({ lei: d.id, de: c.de, ate: c.ate, cab: c.id }); abrirPainel() }
  if (s.ano) mudancas(+s.ano);
  if ("antigas" in s) antigas(!document.body.classList.contains("antigas"));
});

/* ---------- impressão ---------- */
let lista = [];
function incluir(x) {
  if (!lista.some(y => y.lei === x.lei && y.de === x.de && y.ate === x.ate && y.cab === x.cab)) lista.push(x);
  mostrarLista();
}
function descreve(x) { const d = L[x.lei], a = d.arts[x.de], b = d.arts[x.ate], c = x.cab && d.porId[x.cab]; if (c && x.ate < x.de) return [`${d.sigla}, ${c.rot || c.nome}${c.rot && c.nome ? ": " + c.nome : ""}`, ""]; const f = x.de === x.ate ? nomeArt(a) : `${ehAdct(a) ? "ADCT, " : ""}arts. ${rotArt(a.n)} a ${rotArt(b.ate ? String(b.ate) : b.n)}`; return c ? [`${d.sigla}, ${c.rot || c.nome}${c.rot && c.nome ? ": " + c.nome : ""}`, f] : [`${d.sigla}, ${f}`, a.rub && x.de === x.ate ? a.rub : ""] }
function mostrarLista() {
  $("#qtd").hidden = !lista.length; $("#qtd").textContent = lista.length; $("#gerar").disabled = !lista.length; $("#limpar").hidden = !lista.length;
  $("#lista").innerHTML = lista.map((x, i) => { const [t, s] = descreve(x); return `<li ${cor(x.lei)}><span>${esc(t)}${s ? `<small>${esc(s)}</small>` : ""}</span><button type="button" data-tira="${i}" aria-label="Retirar ${esc(t)}">Retirar</button></li>` }).join("") || `<li class="vazia">Nada na lista ainda. Inclua artigos acima, ou use o botão Imprimir ao lado de cada artigo.</li>`;
}
$("#lista").onclick = e => { const b = e.target.closest("[data-tira]"); if (b) { lista.splice(+b.dataset.tira, 1); mostrarLista() } };
$("#limpar").onclick = () => { lista = []; mostrarLista() };
function abrirPainel() { $("#faixa-lei").value = atual || "cc"; encheTitulos(); mostrarLista(); $("#faixa-erro").textContent = ""; if (!$("#painel").open) $("#painel").showModal() }
$("#bt-imprimir").onclick = abrirPainel;
const montarSeletor = () => $("#faixa-lei").innerHTML = RAMOS.map(r => `<optgroup label="${esc(r.nome)}">${ORDEM.filter(i => CAT[i].ramo === r.id).map(i => `<option value="${i}">${esc(CAT[i].sigla)}</option>${i === "cf" ? `<option value="adct">ADCT</option>` : ""}`).join("")}</optgroup>`).join("");
async function encheTitulos() {
  const v = $("#faixa-lei").value || atual || "cc", d = await lei(v === "adct" ? "cf" : v); if (!d) return;
  $("#faixa-tit").innerHTML = `<option value="">${esc(d.nome)}: texto inteiro</option>` + d.cabs.filter(c => c.ate >= c.de || c.nivel === 1).map(c => { let k = 0; for (let x = c.pai; x; x = x.pai) k++; return `<option value="${c.id}">${"\u2003".repeat(k)}${esc(corta((c.rot || "") + (c.rot && c.nome ? ": " : "") + c.nome, 80))}${faixaCab(d, c) ? ` (${faixaCab(d, c)})` : ""}</option>` }).join("");
}
$("#faixa-lei").onchange = encheTitulos;
$("#add-tit").onclick = async () => { const v = $("#faixa-lei").value, d = await lei(v === "adct" ? "cf" : v), c = d.porId[$("#faixa-tit").value]; incluir(c ? { lei: d.id, de: c.de, ate: c.ate, cab: c.id } : { lei: d.id, de: 0, ate: d.arts.length - 1 }) };
$("#add").onsubmit = async e => {
  e.preventDefault(); const er = $("#faixa-erro"); er.textContent = "";
  const v = $("#faixa-lei").value, adct = v === "adct", d = await lei(adct ? "cf" : v), txt = $("#faixa").value.trim(); if (!txt) { er.textContent = "Digite um ou mais artigos, por exemplo: 5, 7-12, 121-A."; return }
  const um = s => { const m = dobra(s).replace(/[ºª°§]|arts?\.?|\s/g, "").match(/^(\d{1,3}\.\d{3}|\d{1,4})(?:-?([a-z]{1,2}(?:-[a-z]{1,2})?))?$/); return m ? acharArt(d, +m[1].replace(".", ""), m[2] || "", adct) : { erro: `Não entendi “${s.trim()}”.` } };
  const novos = [];
  for (const pt of txt.split(/[,;]|\se\s/).filter(s => s.trim())) {
    const f = pt.split(/\s+a\s+|\s*[–—]\s*|(?<=\d|[a-z])\s*-\s*(?=\d)/i), a = um(f[0]), b = f[1] ? um(f[1]) : a;
    if (a.erro || b.erro || f.length > 2) { er.textContent = a.erro || b.erro || `Não entendi “${pt.trim()}”.`; return }
    if (b.a.i < a.a.i) { er.textContent = `Em “${pt.trim()}”, o fim vem antes do começo.`; return }
    novos.push({ lei: d.id, de: a.a.i, ate: b.a.i });
  }
  novos.forEach(incluir); $("#faixa").value = ""; $("#faixa").focus();
};
function folha() {
  const porLei = []; for (const x of lista) { const u = porLei.at(-1); u && u[0] === x.lei ? u[1].push(x) : porLei.push([x.lei, [x]]) }
  return porLei.map(([i, xs]) => {
    const d = L[i], s = SIT.leis[i] || {};
    return `<section class="lei"><h1>${esc(d.nome)}</h1><p class="dados">${esc(d.titulo)}. Texto compilado do Planalto, página oficial modificada em ${dia(s.modificado)}, conferida em ${dia(s.verificado)}.<br>${esc(d.url)}</p><div class="corpo">${xs.map(x => {
      const pri = d.arts[x.de], ult = d.arts[x.ate], gi = d.grupos.indexOf(pri), gf = d.grupos.indexOf(ult);
      // cabeçalhos colados antes do primeiro artigo saem por inteiro quando a parte começa neles
      let ini = gi, fi = gf + 1; const c0 = x.cab && d.porId[x.cab]; if (c0) { ini = d.grupos.indexOf(c0); fi = d.grupos.findIndex((g, k) => k > ini && (g.g === "fim" || g.g === "cab" && g.nivel <= c0.nivel)); if (fi < 0) fi = d.grupos.length } else if (x.de === 0 && x.ate === d.arts.length - 1) { ini = 0; fi = d.grupos.length }
      const tr = []; for (let c = c0 ? c0.pai : ini === 0 ? null : pri.cab; c; c = c.pai) tr.unshift((c.rot || "") + (c.rot && c.nome ? ", " : "") + c.nome);
      return (tr.length ? `<p class="trilha">${tr.map(esc).join(" / ")}</p>` : "") + d.grupos.slice(ini, fi).map(g => g.g === "cab" ? hCab(g, d) : g.g === "art" ? hArt(g, d) : corpo(g.bs, d)).join("");
    }).join("")}</div></section>`;
  }).join("");
}
function montarFolha() {
  const F = $("#folha"); F.innerHTML = folha(); F.style.fontSize = $("#imp-tam").value + "pt";
  F.className = ($("#imp-colunas").checked ? "col " : "") + ($("#imp-notas").checked ? "" : "sem-notas");
}
const NA_PREVIA = (() => { try { return window.self !== window.top } catch { return true } })();
if (NA_PREVIA) $("#dica").textContent = "Esta prévia roda dentro do Claude, que bloqueia a impressão. No site publicado, ou abrindo o arquivo index.html, o botão funciona.";
$("#gerar").onclick = () => {
  if (NA_PREVIA) return avisar("A impressão funciona no site publicado, não nesta prévia.");
  montarFolha(); const t = document.title; document.title = lista.length === 1 ? descreve(lista[0])[0].replace(/[.:/\\]/g, "") : "Lei Seca, seleção de artigos";
  $("#painel").close(); addEventListener("afterprint", () => { document.title = t; $("#folha").innerHTML = "" }, { once: true });
  document.fonts.ready.then(() => requestAnimationFrame(() => print()));
};
addEventListener("beforeprint", () => { if (!$("#folha").innerHTML) $("#folha").innerHTML = `<p>Para imprimir artigos, use o botão Imprimir do site e monte a lista.</p>` });

/* ---------- mudanças ---------- */
const so = (x, y) => { const t = new Set(y.split("\n")); return x.split("\n").filter(l => !t.has(l)).join("\n") };   // só os dispositivos que diferem
function mudancas(ano) {
  vista = "mudancas"; document.body.classList.remove("no-inicio"); dizMenu(); if (!atual) { atual = "cc" } abas(); menuLeis(); vistaMenu("leis"); document.title = "Mudanças | Lei Seca"; ano ||= new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, k) => new Date().getFullYear() - k), T = { "incluído": "incluído", alterado: "texto alterado", nota: "só a nota mudou", suprimido: "saiu da página oficial" };
  const nomeId = i => (i.startsWith("adct") ? "ADCT, " : "") + "art. " + rotArt(i.replace(/^(art|adct)-/, "").toUpperCase());
  const com = ORDEM.map(i => CAT[i]).filter(l => l.anos?.[ano]?.length);
  $("#texto").className = "mud"; $("#texto").innerHTML = `<header><h1>Mudanças</h1></header>
  <h2>Artigos com alteração por norma de ${ano}</h2><p>Lista montada a partir das notas de redação que o próprio Planalto insere no texto. Uma alteração sem nota não aparece aqui, nem as leis publicadas em ${ano}.</p>
  <div class="chips">${anos.map(a => `<button type="button" data-ano="${a}" aria-pressed="${a === ano}">${a}</button>`).join("")}</div>
  ${com.map(l => `<section ${cor(l.id)}><h3><i class="marcador"></i>${esc(l.nome)}</h3><div class="chips">${l.anos[ano].map(a => `<a class="bt" href="#${l.id}-${a}">${nomeId(a)}</a>`).join("")}</div></section>`).join("") || `<p>Nenhum artigo com nota de ${ano}.</p>`}
  <h2>Diferenças registradas por este site</h2>${HIST.entradas.length ? HIST.entradas.map(h => `<section ${CAT[h.lei] ? cor(h.lei) : ""}><h3><i class="marcador"></i>${dia(h.data)}, ${esc(CAT[h.lei]?.nome || h.lei)}</h3>${h.mudancas.map(m => `<details class="oficial"><summary>${m.id.startsWith("adct") ? "ADCT, " : ""}art. ${rotArt(m.n)}: ${T[m.tipo] || esc(m.tipo)}</summary><div class="dif"><div><b>Antes</b>\n${esc(so(m.antes, m.depois) || (m.antes ? "Nada foi retirado." : "O artigo não existia."))}</div><div><b>Depois</b>\n${esc(so(m.depois, m.antes) || (m.depois ? "Nada foi acrescentado." : "O artigo não consta mais."))}</div></div><p><a href="#${h.lei}-${m.id}">Abrir o artigo</a></p></details>`).join("")}</section>`).join("") : `<p>Nenhuma por enquanto. Quando a consulta diária encontrar um texto diferente, o antes e o depois de cada artigo ficam registrados aqui.</p>`}`;
  $("#avisos").innerHTML = ""; scrollTo(0, 0); situar();
}
$("#bt-mudancas").onclick = () => ir("mudancas");

/* ---------- avisos de confiabilidade ---------- */
function avisos() {
  const s = SIT.leis[atual] || {}, dias = s.verificado ? Math.floor((Date.now() - new Date(s.verificado)) / 864e5) : null, m = [];
  if (s.problema) m.push(`Há uma diferença não resolvida na página oficial (${s.problema}). O texto abaixo é a última versão conferida, de ${dia(s.verificado)}. Consulte a página oficial antes de citar.`);
  else if (dias === null || dias > 3) m.push(`A última conferência com o Planalto foi ${dias === null ? "em data desconhecida" : `há ${dias} dias`}. Confirme na página oficial antes de citar.`);
  if (s.defasada) m.push(`O Planalto alterou a página completa desta lei em ${dia(s.defasada)} e ainda não atualizou a compilada, usada aqui. Confira a página oficial antes de citar.`);
  $("#avisos").innerHTML = m.map(t => `<p>${esc(t)}</p>`).join("");
}

/* ---------- ajustes de leitura e gaveta ---------- */
const ajustes = sim => { $("#ajustes").hidden = !sim; $("#bt-ajustes").setAttribute("aria-expanded", sim) };
$("#bt-ajustes").onclick = () => ajustes($("#ajustes").hidden);
const estreito = matchMedia("(max-width:1080px)");
/* Mudar a largura, a letra ou o menu refaz as linhas; o dispositivo que estava no alto continua no alto. */
function ancorar(faz) {
  let el = null, t = 0;
  if (scrollY > 120 && L[vista] && arts.length) {
    const y = $("#barra").getBoundingClientRect().bottom + 8; let a = 0, b = arts.length - 1; while (a < b) { const m = (a + b) >> 1; arts[m].getBoundingClientRect().bottom < y ? a = m + 1 : b = m }
    const alvo = $("#texto p.alvo"), ra = alvo?.getBoundingClientRect(), ps = [...arts[a].querySelectorAll("p"), ...(arts[a + 1]?.querySelectorAll("p") || [])].filter(x => x.offsetParent), em = x => x.getBoundingClientRect();
    el = ra && ra.bottom > y && ra.top < innerHeight - 60 ? alvo : ps.find(x => em(x).top >= y - 12 && em(x).top < y + 260) || ps.find(x => em(x).bottom > y) || arts[a]; t = em(el).top;
  }
  if (!el) return faz();
  const r = document.documentElement; r.style.overflowAnchor = "none"; faz(); let k = 0;
  const vai = () => { const dif = el.getBoundingClientRect().top - t; if (Math.abs(dif) > .5) scrollBy(0, dif); if (++k < 8) requestAnimationFrame(vai); else { r.style.overflowAnchor = ""; situar() } }; vai();
}
const menuAberto = () => estreito.matches ? document.body.classList.contains("gaveta") : !document.body.classList.contains("sem-menu") && !document.body.classList.contains("no-inicio");
const dizMenu = () => { const b = $("#bt-sumario"), a = menuAberto(); b.setAttribute("aria-expanded", a); b.querySelector(".tx").textContent = a ? "Recolher menu" : "Abrir menu"; b.setAttribute("aria-label", a ? "Recolher menu" : "Abrir menu") };
const gaveta = sim => { document.body.classList.toggle("gaveta", sim && estreito.matches); dizMenu() };
function alternarMenu(sim = !menuAberto()) {
  if (estreito.matches) return gaveta(sim);
  if (sim) document.body.classList.remove("no-inicio");
  ancorar(() => document.body.classList.toggle("sem-menu", !sim)); guarda.por("menu", sim ? "1" : "0"); dizMenu();
}
$("#bt-sumario").onclick = () => alternarMenu(); $("#sum-fechar").onclick = () => { alternarMenu(false); $("#bt-sumario").focus() }; $("#veu").onclick = () => gaveta(false);
if (guarda.ler("menu") === "0") document.body.classList.add("sem-menu");
estreito.addEventListener("change", () => gaveta(false));
const LARGURAS = ["estreita", "media", "inteira"];
function largura(v, guardar) {
  if (!LARGURAS.includes(v)) v = "media";
  ancorar(() => document.body.dataset.largura = v); document.querySelectorAll("[data-larg]").forEach(b => b.setAttribute("aria-pressed", b.dataset.larg === v)); if (guardar) guarda.por("largura", v);
}
document.querySelectorAll("[data-larg]").forEach(b => b.onclick = () => largura(b.dataset.larg, true)); largura(guarda.ler("largura"));
new ResizeObserver(() => document.documentElement.style.setProperty("--topo", $("#barra").offsetHeight + "px")).observe($("#barra"));
// no celular, um toque no artigo mostra copiar, link e imprimir
$("#texto").addEventListener("click", e => { if (!matchMedia("(hover:none)").matches || e.target.closest("a,button,summary") || String(getSelection())) return; const a = e.target.closest("article"), ja = a?.classList.contains("tocado"); document.querySelectorAll(".tocado").forEach(x => x.classList.remove("tocado")); if (a && !ja) a.classList.add("tocado") });
let letra = +guarda.ler("letra") || 0;
const porLetra = () => { letra ? document.documentElement.style.setProperty("--letra", letra + "px") : 0 };
const muda = k => { letra = Math.min(28, Math.max(14, (letra || parseInt(getComputedStyle($("#texto")).fontSize)) + k)); guarda.por("letra", letra); ancorar(porLetra) };
$("#menor").onclick = () => muda(-1); $("#maior").onclick = () => muda(1); porLetra();
const notas = sim => { ancorar(() => document.body.classList.toggle("sem-notas", !sim)); $("#op-notas").checked = sim; guarda.por("notas", sim ? "1" : "0") };
$("#op-notas").onchange = e => notas(e.target.checked); notas(guarda.ler("notas") !== "0");
const antigas = sim => { ancorar(() => document.body.classList.toggle("antigas", sim)); $("#op-antigas").checked = sim; const b = $("[data-antigas]"); if (b) b.textContent = sim ? "Ocultar riscados" : "Mostrar riscados" };
$("#op-antigas").onchange = e => antigas(e.target.checked);
const tema = t => { t ? document.documentElement.dataset.theme = t : delete document.documentElement.dataset.theme };
$("#op-tema").onchange = e => { tema(e.target.value); guarda.por("tema", e.target.value) }; if (guarda.ler("tema")) { tema(guarda.ler("tema")); $("#op-tema").value = guarda.ler("tema") }

/* ---------- início ---------- */
if (location.hash.length < 2) document.body.classList.add("no-inicio");
history.scrollRestoration = "manual";
vistaMenu(location.hash.length > 1 ? "sum" : "leis"); dizMenu();
Promise.allSettled([script("catalogo"), script("situacao"), script("historico")]).then(() => {
  if (!ORDEM.length) { $("#texto").innerHTML = "<p>Não foi possível carregar o catálogo de leis. Verifique a conexão e recarregue a página.</p>"; return }
  lerFixas(); montarAlias(); montarSeletor(); mostrarLista(); abas(); menuLeis(); rota();
});
