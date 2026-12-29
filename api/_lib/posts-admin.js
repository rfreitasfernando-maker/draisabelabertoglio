// Leitura e alteração de src/blog/posts/index.js pelo painel /admin.
// Arquivo em api/_lib: a Vercel não o publica como rota (pastas com "_" ficam de fora).
// Só mexe em campos de texto entre aspas simples, no bloco do post indicado; o resto do arquivo fica igual.

const CAMPOS = ['titulo', 'tituloSeo', 'descricao', 'tituloSocial', 'descricaoSocial', 'publicadoEm', 'atualizadoEm'];

const texto = (s) => s.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
const js = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

/** Início e fim do bloco de um post (do `slug:` até o próximo `slug:` ou o fim da lista). */
function bloco(idx, slug) {
  const i = idx.indexOf(`slug: '${slug}',`);
  if (i < 0) throw new Error(`post não encontrado: ${slug}`);
  const j = idx.indexOf("slug: '", i + 10);
  return [i, j < 0 ? idx.length : j];
}

const rx = (nome) => new RegExp(`(\\n(\\s+)${nome}:)\\s*'((?:[^'\\\\]|\\\\.)*)'`);

export function lerPost(idx, slug) {
  const [i, j] = bloco(idx, slug);
  const b = idx.slice(i, j);
  const post = { slug };
  for (const nome of CAMPOS) {
    const m = b.match(rx(nome));
    if (m) post[nome] = texto(m[3]);
  }
  return post;
}

export function listarPosts(idx) {
  return [...idx.matchAll(/slug: '([a-z0-9-]+)',/g)].map((m) => lerPost(idx, m[1]));
}

/** Categoria de cada post, lida de src/blog/categorias.js: { slug do post: nome da categoria }. */
export function categoriasDosPosts(arquivo) {
  const mapa = {};
  for (const m of arquivo.matchAll(/slug: '([^']+)',\s*nome: '((?:[^'\\]|\\.)*)'[\s\S]*?posts: \[([\s\S]*?)\]/g)) {
    for (const p of m[3].matchAll(/'([a-z0-9-]+)'/g)) mapa[p[1]] = texto(m[2]);
  }
  return mapa;
}

/** Troca um campo existente do post. Textos longos de descrição ficam na linha de baixo, como no resto do arquivo. */
export function trocarCampo(idx, slug, nome, valor) {
  if (!CAMPOS.includes(nome)) throw new Error(`campo não editável: ${nome}`);
  const [i, j] = bloco(idx, slug);
  const b = idx.slice(i, j);
  const m = b.match(rx(nome));
  if (!m) throw new Error(`campo ${nome} não encontrado em ${slug}`);
  const recuo = m[2];
  const linhaUnica = `${m[1]} ${js(valor)}`;
  const novo =
    nome.startsWith('descricao') && (recuo + nome + valor).length > 100 ? `${m[1]}\n${recuo}  ${js(valor)}` : linhaUnica;
  return idx.slice(0, i) + b.slice(0, m.index) + novo + b.slice(m.index + m[0].length) + idx.slice(j);
}

/** Data de hoje em São Paulo, AAAA-MM-DD. */
export function hojeEmSaoPaulo() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

/** Data e hora em São Paulo, "2026-12-29 14:05" (registro interno do painel). */
export function agoraEmSaoPaulo() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/**
 * Confere o HTML do post antes de gravar. Devolve a lista de problemas (vazia = pode gravar).
 * `original` é o HTML de antes, para comparar o que não pode sumir.
 */
export function conferirHtml(html, original) {
  const erros = [];
  // Scripts que já existiam (a calculadora do IMC) podem ficar, desde que idênticos; script novo não entra.
  const scripts = (s) => s.match(/<script\b[\s\S]*?<\/script>/gi) || [];
  const antes = scripts(original);
  let semScripts = html;
  for (const s of scripts(html)) {
    if (antes.includes(s)) semScripts = semScripts.replace(s, '');
  }
  if (/<\s*(script|iframe|object|embed|form|style|link|meta)\b/i.test(semScripts)) erros.push('o texto tem um elemento que não é permitido (script, iframe, form ou style)');
  if (/\son[a-z]+\s*=/i.test(semScripts)) erros.push('o texto tem um atributo de evento (onclick e parecidos)');
  if (/javascript:/i.test(semScripts)) erros.push('o texto tem um link "javascript:"');
  if (scripts(html).length !== antes.length) erros.push('a calculadora do post foi alterada');
  const conta = (s, re) => (s.match(re) || []).length;
  const ctaAntes = conta(original, /<aside class="post-cta"/g);
  if (conta(html, /<aside class="post-cta"/g) !== ctaAntes) erros.push(`os boxes de agendamento mudaram (eram ${ctaAntes})`);
  if (original.includes('<section class="post-faq">') && !html.includes('<section class="post-faq">')) erros.push('a seção de perguntas frequentes sumiu');
  const faqAntes = conta(original, /<details>/g);
  const faqDepois = conta(html, /<details>/g);
  if (faqDepois < faqAntes) erros.push(`perguntas frequentes removidas (eram ${faqAntes}, ficaram ${faqDepois})`);
  if (conta(html, /<summary><h3>[^<]*\?<\/h3><\/summary>/g) !== faqDepois) erros.push('toda pergunta da FAQ precisa terminar com "?"');
  if (html.trim().length < 0.5 * original.trim().length) erros.push('o texto ficou com menos da metade do tamanho original');
  return erros;
}
