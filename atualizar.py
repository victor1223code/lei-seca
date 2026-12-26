"""Consulta o Planalto, confere a integridade e atualiza os dados do site.

    python atualizar.py                 consulta todas as leis e atualiza o que mudou
    python atualizar.py --local         refaz os dados a partir das páginas em fonte/
    python atualizar.py --aceitar cc    aceita uma alteração do CC retida para revisão

Regra geral: na dúvida, o site mantém a versão anterior e o programa termina com erro.
A conferência de integridade não pode ser dispensada, nem com --aceitar.
"""
import argparse
import datetime as dt
import email.utils
import gzip
import hashlib
import json
import pathlib
import re
import sys
import time
import urllib.request

import html as H

import extrator as X

RAIZ = pathlib.Path(__file__).parent
FONTE, DADOS = RAIZ / "fonte", RAIZ / "site" / "dados"
AGENTE = "Mozilla/5.0 (compatible; LeiSeca/1.0; consulta diaria de legislacao)"
LIMITE_ALTERADOS = 60       # mais artigos alterados que isso de uma vez: revisão humana


def agora():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def data_da_pagina(url):
    """Last-Modified de uma página, sem baixá-la; None se não existir ou não responder."""
    try:
        r = urllib.request.Request(url, headers={"User-Agent": AGENTE}, method="HEAD")
        with urllib.request.urlopen(r, timeout=30) as resp:
            m = resp.headers.get("Last-Modified")
            return email.utils.parsedate_to_datetime(m) if m else None
    except Exception:
        return None


# O firewall do Planalto acrescenta ao fim da página um script com código sorteado a cada acesso.
# Não é texto da lei; sem retirá-lo, todas as páginas pareceriam novas todos os dias.
SORTEADO = re.compile(rb'<script id="f5_cspm">.*?</script>', re.S)


def baixar(url, tentativas=4):
    erro = None
    for k in range(tentativas):
        try:
            r = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept-Language": "pt-BR"})
            with urllib.request.urlopen(r, timeout=60) as resp:
                corpo = resp.read()
                tam = resp.headers.get("Content-Length")
                if tam and resp.headers.get("Content-Encoding") is None and int(tam) != len(corpo):
                    raise IOError(f"download incompleto ({len(corpo)} de {tam} bytes)")
                corpo = SORTEADO.sub(b"", corpo)
                mod = resp.headers.get("Last-Modified")
                return corpo, (email.utils.parsedate_to_datetime(mod).isoformat() if mod else None)
        except Exception as e:                       # rede instável: tenta de novo, com espera crescente
            erro = e
            if k + 1 < tentativas:
                time.sleep(5 * 3 ** k)
    raise IOError(f"não foi possível baixar {url}: {erro}")


# ---------------------------------------------------------------- arquivos .js de dados
def ler_js(arq):
    """Os dados são .js (e não .json) para o site abrir também direto do disco, sem servidor."""
    if not arq.exists():
        return None
    t = arq.read_text("utf-8")
    return json.loads(t[t.index("(") + 1:t.rindex(")")])


