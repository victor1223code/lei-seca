# Lei Seca

117 normas federais em um só site, por ramo do Direito, com o texto compilado do Planalto, sem reescrita.

Para ver agora, sem instalar nada: abra `site/index.html` com dois cliques. Funciona sem internet, mas só o site publicado se atualiza sozinho.

## Usar

- **Busca (tecla `/`):** `cdc 6 VIII` leva ao inciso; `boa-fé` procura a expressão.
- **Largura do texto:** os três botões ao lado da busca (estreita, média, página inteira). A escolha fica guardada no navegador.
- **Menu de leis e sumário:** o botão **Menu**, no canto esquerdo, ou a tecla `M` recolhe e reabre.
- **Letra, notas, riscados e aparência:** botão **Leitura**.
- **Fixar uma lei no alto:** o marcador ao lado do nome, no menu.

## Atualizar o site com arquivos novos

1. GitHub Desktop: **Fetch origin** e, se aparecer, **Pull origin**.
2. **Repository > Show in Explorer** e cole os arquivos novos, aceitando substituir.
3. Escreva um resumo em Summary, clique em **Commit to main** e em **Push origin**.
4. Espere o sinal verde em **Actions** e recarregue o site com Ctrl+F5.

## Publicar no GitHub (uma vez)

A ordem importa: o Pages precisa estar ligado antes do envio dos arquivos.

1. **Programas.** Crie a conta em github.com, instale o GitHub Desktop (desktop.github.com) e entre com a conta: **File > Options > Accounts > Sign in**.
2. **Repositório vazio.** No GitHub Desktop: **File > New repository**. Name: `lei-seca`. Marque **Initialize this repository with a README**. Deixe Git ignore e License em None. **Create repository**.
3. **Publicar o vazio.** Clique em **Publish repository**, **desmarque Keep this code private** e confirme.
4. **Ligar o Pages.** **Repository > View on GitHub**. No site: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
5. **Copiar os arquivos.** No GitHub Desktop: **Repository > Show in Explorer**. Extraia o zip em outro lugar, abra a pasta até ver `leis.json`, selecione tudo (Ctrl+A), copie e cole na pasta que o GitHub Desktop abriu. Aceite substituir os arquivos repetidos.
6. **Enviar.** De volta ao GitHub Desktop, a aba Changes mostra 255 arquivos. Escreva `Projeto completo` em Summary, clique em **Commit to main** e depois em **Push origin**.
7. **Conferir.** No site do GitHub, aba **Actions**: espere o sinal verde. O endereço é `https://SEU-USUARIO.github.io/lei-seca/`.
8. **Teste decisivo.** Em **Actions**, à esquerda, **Atualizar e publicar > Run workflow > Run workflow** (campo "aceitar" vazio). Verde: o GitHub consegue ler o Planalto e a rotina diária está funcionando.

O repositório é público: não coloque nessa pasta nenhum documento de cliente ou do escritório.

**Antes de alterar qualquer arquivo no computador**, clique em **Fetch origin** e **Pull origin** no GitHub Desktop, porque o robô grava no repositório todo dia.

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

- **Redação superada** (há outra no lugar): fica recolhida; o botão "Mostrar riscados", no topo da lei, a exibe.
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
- `fonte/`: última página oficial aceita, compactada; retira-se apenas o script que o firewall do Planalto injeta
- `site/`: o que vai ao ar

No seu computador: `pip install -r requirements.txt` e depois `python atualizar.py`.
