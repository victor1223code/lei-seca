"""Testes do extrator contra as páginas guardadas em fonte/. Uso: python testes.py"""
import json
import pathlib
import re
import sys

import atualizar as A
import extrator as X

RAIZ = pathlib.Path(__file__).parent
falhas = feitas = 0


def ok(cond, nome):
    global falhas, feitas
    feitas += 1
    if not cond:
        falhas += 1
        print("FALHA", nome)


leis = json.loads((RAIZ / "leis.json").read_text("utf-8"))
ramos = {r["id"] for r in json.loads((RAIZ / "ramos.json").read_text("utf-8"))}
ok(len({l["id"] for l in leis}) == len(leis), "cada lei tem um código próprio")
por = {}
for lei in leis:
    s = lei["sigla"]
    ok(re.fullmatch(r"[a-z0-9]+", lei["id"]) and lei["ramo"] in ramos, f"{s}: código e ramo válidos")
    arq = RAIZ / "fonte" / f"{lei['id']}.html.gz"
    if not arq.exists():
        continue
    bruto = A.ler_fonte(arq)
    B = X.extrair(bruto, lei)
    por[lei["id"]] = P = {b["id"]: b for b in B if "id" in b}
    ok(not X.conferir_integridade(bruto, B)[0], f"{s}: nenhum caractere perdido, trocado ou deslocado")
    ok(not X.conferir_sequencia(B, lei), f"{s}: numeração sem saltos")
    ok(len(P) == sum("id" in b for b in B), f"{s}: endereços únicos")
    if lei.get("numero"):
        ok(lei["numero"] in re.sub(r"\D", "", " ".join(b["_x"] for b in B if b["t"] == "pre")[:3000]), f"{s}: a página é mesmo a da norma {lei['numero']}")

    # A conferência precisa REPROVAR um texto adulterado, senão não prova nada
    i = next(i for i, b in enumerate(B) if b["t"] == "art" and i + 1 < len(B))
    ok(X.conferir_integridade(bruto, B[:i] + B[i + 1:])[0], f"{s}: detecta a falta de um dispositivo")
    ok(X.conferir_integridade(bruto, B[:i] + [B[i + 1], B[i]] + B[i + 2:])[0], f"{s}: detecta dispositivos trocados de ordem")
    c = dict(B[i], h=re.sub(r">([^<>]*)([aeiou])", r">\1x", B[i]["h"] + ">a", count=1))
    ok(X.conferir_integridade(bruto, B[:i] + [c] + B[i + 1:])[0], f"{s}: detecta uma única letra alterada")
    j = [k for k, b in enumerate(B) if b["t"] == "art" and b["n"].isdigit()]
    j = j[len(j) // 2]
    if not re.match(re.escape(B[j]["n"]) + r"-", next((b["n"] for b in B[j + 1:] if b["t"] == "art"), "")):
        ok(X.conferir_sequencia(B[:j] + B[j + 1:], lei), f"{s}: detecta a falta de um artigo")


def tem(lei, *ids):
    if lei in por:
        for i in ids:
            ok(i in por[lei], f"{lei}: existe {i}")


tem("cf", "art-1", "adct-1", "adct-97")
tem("cp", "art-9", "art-121-a", "art-359-m-a")
tem("clt", "art-1", "art-59-a", "art-177", "art-401-a", "art-922")      # texto anexo ao decreto-lei; "Art. . 177"; "Art. 401A"
tem("ce", "art-248", "art-337")                                        # "At. 248" e "Ar. 337"
tem("lgpd", "art-57", "art-58-b")                                      # "Art. 5 7."
tem("cadh", "art-8")
tem("iss", "art-1")
if "cp" in por:
    ok("art-9-a" not in por["cp"], "CP: 'Art. 9º - A sentença' é o art. 9º, não o 9-A")
    ok(por["cp"]["art-121"].get("rub", "").startswith("Homicídio simples"), "CP: rubrica ligada ao art. 121")
if "lbi" in por:
    ok("art-1783-a" not in por["lbi"], "LBI: artigo do Código Civil citado entre aspas não entra na numeração")
if "clt" in por:
    b = por["clt"]["art-790-b"]
    ok(not b.get("r") and "<s>" in b["h"], "CLT: trecho riscado dentro do art. 790-B continua visível e marcado")

print(f"{feitas} verificações, {falhas} falha(s)")
sys.exit(bool(falhas))