def _j(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def gravar_js(arq, funcao, obj, lista=None):
    """Um item por linha: o histórico do Git mostra exatamente qual dispositivo mudou."""
    cab = {k: v for k, v in obj.items() if k != lista}
    if lista:
        corpo = _j(cab)[:-1] + ("," if cab else "") + ('"%s":[\n' % lista) + ",\n".join(_j(i) for i in obj[lista]) + "\n]}"
    else:
        corpo = _j(cab)
    tmp = arq.with_suffix(".tmp")
    tmp.write_text(f"{funcao}({corpo});\n", "utf-8", newline="\n")
    tmp.replace(arq)


# ---------------------------------------------------------------- comparação entre versões
def texto(b):
    return H.unescape(re.sub(r"</?(?:a|b|i|s|sup|span)\b[^<>]*>", "", b["h"]))


def por_artigo(blocos):
    """{id: (número, texto integral do artigo, texto sem notas)}"""
    arts, atual, rub = {}, None, []
    for b in blocos:
        if b["t"] in ("cab", "nome", "pre", "fim", "indice"):
            atual, rub = None, []
        elif b.get("pro"):
            atual = None
            rub.append(texto(b))
        elif b["t"] == "art":
            atual = b["id"]
            arts[atual] = [b["n"], rub + [texto(b)]]
            rub = []
        elif atual:
            arts[atual][1].append(texto(b))
    return {k: (n, "\n".join(t), "\n".join(X._sem_notas(x) for x in t)) for k, (n, t) in arts.items()}


def comparar(antes, depois):
    a, d, out = por_artigo(antes), por_artigo(depois), []
    for k in d:
        if k not in a:
            out.append({"id": k, "n": d[k][0], "tipo": "incluído", "antes": "", "depois": d[k][1]})
        elif a[k][1] != d[k][1]:
            tipo = "alterado" if a[k][2] != d[k][2] else "nota"
            out.append({"id": k, "n": d[k][0], "tipo": tipo, "antes": a[k][1], "depois": d[k][1]})
    for k in a:
        if k not in d:
            out.append({"id": k, "n": a[k][0], "tipo": "suprimido", "antes": a[k][1], "depois": ""})
    return out


# ---------------------------------------------------------------- processamento de uma lei
class Retida(Exception):
    pass


def processar(lei, bruto, modificado, aceitar):
    arq = DADOS / f"{lei['id']}.js"
    velho = ler_js(arq)
    blocos = X.extrair(bruto, lei)
    erros, total = X.conferir_integridade(bruto, blocos)
    if erros:
        raise Retida("INTEGRIDADE: " + erros[0])
    erros = X.conferir_sequencia(blocos, lei)
    blocos = X.limpar(blocos)
    if velho and velho["blocos"] == blocos:      # idêntico ao que já está no ar (inclusive o que foi aceito antes)
        return [], "sem mudança no texto"
    if erros and not aceitar:
        raise Retida("NUMERAÇÃO: " + "; ".join(erros[:5]))
    mud = comparar(velho["blocos"], blocos) if velho else []
    sup = [m["n"] for m in mud if m["tipo"] == "suprimido"]
    if not aceitar and (sup or len(mud) > LIMITE_ALTERADOS):
        raise Retida(f"MUDANÇA INCOMUM: {len(mud)} artigos diferentes; suprimidos: {', '.join(sup[:10]) or 'nenhum'}")
    gravar_js(arq, "LEI", {
        "id": lei["id"], "sigla": lei["sigla"], "nome": lei["nome"], "titulo": lei["titulo"], "citacao": lei["citacao"],
        "url": lei["url"], "modificado": modificado, "caracteres": total,
        "sha256": hashlib.sha256(bruto).hexdigest(), "ausentes": lei["ausentes"], "blocos": blocos}, "blocos")
    return mud, f"{len(mud)} artigo(s) com diferença" if velho else "carregada pela primeira vez"


def ler_fonte(arq):
    return gzip.decompress(arq.read_bytes())


def gravar_fonte(arq, bruto):
    novo = gzip.compress(bruto, 9, mtime=0)            # mtime=0: mesma página, mesmo arquivo
    if not arq.exists() or arq.read_bytes() != novo:
        arq.write_bytes(novo)


def gravar_catalogo(leis):
    """Tudo o que o menu, a busca de leis e a página Mudanças precisam, sem abrir as leis."""
    itens = []
    for lei in leis:
        d = ler_js(DADOS / f"{lei['id']}.js")
        if not d:
            continue
        it = {k: lei[k] for k in ("id", "sigla", "nome", "titulo", "ramo", "grupo", "apelidos", "numero") if k in lei}
        it["anos"] = X.alterados_por_ano(d["blocos"], dt.date.today().year - 5)
        itens.append(it)
    ramos = json.loads((RAIZ / "ramos.json").read_text("utf-8"))
    gravar_js(DADOS / "catalogo.js", "CATALOGO", {"ramos": ramos, "leis": itens}, "leis")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--local", action="store_true")
    p.add_argument("--aceitar", nargs="*", default=[], metavar="LEI")
    op = p.parse_args()
    aceitar = {a.strip().lower() for x in op.aceitar for a in x.split(",") if a.strip()}
    leis = json.loads((RAIZ / "leis.json").read_text("utf-8"))
    DADOS.mkdir(parents=True, exist_ok=True)
    FONTE.mkdir(exist_ok=True)
    sit = ler_js(DADOS / "situacao.js") or {"leis": {}}
    hist = ler_js(DADOS / "historico.js") or {"entradas": []}
    ruins, iguais, seguidas = [], 0, 0
    for lei in leis:
        s = sit["leis"].setdefault(lei["id"], {})
        arq = FONTE / f"{lei['id']}.html.gz"
        try:
            if op.local:
                bruto, modificado = ler_fonte(arq), s.get("modificado")
            else:
                # três leis seguidas sem resposta: o Planalto está fora do ar; não insiste em cada uma
                bruto, modificado = baixar(lei["url"], 4 if seguidas < 3 else 1)
                time.sleep(0.4)
            seguidas = 0
            mud, msg = processar(lei, bruto, modificado, lei["id"] in aceitar)
            if not op.local:
                gravar_fonte(arq, bruto)
                s["verificado"], s["modificado"] = agora(), modificado
                # o Planalto às vezes atualiza a página completa e esquece a compilada
                s.pop("defasada", None)
                outra = data_da_pagina(lei["completa"]) if lei.get("completa") else None
                if outra and modificado and (outra - dt.datetime.fromisoformat(modificado)).days >= 7:
                    s["defasada"] = outra.isoformat()
                    print(f"{lei['sigla']}: atenção, a página completa é mais nova que a compilada ({outra:%d/%m/%Y})")
            s.pop("problema", None)
            if mud:
                hist["entradas"].insert(0, {"data": agora(), "lei": lei["id"], "mudancas": mud})
            if msg == "sem mudança no texto":
                iguais += 1
            else:
                print(f"{lei['sigla']}: {msg}")
        except (Retida, IOError, UnicodeDecodeError, ValueError) as e:
            rede = isinstance(e, IOError)
            seguidas += rede
            s["problema"] = "falha na consulta ao Planalto" if rede else "retida para revisão"
            ruins.append(f"{lei['sigla']} ({lei['id']}): {e}")
            print(f"{lei['sigla']}: NÃO ATUALIZADA. {e}", file=sys.stderr)
    print(f"{iguais} lei(s) sem mudança no texto.")
    gravar_js(DADOS / "situacao.js", "SITUACAO", sit)
    gravar_js(DADOS / "historico.js", "HISTORICO", hist, "entradas")
    gravar_catalogo(leis)
    if ruins:
        print("\nO site continua exibindo a versão anterior destas leis:\n- " + "\n- ".join(ruins), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
