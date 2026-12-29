// Painel de edição do blog (/admin): lê e grava os posts direto no GitHub. A Vercel republica o site a cada commit.
//
// Variáveis de ambiente (Vercel → Settings → Environment Variables):
//   ADMIN_SENHA   senha do painel (longa, só para quem edita)
//   GITHUB_TOKEN  token "fine-grained" do GitHub com acesso só a este repositório, permissão Contents: Read and write
//
// Ações (sempre com o cabeçalho x-admin-senha):
//   GET  /api/admin?acao=posts            lista dos posts
//   GET  /api/admin?acao=post&slug=…      campos e HTML de um post
//   POST /api/admin?acao=salvar           grava (um commit com o HTML e o index.js)
//   POST /api/admin?acao=indexnow&slug=…  avisa o Bing depois que a página nova estiver no ar
//   POST /api/admin?acao=marcar           liga/desliga a estrela de um post (só no painel)
//
// painel/marcas.json guarda, por post, a estrela e quando foi editado pelo painel. É interno: não vai para o
// site, e um commit que só muda esse arquivo não republica o site (ignoreCommand no vercel.json).
import crypto from 'node:crypto';
import { listarPosts, lerPost, trocarCampo, conferirHtml, hojeEmSaoPaulo, agoraEmSaoPaulo, categoriasDosPosts } from './_lib/posts-admin.js';

const REPO = 'rfreitasfernando-maker/draisabelabertoglio';
const RAMO = 'main';
const SITE = 'https://www.draisabelabertoglio.com.br';
const INDEXNOW_CHAVE = '97bbe9398e440ba7a2c91875126bce6e';
const INDICE = 'src/blog/posts/index.js';
const MARCAS = 'painel/marcas.json';
const CATEGORIAS = 'src/blog/categorias.js';
const caminhoDoPost = (slug) => `src/blog/posts/${slug}.html`;

const gh = async (caminho, opcoes = {}) => {
  const r = await fetch(`https://api.github.com/repos/${REPO}${caminho}`, {
    ...opcoes,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'painel-draisabelabertoglio',
      ...(opcoes.body && { 'Content-Type': 'application/json' }),
    },
  });
  if (!r.ok) {
    const erro = new Error(`GitHub ${r.status} em ${caminho}`);
    erro.status = r.status;
    throw erro;
  }
  return r.json();
};

/** Conteúdo e sha (para detectar edição simultânea) de um arquivo no ramo principal. */
async function lerArquivo(caminho) {
  const j = await gh(`/contents/${caminho}?ref=${RAMO}`);
  return { texto: Buffer.from(j.content, 'base64').toString('utf8'), sha: j.sha };
}

function senhaCerta(req) {
  const esperada = process.env.ADMIN_SENHA || '';
  const recebida = String(req.headers['x-admin-senha'] || '');
  if (esperada.length < 12) return false;
  const a = crypto.createHash('sha256').update(esperada).digest();
  const b = crypto.createHash('sha256').update(recebida).digest();
  return crypto.timingSafeEqual(a, b);
}

async function lerMarcas() {
  try {
    const { texto } = await lerArquivo(MARCAS);
    return JSON.parse(texto);
  } catch (e) {
    if (e.status === 404) return {};
    throw e;
  }
}
const textoDasMarcas = (m) =>
  JSON.stringify(Object.fromEntries(Object.keys(m).sort().map((k) => [k, m[k]])), null, 2) + '\n';

