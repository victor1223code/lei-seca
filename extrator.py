"""Converte uma página compilada do Planalto em blocos estruturados, sem perder texto.

Princípio: nada é descartado em silêncio. Todo caractere visível da página vira um
bloco, e `conferir_integridade` compara a saída com uma segunda leitura da mesma
página, feita por outro analisador. Se diferirem em um único caractere, há erro.
"""
import html as H
import re
import unicodedata
from html.parser import HTMLParser

import html5lib

BLOCO = set("p div h1 h2 h3 h4 h5 h6 table tr td th tbody thead center blockquote ul ol li dl dt dd hr pre body form address dir menu".split())
INVISIVEL = {"script", "style", "title", "head", "noscript", "template"}

# ---------------------------------------------------------------- padrões
ROM = r"[IVXLCDM]+"
CAB = re.compile(
    r"^\W*(P ?A ?R ?T ?E|LIVRO|SUBT[ÍI]TULO|T[ÍI]TULO|CAP[ÍI]TULO|SUBSE[ÇC][ÃA]O|S ?E[ÇC][ÃA]O)\s*"
    r"((?<=\s)G ?E ?R ?A ?L|(?<=\s)E ?S ?P ?E ?C ?I ?A ?L|(?<=\s)COMPLEMENTAR|(?<=\s)[ÚU]NIC[OA]|(?<=\s)(?:PRIMEIR|SEGUND|TERCEIR|QUART|QUINT|SEXT|S[ÉE]TIM)[OA]|"
    + ROM + r"(?:\s?-\s?[A-Z]{1,2})?)(?=\W|$)", re.I)
NIVEL = {"PARTE": 1, "LIVRO": 2, "TITULO": 3, "SUBTITULO": 4, "CAPITULO": 5, "SECAO": 6, "SUBSECAO": 7}
ADCT = re.compile(r"^ATO DAS DISPOSIÇÕES CONSTITUCIONAIS TRANSITÓRIAS$")
# "Ar. 337", "At. 248", "Art. . 177" e "Art. 5 7." são erros de digitação da fonte: reconhecidos, não corrigidos
ART = re.compile(r"^((?:Artigos?|ARTIGOS?|Arts?|ARTS?|A[rt](?=\.))\s*(?:\.\s*)*(\d \d(?=\.\s*\()|\d{1,3}(?:\.\d{3})+|\d+)\s*(?:[ºo°](?![a-zà-ú]))?(?:[-–]([A-Z]{1,2}(?:-[A-Z]{1,2})*)(?![A-Za-zÀ-ú])|(?<=\d)([A-Z])(?=\.))?\s?[.\-–]?)")
FAIXA = re.compile(r"^Arts?\s*\.?\s*([\d.]+?)\.?\s*[ºo°]?\s*(a|e)\s+(?:Arts?\.?\s*)?([\d.]*\d)\s*[ºo°]?\.?\s*\(?\s*\(Revogad", re.I)
PAR = re.compile(r"^((?:§§?\s*\d+\s*[ºo°]?(?:[-–][A-Z]{1,2}(?![A-Za-zÀ-ú]))?|Par[áa]grafo [úu]nico)\s?[.\-–]?|\d{1,2}\s?º(?=\s+[A-ZÀ-Ú]))", re.I)
# "Il", "Vl" e "Ill" são erros de digitação da fonte (L minúsculo no lugar de I); reconhecidos, não corrigidos
INC = re.compile(r"^((?:" + ROM + r"|[IVX]+l+)(?:\s?-\s?[A-Z]{1,2}(?=\s?[-–—]))?\s?(?:[-–—.]|(?=\s)))(?=\s|\S)")
ALI = re.compile(r"^([a-z]{1,2}(?:-[A-Z])?\s?\))")
ITEM = re.compile(r"^(\d{1,2}\s?(?:\.|\)|\s?[-–]))(?=\s)")
NOTA = re.compile(
    r"\(\s*(?:Reda[çc][ãa]o|Inclu[íi]d|Revogad[oa]s?,? (?:pel|tacit)|Revogad[oa] .{0,20}Lei|Vide|Vig[êe]ncia|Renumerad|Acrescid|Acrescentad|Regulament|Produ[çc][ãa]o de efeito|"
    r"Promulga|Parte promulgada|Transformad|Suprimid|Express[ãa]o|Express[õo]es|Alterad|Par[áa]grafo (?:renumerado|inclu)|Artigo (?:renumerado|inclu)|Al[íi]nea|Inciso (?:renum|inclu|acresc)|Vigor|Vetad[oa] pel|Atualiza|Convers[ãa]o)"
    r"[^()]*(?:\([^()]*\)[^()]*)*\)", re.I)
