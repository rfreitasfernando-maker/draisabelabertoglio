# Regras editoriais do site

Este arquivo define como as datas e a autoria funcionam no site draisabelabertoglio.com.br. Valem para toda alteração, feita à mão ou por script.

## Datas de atualização

A data de atualização diz ao leitor e ao Google quando o conteúdo médico foi revisado. Por isso, ela só muda quando o conteúdo muda de verdade.

**Muda a data:**
- seção nova;
- dado clínico novo ou corrigido (valores, doses de referência, resultados de estudo, regras da Anvisa);
- referência científica nova;
- reescrita de trechos com mudança de sentido;
- pergunta nova na FAQ com informação médica.

**Não muda a data:**
- inserir, trocar ou remover um link interno;
- trocar o endereço, o bairro ou outros dados de contato;
- ajustar a FAQ local ("Onde fazer… em São Paulo?");
- correção de digitação ou de uma palavra;
- mudanças de layout, componente, estilo, imagem de capa ou schema;
- mudanças de title, meta description ou H1 sem mudança no texto médico.

**Nunca voltar uma data para trás.** Se uma data foi alterada sem motivo, ela fica como está e passa a valer a regra acima.

## Onde cada data fica

O sitemap e o JSON-LD leem a mesma data da página. Não existe data de build ou de commit no sitemap.

| Página | Campo | Usado em |
|---|---|---|
| Post do blog | `atualizadoEm` em `src/blog/posts/index.js` | "Última atualização em" visível, `dateModified` e `lastReviewed` do JSON-LD, `<lastmod>` do sitemap |
| Página de serviço | `revisadoEm` em `src/servicos/index.js` | "Revisado por … em" visível, JSON-LD, sitemap |
| Página avulsa (consultório no Paraíso) | `atualizadoEm` em `src/paginas/index.js` | data visível, JSON-LD, sitemap |
| Página inicial | `HOME_REVISADA_EM` em `src/lib/schema.js` | "Conteúdo revisado em" visível, JSON-LD, sitemap |
| /blog e páginas de categoria | a data mais recente entre os posts listados | sitemap |

A data de publicação (`publicadoEm`) nunca muda.

## Autoria

- Todo post mostra a autora com nome, CRM e RQE, "Escrito e revisado por" no topo e "Escrito por" com as datas no fim.
- No JSON-LD, `author` e `reviewedBy` apontam para a pessoa (`Person`, `@id` …/#isabela-bertoglio).
- A pessoa trabalha (`worksFor`) no consultório (`Physician`, …/#dra-isabela) e na clínica (`MedicalClinic`, …/#clinica), que são tipos de organização.
- O mesmo `@id` vale em todas as páginas. Os dados ficam em `src/lib/schema.js`.

## Endereço

O endereço é sempre igual ao da ficha do Google: Rua Teixeira da Silva, 54, conj. 81/82, Bela Vista, São Paulo – SP, 04002-030. Referências de proximidade ("perto do metrô Paraíso") podem ficar.

## Painel de edição (/admin)

Em https://www.draisabelabertoglio.com.br/admin dá para editar o texto, o H1, o title e a meta description dos posts. O botão **Atualizar** faz o seguinte:
- grava a mudança no GitHub, num único commit "Painel: /blog/…";
- espera a Vercel republicar o post;
- avisa o Bing.

O pedido de indexação no Google continua sendo feito à mão, no Search Console.

- A data de atualização só muda quando a caixa "Mudança de conteúdo médico" é marcada, seguindo a regra acima.
- Os boxes de agendamento e a calculadora do IMC não são editáveis pelo painel.
- O painel não salva se uma pergunta da FAQ sumir, se uma pergunta não terminar com "?" ou se o texto ganhar script.
- O painel precisa de duas variáveis na Vercel: `ADMIN_SENHA` e `GITHUB_TOKEN`. O token é um fine-grained token do GitHub, só deste repositório, com permissão Contents: Read and write.
- Estrela (★) na lista do painel: marca os posts já revisados. Todo post salvo pelo painel ganha a estrela e o registro "Editado no painel em …". A estrela também pode ser ligada ou desligada à mão. Isso fica só em `painel/marcas.json`, que não vai para o site e não muda a data do post. Um commit que só muda esse arquivo não republica o site (`ignoreCommand` no vercel.json).
- O painel grava direto no `main`. Antes de editar o repositório no computador, faça `git pull`.
