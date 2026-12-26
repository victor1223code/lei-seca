# Lei Seca

117 normas federais em um só site, por ramo do Direito, com o texto compilado do Planalto, sem reescrita.

Para ver agora, sem instalar nada: abra `site/index.html` com dois cliques. Funciona sem internet, mas só o site publicado se atualiza sozinho.

## Publicar no GitHub (uma vez)

1. Em github.com, crie um repositório **público** chamado, por exemplo, `lei-seca`.
2. No repositório: **Settings > Pages > Build and deployment > Source: GitHub Actions**. Faça isto antes de enviar os arquivos.
3. Envie esta pasta com o **GitHub Desktop** (são cerca de 260 arquivos, e o envio pelo navegador aceita até 100 por vez). Não esqueça a pasta `.github`.
4. Abra a aba **Actions** e espere o sinal verde. O endereço será `https://SEU-USUARIO.github.io/lei-seca/`.
5. Ainda em **Actions**, abra "Atualizar e publicar" e clique em **Run workflow**. É o teste decisivo: confirma que o GitHub consegue ler o Planalto.

## Acrescentar uma lei

Copie uma linha parecida em `leis.json` e ajuste:

- `id`: só letras minúsculas e números; vira o endereço (`#cdc-art-6`)
- `sigla`, `nome`, `titulo`, `citacao`, `numero`, `apelidos` (o que se pode digitar na busca)
- `ramo`: um dos códigos de `ramos.json`; `grupo`: subdivisão dentro do ramo
- `url`: a página do Planalto. Compare a data da compilada com a da página completa: **a compilada nem sempre é a mais nova**
- `primeiro` e `ultimo`: numeração esperada; `ausentes`: artigos que a própria página omite

Na próxima atualização, a lei entra se passar nas conferências. Se não passar, o motivo aparece em **Actions**.

## Como a atualização funciona

Todo dia, às 6h17 de João Pessoa (o GitHub pode atrasar), o sistema baixa as páginas oficiais e só publica o que passar por três conferências:

| Conferência | O que impede |
|---|---|
| Integridade | Cada caractere da página oficial precisa estar na saída, na mesma ordem, segundo duas leituras independentes. Não pode ser dispensada. |
| Numeração | Artigo faltando, repetido ou fora de ordem; página cortada ou em manutenção. |
| Mudança incomum | Artigo que desaparece, ou mais de 60 artigos alterados de uma vez. |

Se algo falhar, só aquela lei fica na versão anterior, com aviso no topo, e a execução fica vermelha em **Actions**.

**Lei retida:** leia o motivo na execução e compare com a página do Planalto. Se a mudança for real, use **Run workflow** e escreva o `id` da lei em "aceitar" (`cc`, por exemplo).

**Compilada defasada:** se o Planalto alterar a página completa e esquecer a compilada, o site avisa o leitor.

## Texto riscado

A página oficial risca o que perdeu vigência. O site distingue três casos:

- **Redação superada** (há outra no lugar): fica recolhida; o botão "Mostrar", no topo da lei, a exibe.
- **Dispositivo riscado sem substituto** (revogado ou inconstitucional): aparece sempre, riscado.
- **Palavras riscadas dentro de texto vigente** (ex.: CLT, art. 790-B): aparecem sempre, riscadas. Ao copiar, saem entre colchetes.

## O que muda em relação à página do Planalto

- O ordinal sobrescrito (`1` + `o` elevado) aparece como `1º`.
- Espaços repetidos são reduzidos a um.
- Fonte, cor e recuo são do site. Erros de digitação da fonte são mantidos.
- Se o Planalto publicou uma tabela como lista (anexos do Simples), ela continua como lista.

## Limites

- O texto compilado não tem valor oficial: não substitui o publicado no DOU.
- O site fica tão atual quanto o Planalto.
- Redação ainda em *vacatio legis* pode já constar do texto. Por isso as notas "Vigência", "Vide" e de ADI não podem ser ocultadas.
- Fora do site: a Lei Uniforme de Genebra (Decreto 57.663/1966), cuja página no Planalto não traz o texto da lei, e o Código de Ética da OAB, que não é publicado lá.

## Arquivos

- `leis.json` e `ramos.json`: relação das leis e dos ramos
- `extrator.py`: transforma a página oficial em dados e confere a integridade
- `atualizar.py`: baixa, confere, compara e grava
- `testes.py`: testa o extrator, inclusive com adulterações propositais
- `fonte/`: última página oficial aceita, sem alteração (compactada)
- `site/`: o que vai ao ar

No seu computador: `pip install -r requirements.txt` e depois `python atualizar.py`.