NOTA_LINK = re.compile(r"^\W*(?:Vig[êe]ncia|Regulamento|Produ[çc][ãa]o de efeitos?|Mensagem de veto|Vide\b.*|Promulga[çc][ãa]o.*)\W*$", re.I)
ESSENCIAL = re.compile(r"vig[êe]ncia|vide|produ[çc][ãa]o de efeito|suspens|adi\b|adpf|adc\b|inconstituc|medida provis", re.I)
FIM = re.compile(r"^Este texto não substitui", re.I)
LOCAL = re.compile(r"^(?:Brasília|Rio de Janeiro|Senado Federal)\s*,?\s*(?:em )?,?\s*\d", re.I)


def _dobrar(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", _dobrar(s).lower()).strip("-")


def decodificar(bruto):
    if bruto[:2] in (b"\xff\xfe", b"\xfe\xff"):
        # a Lei 11.340 termina com espaços de um byte só, que em UTF-16 virariam uma fileira de "†"
        bruto = bruto.rstrip(b" ")
        if len(bruto) % 2 and not bruto[-1:].strip(b"\0\r\n"):
            bruto = bruto[:-1]
        return bruto.decode("utf-16")
    if bruto[:3] == b"\xef\xbb\xbf":
        return bruto.decode("utf-8-sig")
    m = re.search(rb"charset=[\"']?([\w-]+)", bruto[:3000], re.I)
    cs = (m.group(1).decode().lower() if m else "windows-1252")
    if cs in ("iso-8859-1", "iso8859-1", "latin1", "latin-1", "us-ascii"):
        cs = "windows-1252"          # é o que os navegadores fazem
    return bruto.decode(cs)          # erro de codificação interrompe, não substitui


# ---------------------------------------------------------------- leitura 1: árvore HTML5
class Ch:
    """Caractere com atributos: link, sobrescrito, riscado, itálico."""
    __slots__ = ("c", "a", "sup", "s", "i")

    def __init__(self, c, a, sup, s, i):
        self.c, self.a, self.sup, self.s, self.i = c, a, sup, s, i


def _linhas(raiz):
    """Percorre a página e devolve [(centralizado, id_paragrafo, [Ch...])]."""
    saida, atual = [], []
    est = {"n": 0, "t": 0}
    pilha_t = []               # tabelas abertas: [id, linha, coluna, colspan, rowspan]

    def fechar(cent):
        # colapsa espaços
        lim, esp = [], True
        for ch in atual:
            if ch.c in "\u200b\ufeff\u00ad":       # invisíveis: passam como estão, sem virar espaço
                lim.append(ch)
            elif ch.c.isspace():
                if not esp:
                    ch.c = " "
                    lim.append(ch)
                    esp = True
            else:
                lim.append(ch)
                esp = False
        while lim and lim[-1].c == " ":
            lim.pop()
        if lim:
            saida.append((cent, est["n"], lim, tuple(pilha_t[-1]) if pilha_t and pilha_t[-1][2] else None))
        atual.clear()

    def andar(e, a, sup, s, i, cent):
        t = e.tag
        if not isinstance(t, str) or t in INVISIVEL:
            return
        est_ = (e.get("style") or "").replace(" ", "").lower()
        bloco = t in BLOCO
        if bloco:
            fechar(cent)
            est["n"] += 1
            al = (e.get("align") or "").lower()
            if al == "center" or t == "center" or "text-align:center" in est_:
                cent2 = True
            elif al or "text-align:" in est_:
                cent2 = False
            else:
                cent2 = cent
        else:
            cent2 = cent
        if t == "br":
            fechar(cent)
        if t == "table":
            est["t"] += 1
            pilha_t.append([est["t"], 0, 0, 1, 1])
        elif t == "tr" and pilha_t:
            pilha_t[-1][1:] = [pilha_t[-1][1] + 1, 0, 1, 1]
        elif t in ("td", "th") and pilha_t:
            vao = lambda k: int(re.sub(r"\D", "", e.get(k) or "") or 1)
            pilha_t[-1][2:] = [pilha_t[-1][2] + 1, vao("colspan"), vao("rowspan")]
        if t == "a" and e.get("href"):
            a = e.get("href")
        if t == "sup":
            sup = True
        if t in ("s", "strike", "del") or "line-through" in est_:
            s = True
        if t in ("i", "em"):
            i = True

        def por(txt):
            for c in txt or "":
                atual.append(Ch(c, a, sup, s, i))
        por(e.text)
        for f in e:
            andar(f, a, sup, s, i, cent2)
            por(f.tail)
        if bloco:
            fechar(cent2)
            est["n"] += 1
        if t == "table" and pilha_t:
            pilha_t.pop()

    andar(raiz, None, False, False, False, False)
    fechar(False)
    return saida


# ---------------------------------------------------------------- texto e marcação
def _ordinais(chs):
    """'1<sup>o</sup>' vira '1º' (mesmo sinal, grafado como símbolo). Única normalização feita."""
    out = []
    for k, ch in enumerate(chs):
        prox = chs[k + 1] if k + 1 < len(chs) else None
        if ch.sup and ch.c in "oa" and not (prox and prox.sup and prox.c.isalpha()):
            j = len(out) - 1
            while j >= 0 and out[j].c == " ":
                j -= 1
            ant = out[j] if j >= 0 else None
            if ant is not None and not ant.sup and (ant.c.isdigit() or (ant.c in "nN" and (j == 0 or not out[j - 1].c.isalpha()))):
                del out[j + 1:]
                ch.c = "º" if ch.c == "o" else "ª"
                ch.sup = False
        out.append(ch)
    return out


def _txt(chs):
    return "".join(c.c for c in chs)


def _marcar(chs, rotulo, base):
    """Gera HTML mínimo: <b> rótulo, <a|span class=n> nota, <sup>, <s>, <i>."""
    t = _txt(chs)
    nota = [None] * len(chs)
    for m in NOTA.finditer(t):
        cl = "v" if ESSENCIAL.search(m.group()) else "n"
        for k in range(*m.span()):
            nota[k] = (m.start(), cl)
    # links avulsos do tipo "Vigência", "Regulamento"
    k = 0
    while k < len(chs):
        if chs[k].a and nota[k] is None:
            j = k
            while j < len(chs) and chs[j].a == chs[k].a:
                j += 1
            if NOTA_LINK.match(t[k:j]):
                for z in range(k, j):
                    nota[z] = (k, "v")
            k = j
        else:
            k += 1
    partes, k = [], 0
    while k < len(chs):
        ch = chs[k]
        chave = (nota[k], ch.a if nota[k] else None, ch.sup, ch.s, ch.i and not nota[k], k < rotulo)
        j = k
        while j < len(chs):
            cj = chs[j]
            if (nota[j], cj.a if nota[j] else None, cj.sup, cj.s, cj.i and not nota[j], j < rotulo) != chave:
                break
            j += 1
        frag = H.escape(t[k:j], quote=False)
        n, a, sup, s, i, rot = chave
        if sup:
            frag = f"<sup>{frag}</sup>"
        if i and frag.strip():
            frag = f"<i>{frag}</i>"
        if s and re.search(r"\w", t[k:j]):
            frag = f"<s>{frag}</s>"
        if n:
            url = _url(a, base)
            frag = f'<a class="{n[1]}" href="{H.escape(url)}">{frag}</a>' if url else f'<span class="{n[1]}">{frag}</span>'
        elif rot:
            frag = f"<b>{frag}</b>"
        partes.append(frag)
        k = j
    return "".join(partes)


def _url(a, base):
    from urllib.parse import urljoin
    if not a or a.startswith("#"):
        return None
    try:
        u = urljoin(base, a.strip())
    except ValueError:
        return None
    return u if u.startswith(("http://", "https://")) else None


NOTA_ABERTA = re.compile(r"^\(\s*(?:Reda[çc]|Inclu[íi]d|Revogad|Vide|Renumerad|Acrescid)[^()]*$", re.I)      # nota sem o parêntese final
PENALIDADE = re.compile(r"^\W*(?:Pena|Penas|Infração|Penalidades?|Medidas? administrativas?|Multa|Sanção)\b", re.I)


def _sem_notas(t):
    if NOTA_ABERTA.match(t):
        return ""
    return re.sub(r"\s+", " ", NOTA.sub("", t)).strip()


def _num(s):
    return int(s.replace(".", "").replace(" ", ""))


# ---------------------------------------------------------------- estrutura
ABRE_CIT = re.compile(r"^[“\"‘'][\s“\"]*(?:Art|§|Par[áa]grafo|CAP[ÍI]TULO|Cap[íi]tulo|T[ÍI]TULO|LIVRO|SE[ÇC][ÃA]O|Se[çc][ãa]o|Subse|ANEXO|[IVXLC]+\s*[-–]|[a-z]\))")
FECHA_CIT = re.compile(r"”|[\"’'´]\s*\.?\s*(?:\(NR\))?\s*(?:\(.*\))?\s*$|\(NR\)\W*$")
ANEXO = re.compile(r"^\W*(ANEXOS?|TABELAS? ANEXAS?|LISTA DE SERVIÇOS)\b", re.I)


def _riscado(chs, t):
    """Verdadeiro se todo o texto, fora notas de redação e links, está riscado na fonte."""
    if any(c.c.isalnum() for c in chs) and all(c.s for c in chs if c.c.isalnum()):
        return True
    fora = set()
    for m in NOTA.finditer(t):
        fora.update(range(*m.span()))
    letras = [c for k, c in enumerate(chs) if c.c.isalnum() and k not in fora and not (c.a and not c.s)]
    if not letras or all(c.s for c in letras):
        return bool(letras)
    # às vezes só o rótulo ("Art. 61-D.", "§ 2º") ficou sem risco
    for rx in (ART, PAR, INC, ALI):
        m = rx.match(t)
        if m:
            resto = [c for k, c in enumerate(chs) if k >= m.end(1) and c.c.isalnum() and k not in fora and not (c.a and not c.s)]
            return len(resto) > 2 and all(c.s for c in resto)
    return False


def _cadeia(linhas, lei, ini, fim):
    """Decide o que cada 'Art.' é: 'art' (dispositivo da lei), 'old' (redação riscada) ou 'cit' (outra lei).

    A sequência da própria numeração resolve: um art. 1.783-A entre os arts. 116 e 117 só pode ser citação.
    """
    cand = []
    for i in range(ini, fim):
        t = linhas[i]["t"]
        m = ART.match(t)
        if m and not (linhas[i]["cit"]):
            cand.append((i, _num(m.group(2)), m.group(3) or m.group(4) or "", linhas[i]["r"], FAIXA.match(t)))
    aus, ult, out, cad = lei.get("ausentes", []), lei.get("primeiro", 1) - 1, {}, []
    for k, (i, n, l, r, fx) in enumerate(cand):
        prox = ult + 1
        while prox in aus:
            prox += 1
        if n in (ult, prox) or (n > prox and n - ult <= 20 and not any(c[1] == prox for c in cand[k + 1:])):
            cad.append((i, f"{n}-{l}", r))
            ult = _num(fx.group(3)) if fx else n
        else:
            out[i] = "cit"
    vivos = {c for _, c, r in cad if not r}
    ultimo = {c: i for i, c, r in cad if r}
    for i, c, r in cad:
        out[i] = "art" if not r or (c not in vivos and ultimo[c] == i) else "old"
    return out


def extrair(bruto, lei):
    """Devolve lista de blocos {t: tipo, h: html, ...} na ordem da fonte.

    r=1 marca redação riscada na fonte; o site a guarda, mas só a mostra a pedido.
    """
    raiz = html5lib.parse(decodificar(bruto), treebuilder="etree", namespaceHTMLElements=False).find("body")
    linhas = []
    for c, n, chs, tab in _linhas(raiz):
        chs = _ordinais(chs)
        t = _txt(chs)
        linhas.append({"cent": c, "n": n, "chs": chs, "t": t, "sem": _sem_notas(t), "tab": tab, "r": _riscado(chs, t), "cit": False})

    # onde começa e termina o corpo (nos decretos que aprovam um texto, ele começa no anexo)
    ini = 0
    if lei.get("inicio"):
        rx = re.compile(lei["inicio"])
        ini = next((i for i, l in enumerate(linhas) if rx.search(l["t"])), None)
        if ini is None:
            raise ValueError("marco inicial do texto não encontrado")
    fim = len(linhas)
    if lei["id"] != "cf":
        rx = re.compile(lei["fim"]) if lei.get("fim") else None
        viu = False
        for i in range(ini, len(linhas)):
            t = linhas[i]["t"]
            viu = viu or bool(ART.match(t))
            if viu and (rx.search(t) if rx else (FIM.match(t) or (LOCAL.match(t) and re.search(r"Independ|Rep[úu]blica|\d{4}\W*$", t)))):
                fim = i
                break

    # trechos entre aspas que reproduzem outra lei
    i, vista = ini, 0
    while i < fim:
        t = linhas[i]["t"]
        if ART.match(t):
            vista = _num(ART.match(t).group(2))
        if ABRE_CIT.match(t):
            for j in range(i, min(fim, i + 400)):
                if FECHA_CIT.search(linhas[j]["t"][1 if j == i else 0:]):
                    break
                prox = ART.match(linhas[j]["t"])
                if j > i and (ABRE_CIT.match(linhas[j]["t"]) or (prox and _num(prox.group(2)) == vista + 1)):
                    j -= 1
                    break
            else:
                j = i
            for z in range(i, j + 1):
                linhas[z]["cit"] = True
            i = j + 1
        else:
            i += 1
    papel = _cadeia(linhas, lei, ini, fim)

    B, fase = [], "pre"        # pre -> corpo -> fim -> anexo | indice
    alter, ult = "art", 0      # alter vira 'adct' no ADCT
    ids, cab, par_cab, citando = set(), None, None, False

    def novo(t, chs, corte=0, **k):
        b = {"t": t, "h": _marcar(chs, corte, lei["url"]), "_x": _txt(chs), **k}
        if atual["r"] and fase != "pre":
            b["r"] = 1
        if atual["tab"] and t not in ("cab", "nome", "art"):
            b["tb"] = list(atual["tab"])
        B.append(b)
        return b

    def unico(i):
        base, n = i, 2
        while i in ids:
            i, n = f"{base}-{n}", n + 1
        ids.add(i)
        return i

    if lei["id"] == "cf":      # o ADCT recomeça a numeração
        marco = next(i for i, l in enumerate(linhas) if ADCT.match(l["sem"]))
        papel = _cadeia(linhas, lei, 0, marco)
        papel.update(_cadeia(linhas, {"primeiro": 1}, marco, len(linhas)))

    for pos, atual in enumerate(linhas):
        cent, npar, chs, t, semn, riscado = atual["cent"], atual["n"], atual["chs"], atual["t"], atual["sem"], atual["r"]
        if pos < ini:
            novo("pre", chs)
            continue
        if fase == "indice":
            novo("indice", chs)
            continue
        if lei["id"] == "cf" and ADCT.match(semn):
            fase, alter = "corpo", "adct"
            cab = novo("cab", chs, nivel=1, rot="ADCT", nome=semn, id=unico("adct"))
            par_cab = npar
            cab["fechado"] = True
            continue
        if pos == fim:
            fase, cab, citando = "fim", None, False
        if fase in ("fim", "anexo"):
            if ANEXO.match(t) and len(semn) < 200 and not riscado:
                fase = "anexo"
                ma_ = re.match(r"^\W*(ANEXOS?(?:\s+(?:[ÚU]NICO|" + ROM + r"|\d+)(?=\W|$))?)\s*(.*)$", semn, re.I)
                rot_, nome_ = (ma_.group(1), ma_.group(2).strip(" -–.")) if ma_ else (semn[:90], "")
                novo("cab", chs, nivel=1, rot=rot_, nome="" if re.match(r"^\(?d?[aà] Lei", nome_, re.I) else nome_[:90], id=None)
            elif fase == "fim" and (CAB.match(t) or re.match(r"^ÍNDICE$", semn)) and lei["id"] == "cc":
                fase = "indice"
                novo("indice", chs)
            else:
                novo("fim" if fase == "fim" else "txt", chs, **({"cent": 1} if cent and fase == "anexo" else {}))
            continue
        if riscado and fase == "corpo" and papel.get(pos) != "art":
            # redação anterior, conservada mas fora do sumário e da numeração
            for tp, rx in (("old", ART), ("par", PAR), ("inc", INC), ("ali", ALI), ("item", ITEM)):
                m = rx.match(t)
                if m:
                    b = novo(tp, chs, m.end(1))
                    if tp == "old":
                        b["_k"] = f"{_num(m.group(2))}-{m.group(3) or m.group(4) or ''}"
                    break
            else:
                novo("txt", chs, **({"cent": 1} if cent else {}))
            continue
        ma = ART.match(t) if papel.get(pos) == "art" else None
        if fase == "corpo" and (atual["cit"] or papel.get(pos) == "cit"):
            citando = papel.get(pos) == "cit" and not FECHA_CIT.search(t)
            novo("cit", chs)
            cab = None
            continue
        if citando:            # citação sem aspas de abertura: vai até as aspas de fechamento ou o próximo artigo da lei
            if ma:
                citando = False
            else:
                novo("cit", chs)
                citando = not FECHA_CIT.search(t)
                continue
        # ---- cabeçalhos
        tn = unicodedata.normalize("NFC", t)      # há acentos gravados como sinal separado
        mc = CAB.match(tn)
        if mc and (cent or t.upper() == t or len(semn) < 160) and not (fase == "pre" and "ÍNDICE" in t):
            fase = "corpo"
            tipo = slug(mc.group(1).replace(" ", "")).upper()
            rot = re.sub(r"\s+", " ", mc.group(0)).strip()
            rot = re.sub(r"^\W+", "", rot)
            if re.match(r"^(P A R T E|P ?A)", rot):
                rot = "PARTE " + mc.group(2).replace(" ", "")
            if re.match(r"P A R T E ", t):       # letras espaçadas: separa as duas palavras
                chs[9:10] = [Ch("\u2003", chs[9].a, False, False, False)]
            cab = novo("cab", chs, nivel=NIVEL[tipo], rot=rot, nome=_sem_notas(re.sub(r"^\W+", "", tn[mc.end():])), id=None)
            par_cab = npar
            continue
        if semn == "PREÂMBULO" and lei["id"] == "cf":
            fase = "corpo"
            cab = novo("cab", chs, nivel=3, rot="", nome="PREÂMBULO", id="preambulo")
            cab["fechado"] = True
            continue
        # ---- nome do cabeçalho: linhas seguintes centralizadas, em maiúsculas ou do mesmo parágrafo
        if cab and not cab.get("fechado") and not ma:
            if cab["nome"] and npar != par_cab and cab["nome"].upper() == cab["nome"] and semn.upper() != semn and re.search(r"\w", semn):
                cab = None                      # rubrica logo abaixo do nome do capítulo
        if cab and not cab.get("fechado") and not ma:
            so_nota = not semn or not re.search(r"\w", semn)
            if so_nota or npar == par_cab or cent or (semn.upper() == semn and len(semn) > 6) or (not cab["nome"] and len(semn) < 160 and not PAR.match(t)):
                novo("nome", chs)
                if not so_nota:
                    cab["nome"] = (cab["nome"] + " " + semn).strip()
                continue
        # ---- artigo
        if ma:
            fase, cab = "corpo", None
            n, letra = _num(ma.group(2)), (ma.group(3) or ma.group(4) or "")
            chave = f"{n}{'-' + letra if letra else ''}"
            k = {"id": unico(f"{alter}-{chave.lower()}"), "n": chave}
            f = FAIXA.match(t)
            if f:
                k["ate"] = _num(f.group(3))
            novo("art", chs, ma.end(1), **k)
            continue
        if lei["id"] == "cf" and fase == "corpo" and LOCAL.match(t) and re.search(r"\b1988\.$", t):
            fase, cab = "fim", None
            novo("fim", chs)
            continue
        if fase == "pre":
            novo("pre", chs)
            continue
        # ---- subdivisões
        for tp, rx in (("par", PAR), ("inc", INC), ("ali", ALI), ("item", ITEM)):
            m = rx.match(t)
            if m:
                cab = None
                novo(tp, chs, m.end(1))
                break
        else:
            if atual["tab"]:
                novo("txt", chs, **({"cent": 1} if cent else {}))
                cab = None
            elif cent and semn and semn.upper() == semn and len(semn) > 6 and re.search(r"[A-Z]{4}", semn) and any(papel.get(z) == "art" or CAB.match(linhas[z]["t"]) for z in range(pos + 1, min(pos + 5, len(linhas)))):
                # título sem numeração (ex.: "DISPOSIÇÕES FINAIS" no CP)
                cab = novo("cab", chs, nivel=3, rot="", nome=semn, id=None)
                par_cab = npar
            elif semn and len(semn) < 170 and not re.search(r"[.;:,?!]\W*$", semn) and ";" not in semn and re.match(r"^\W*[A-ZÀ-Ú]", semn) and not PENALIDADE.match(semn):
                novo("rub", chs)
                cab = None
            elif not semn or not re.search(r"\w", semn):
                novo("nota", chs)
            else:
                novo("txt", chs)
                cab = None
    _ligar_antigas(B)
    _sem_substituto(B)
    _ligar_rubricas(B, lei.get("rubricas"))
    if lei.get("titulos_soltos"):      # Lei 9.504: os títulos existem, mas sem "Capítulo" ou numeração
        for b in B:
            if b["t"] == "rub" and b.pop("pro", None):
                b.update(t="cab", nivel=5, rot="", nome=_sem_notas(b["_x"]), id=None)
            elif b["t"] == "art":
                b.pop("rub", None)
    _ids_cabecalhos(B, unico)
    return B


def _sem_substituto(B):
    """r=1: redação riscada que tem substituta (o site a recolhe). r=2: dispositivo riscado sem
    substituto, por revogação ou inconstitucionalidade; precisa continuar visível, ou sumiria sem deixar rastro."""
    ini = [i for i, b in enumerate(B) if b["t"] == "art"] + [len(B)]
    for a, z in zip(ini, ini[1:]):
        if B[a].get("r"):
            continue
        par, inc, vivos, pend = "", "", set(), []
        for b in B[a + 1:z]:
            if b["t"] in ("cab", "nome", "fim", "old") or b.get("pro"):
                if b["t"] != "old":
                    break
                par = None                       # daqui em diante, partes de um artigo antigo
            if par is None or b["t"] not in ("par", "inc", "ali"):
                continue
            m = {"par": PAR, "inc": INC, "ali": ALI}[b["t"]].match(b["_x"])
            r = re.sub(r"[^a-z0-9]", "", _dobrar(m.group(1)).lower()) if m else ""
            if b["t"] == "par":
                par, inc = "/" + r, ""
                pai, end = "", par
            elif b["t"] == "inc":
                inc = "/" + r
                pai, end = par, par + inc
            else:
                pai, end = par + inc, par + inc + "/" + r
            if b.get("r"):
                pend.append((b, pai, end))
            else:
                vivos.add(end)
        antigos = {e for _, _, e in pend if e in vivos}
        ultimo = {e: id(b) for b, _, e in pend}
        for b, pai, end in pend:
            sobe, presa = pai, False
            while sobe:
                presa = presa or sobe in antigos
                sobe = sobe.rpartition("/")[0]
            if end not in vivos and not presa and ultimo[end] == id(b):
                b["r"] = 2


def _ligar_antigas(B):
    """Redações riscadas que antecedem o artigo vigente de mesmo número ficam presas a ele."""
    for i, b in enumerate(B):
        if b["t"] != "art":
            continue
        k = b["n"].partition("-")
        k = f"{k[0]}-{k[2]}"
        j, ini = i - 1, None
        while j >= 0 and (B[j].get("r") or B[j]["t"] == "nota"):
            if B[j]["t"] == "old" and B[j].get("_k") == k:
                ini = j
            j -= 1
        if ini is not None:
            for x in B[ini:i]:
                x["pro"] = 1


def _ligar_rubricas(B, rubricada):
    """A rubrica imediatamente anterior a um artigo pertence a ele (nomen iuris)."""
    if rubricada:       # CP: rubricas longas ou com ponto final escapam ao critério tipográfico
        for a, b in zip(B, B[1:]):
            if a["t"] == "txt" and b["t"] == "art" and len(a["_x"]) < 300 and not a["_x"].startswith("Pena"):
                a["t"] = "rub"
    for i, b in enumerate(B):
        if b["t"] != "art":
            continue
        if i + 1 < len(B) and B[i + 1]["t"] == "rub" and len(b["_x"]) < 16:
            b["rub"] = _sem_notas(B[i + 1]["_x"])      # tratados: "Artigo 5" e, na linha seguinte, o título
        j = i - 1
        while j >= 0 and (B[j]["t"] in ("rub", "nota") or B[j].get("pro")):
            j -= 1
        bl = B[j + 1:i]
        while bl and bl[0]["t"] == "nota":
            bl = bl[1:]
        if any(x["t"] == "rub" for x in bl):
            for x in bl:
                x["pro"] = 1      # prende ao próximo artigo
            b["rub"] = " ".join(_sem_notas(x["_x"]) for x in bl if x["t"] == "rub" and not x.get("r"))


def _ids_cabecalhos(B, unico):
    pilha = []
    for b in B:
        if b["t"] != "cab":
            continue
        b.pop("fechado", None)
        b["nome"] = re.sub(r"\s+(Regulamento|Vig[êe]ncia)$|[”“\"]", "", b["nome"]).strip()
        while pilha and pilha[-1][0] >= b["nivel"]:
            pilha.pop()
        parte = slug(b["rot"] or b["nome"])[:50].strip("-")
        if b.get("id") is None:
            b["id"] = unico("-".join([p for _, p in pilha] + [parte]))
        pilha.append((b["nivel"], parte))


# ---------------------------------------------------------------- leitura 2: conferência
class _Plano(HTMLParser):
    """Leitura independente: só retira as tags, sem montar árvore."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.t, self.fora, self.corpo = [], 0, False

    def handle_starttag(self, tag, attrs):
        if tag in ("body", "table", "p", "div", "center"):     # há páginas com texto antes de <body>
            self.corpo = True
        if tag in ("script", "style", "title"):
            self.fora += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "title") and self.fora:
            self.fora -= 1

    def handle_data(self, d):
        if self.corpo and not self.fora:
            self.t.append(d)


def _nu(s):
    s = re.sub(r"[\s\u200b\ufeff\u00ad]+", "", s)
    return s.replace("º", "o").replace("ª", "a")


def conferir_integridade(bruto, blocos):
    """Lista de erros; vazia se cada caractere da fonte está na saída, na mesma ordem."""
    p = _Plano()
    p.feed(decodificar(bruto))
    p.close()
    fonte = _nu("".join(p.t))
    saida = _nu("".join(H.unescape(re.sub(r"</?(?:a|b|i|s|sup|span)\b[^<>]*>", "", b["h"])) for b in blocos))
    if fonte == saida:
        return [], len(fonte)
    k = next((i for i, (x, y) in enumerate(zip(fonte, saida)) if x != y), min(len(fonte), len(saida)))
    return [f"texto diverge na posição {k} (fonte {len(fonte)}, saída {len(saida)} caracteres): "
            f"fonte «{fonte[max(0,k-40):k+60]}» / saída «{saida[max(0,k-40):k+60]}»"], len(fonte)


def _ord(l):
    return [(len(x), x) for x in l.split("-") if x]


def conferir_sequencia(blocos, lei):
    """Confere a numeração dos artigos: sem saltos nem repetições não explicadas."""
    erros = []
    for alter in ("art", "adct"):
        prev, pl = None, ""
        arts = [b for b in blocos if b["t"] == "art" and b["id"].startswith(alter + "-")]
        for b in arts:
            m = re.match(r"(\d+)(?:-([A-Z-]+))?$", b["n"])
            n, l = int(m.group(1)), m.group(2) or ""
            if prev is not None:
                salto = [x for x in range(prev + 1, n) if not (alter == "art" and x in lei["ausentes"])]
                if (n, l) == (prev, pl) and b["n"] in lei.get("repetidos", []):
                    continue
                ordem = n > prev or (n == prev and l and _ord(l) > _ord(pl))
                # letra só existe depois do artigo-base: "Art. 9º - A sentença" não é "9-A"
                if l and n != prev:
                    ordem = False
                # letras em sequência: depois do 3º-B vem o 3º-C (o K, o W e o Y podem ser omitidos)
                if l and "-" not in l and "-" not in pl and len(l) == 1 and len(pl) <= 1 and ordem:
                    vao = [chr(x) for x in range(ord(pl) + 1 if pl else 65, ord(l)) if chr(x) not in "KWY" and f"{n}-{chr(x)}" not in lei["ausentes"]]
                    if vao:
                        ordem = False
                if salto or not ordem:
                    erros.append(f"{alter}: do {prev}{pl} para o {b['n']}")
            prev, pl = b.get("ate", n), l
        if alter == "art":
            if not arts or int(re.match(r"\d+", arts[0]["n"]).group()) != lei["primeiro"]:
                erros.append("não começa no art. 1º")
            if prev is None or prev < lei["ultimo"]:
                erros.append(f"termina no art. {prev}, antes do {lei['ultimo']}")
        elif lei["id"] == "cf" and (prev or 0) < 138:
            erros.append(f"ADCT termina no art. {prev}")
    return erros


def limpar(blocos):
    return [{k: v for k, v in b.items() if not k.startswith("_")} for b in blocos]


def alterados_por_ano(blocos, desde=2019):
    """{ano: [ids de artigos com nota de redação de norma daquele ano]}, sem redações riscadas."""
    anos, atual = {}, None
    for b in blocos:
        if b["t"] in ("cab", "nome", "pre", "fim", "indice"):
            atual = None
        elif b["t"] == "art":
            atual = b["id"]
        if not atual or b.get("r") or b["t"] == "cit":
            continue
        for m in re.finditer(r'<(a|span) class="n"[^>]*>(.*?)</\1>', b["h"]):
            for a in re.findall(r"\b(20\d\d)\b", re.sub("<[^>]*>", "", m.group(2))):
                if int(a) >= desde and atual not in anos.setdefault(a, []):
                    anos[a].append(atual)
    return {a: anos[a] for a in sorted(anos, reverse=True)}