/** Um commit só, com os arquivos alterados, direto no ramo principal. */
async function commitar(arquivos, mensagem) {
  const ref = await gh(`/git/ref/heads/${RAMO}`);
  const commitAtual = await gh(`/git/commits/${ref.object.sha}`);
  const arvore = await gh('/git/trees', {
    method: 'POST',
    body: JSON.stringify({
      base_tree: commitAtual.tree.sha,
      tree: arquivos.map((a) => ({ path: a.path, mode: '100644', type: 'blob', content: a.content })),
    }),
  });
  const commit = await gh('/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: mensagem, tree: arvore.sha, parents: [ref.object.sha] }),
  });
  await gh(`/git/refs/heads/${RAMO}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return commit.sha;
}

const slugValido = (s) => /^[a-z0-9-]{2,120}$/.test(s || '');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!process.env.ADMIN_SENHA || !process.env.GITHUB_TOKEN) {
    return res.status(503).json({ erro: 'O painel ainda não foi configurado na Vercel (ADMIN_SENHA e GITHUB_TOKEN).' });
  }
  if (!senhaCerta(req)) {
    await new Promise((r) => setTimeout(r, 1200)); // freia tentativas de adivinhar a senha
    return res.status(401).json({ erro: 'Senha incorreta.' });
  }

  const acao = req.query.acao;
  try {
    if (req.method === 'GET' && acao === 'posts') {
      const [{ texto }, marcas, cats] = await Promise.all([lerArquivo(INDICE), lerMarcas(), lerArquivo(CATEGORIAS)]);
      const categoria = categoriasDosPosts(cats.texto);
      // `ordem`: posição no index.js, que está em ordem de publicação. Desempata posts do mesmo dia.
      const posts = listarPosts(texto).map(({ slug, titulo, atualizadoEm, publicadoEm }, ordem) => ({
        slug, titulo, atualizadoEm, publicadoEm, ordem,
        categoria: categoria[slug] || '',
        marcado: !!marcas[slug]?.marcado,
        editadoEm: marcas[slug]?.editadoEm || null,
      }));
      return res.status(200).json({ posts });
    }

    if (req.method === 'GET' && acao === 'post') {
      const slug = req.query.slug;
      if (!slugValido(slug)) return res.status(400).json({ erro: 'Post inválido.' });
      const [indice, html] = await Promise.all([lerArquivo(INDICE), lerArquivo(caminhoDoPost(slug))]);
      return res.status(200).json({ post: lerPost(indice.texto, slug), html: html.texto, shaIndice: indice.sha, shaHtml: html.sha });
    }

    if (req.method === 'POST' && acao === 'salvar') {
      const { slug, html, titulo, tituloSeo, descricao, mudancaDeConteudo, shaIndice, shaHtml } = req.body || {};
      if (!slugValido(slug) || typeof html !== 'string') return res.status(400).json({ erro: 'Dados inválidos.' });
      for (const [nome, v, max] of [['H1', titulo, 200], ['title', tituloSeo, 70], ['meta description', descricao, 170]]) {
        if (typeof v !== 'string' || !v.trim() || v.length > max || /[\n<>]/.test(v)) {
          return res.status(400).json({ erro: `O campo ${nome} está vazio, grande demais (máximo ${max}) ou tem caracteres inválidos.` });
        }
      }

      const [indice, atual] = await Promise.all([lerArquivo(INDICE), lerArquivo(caminhoDoPost(slug))]);
      if (atual.sha !== shaHtml) {
        return res.status(409).json({ erro: 'Este post foi alterado em outro lugar depois que você abriu. Recarregue o post antes de salvar.' });
      }
      const problemas = conferirHtml(html, atual.texto);
      if (problemas.length) return res.status(422).json({ erro: 'O texto não foi salvo:', problemas });

      const antes = lerPost(indice.texto, slug);
      let novoIndice = indice.texto;
      const mudou = [];
      if (titulo.trim() !== antes.titulo) {
        novoIndice = trocarCampo(novoIndice, slug, 'titulo', titulo.trim());
        mudou.push('H1');
      }
      if (tituloSeo.trim() !== antes.tituloSeo) {
        // Regra do site: o title e o título de compartilhamento (og/twitter) andam juntos.
        novoIndice = trocarCampo(novoIndice, slug, 'tituloSeo', tituloSeo.trim());
        if (antes.tituloSocial !== undefined) novoIndice = trocarCampo(novoIndice, slug, 'tituloSocial', tituloSeo.trim());
        mudou.push('title');
      }
      if (descricao.trim() !== antes.descricao) {
        novoIndice = trocarCampo(novoIndice, slug, 'descricao', descricao.trim());
        if (antes.descricaoSocial !== undefined) novoIndice = trocarCampo(novoIndice, slug, 'descricaoSocial', descricao.trim());
        mudou.push('meta');
      }
      // Sem mudança real (só espaços no fim), o arquivo fica exatamente como estava.
      const htmlFinal = html.trim() === atual.texto.trim() ? atual.texto : html.replace(/\s+$/, '') + '\n';
      if (htmlFinal !== atual.texto) mudou.push('texto');
      // EDITORIAL.md: a data só muda com mudança de conteúdo médico, marcada por quem edita.
      const hoje = hojeEmSaoPaulo();
      if (mudancaDeConteudo && antes.atualizadoEm !== hoje) {
        novoIndice = trocarCampo(novoIndice, slug, 'atualizadoEm', hoje);
        mudou.push('data');
      }
      if (!mudou.length) return res.status(200).json({ ok: true, nadaMudou: true });

      const arquivos = [];
      if (htmlFinal !== atual.texto) arquivos.push({ path: caminhoDoPost(slug), content: htmlFinal });
      if (novoIndice !== indice.texto) {
        if (indice.sha !== shaIndice) {
          return res.status(409).json({ erro: 'A lista de posts foi alterada depois que você abriu este post. Recarregue antes de salvar.' });
        }
        arquivos.push({ path: INDICE, content: novoIndice });
      }

      // Post salvo pelo painel ganha a estrela e o registro interno de quando foi editado.
      const marcas = await lerMarcas();
      const editadoEm = agoraEmSaoPaulo();
      marcas[slug] = { ...marcas[slug], marcado: true, editadoEm };
      arquivos.push({ path: MARCAS, content: textoDasMarcas(marcas) });

      const sha = await commitar(arquivos, `Painel: /blog/${slug} (${mudou.join(', ')})`);
      return res.status(200).json({ ok: true, commit: sha.slice(0, 7), mudou, data: mudou.includes('data') ? hoje : antes.atualizadoEm, editadoEm });
    }

    if (req.method === 'POST' && acao === 'marcar') {
      const { slug, marcado } = req.body || {};
      if (!slugValido(slug) || typeof marcado !== 'boolean') return res.status(400).json({ erro: 'Dados inválidos.' });
      const marcas = await lerMarcas();
      if (!!marcas[slug]?.marcado === marcado) return res.status(200).json({ ok: true });
      marcas[slug] = { ...marcas[slug], marcado };
      await commitar([{ path: MARCAS, content: textoDasMarcas(marcas) }], `Painel (marcas): /blog/${slug} ${marcado ? 'marcado' : 'desmarcado'}`);
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'POST' && acao === 'indexnow') {
      const slug = req.query.slug;
      if (!slugValido(slug)) return res.status(400).json({ erro: 'Post inválido.' });
      const r = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: new URL(SITE).host,
          key: INDEXNOW_CHAVE,
          keyLocation: `${SITE}/${INDEXNOW_CHAVE}.txt`,
          urlList: [`${SITE}/blog/${slug}`, `${SITE}/blog`, `${SITE}/sitemap.xml`],
        }),
      });
      return res.status(200).json({ ok: r.ok, status: r.status });
    }

    return res.status(404).json({ erro: 'Ação desconhecida.' });
  } catch (e) {
    const msg = e.status === 401 || e.status === 403 ? 'O token do GitHub não tem permissão (confira GITHUB_TOKEN na Vercel).' : e.message;
    return res.status(502).json({ erro: msg });
  }
}
