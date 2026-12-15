const linkConfiguracoesAtlas = `<a href="usuario.html" class="usuario-atlas atlas-perfil-link" aria-label="Configurações da conta" title="Configurações da conta"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/></svg><span class="nome-usuario-atlas"></span></a>`;

document.addEventListener('DOMContentLoaded', () => {
    if (document.querySelector('.atlas-pagina')) return;

    console.log("DOM carregado. Iniciando script principal.");

    const botaoTema = document.getElementById('alternarTema');
    const body = document.body;

    function aplicarTema(tema) {
        if (tema === 'claro') {
            body.classList.remove('tema-escuro');
            body.classList.add('tema-claro');
        } else {
            body.classList.remove('tema-claro');
            body.classList.add('tema-escuro');
        }
        try { localStorage.setItem('tema', tema); } catch (e) {  }
    }

    function inicializarTema() {
        const temaSalvo = localStorage.getItem('tema');
        aplicarTema('claro');
    }

    const marca = document.querySelector('.logo');
    if (marca) {
        marca.setAttribute('aria-label', 'Atlas — O atlas das suas leituras');
        if (!marca.querySelector('.logo-texto')) {
            const nome = document.createElement('span');
            nome.className = 'logo-texto';
            nome.textContent = 'ATLAS';
            marca.appendChild(nome);
        }
    }

    const listaNav = document.querySelector('.navbar-nav');
    if (listaNav) {
        listaNav.className = 'navbar-nav nav-atlas';
        listaNav.replaceChildren();
    }

    if (botaoTema) {
        inicializarTema();
        botaoTema.addEventListener('click', () => {
            const atual = body.classList.contains('tema-claro') ? 'claro' : 'escuro';
            aplicarTema(atual === 'claro' ? 'escuro' : 'claro');
        });
    }

    const botoesMostrarSenha = document.querySelectorAll('.botao-mostrar-senha');
    botoesMostrarSenha.forEach(botao => {
        botao.addEventListener('click', () => {
            const targetId = botao.getAttribute('data-target');
            const campoSenha = document.getElementById(targetId);

            if (campoSenha) {
                const isPassword = campoSenha.type === 'password';
                campoSenha.type = isPassword ? 'text' : 'password';
                botao.classList.toggle('ativo', isPassword);
                botao.setAttribute('aria-label', isPassword ? 'Ocultar senha' : 'Mostrar senha');
            }
        });
    });

    function atualizarHeaderAuth() {
        const sessao = getSessao();
        const containerAcoes = document.getElementById('acoes-usuario-auth-container');

        if (!containerAcoes) {
             console.warn("Container 'acoes-usuario-auth-container' não encontrado no header.");
             return;
        }

        if (sessao) {
            containerAcoes.innerHTML = `
                ${linkConfiguracoesAtlas}
                <button id="botao-sair-atlas" class="botao-secundario" type="button">Sair</button>
            `;
            containerAcoes.querySelector('.nome-usuario-atlas').textContent = sessao.nome || sessao.usuario || 'Usuário';
            const btnLogout = document.getElementById('botao-sair-atlas');
            if (btnLogout) {
                btnLogout.addEventListener('click', (e) => {
                    e.preventDefault();
                    fazerLogout();
                });
            }
        } else {

            containerAcoes.innerHTML = `
                <a href="login.html" class="botao-acao me-2">Entrar</a>
                <a href="cadastro.html" class="botao-cadastro me-2">Criar conta</a>
            `;

        }
    }
    atualizarHeaderAuth();

    if (typeof authNotifier !== 'undefined') {
        authNotifier.subscribe((event) => {
            console.log("[Observer UI] Recebido evento no header:", event);

            if (event.user) {
                salvarSessao(event.user);
            }
            atualizarHeaderAuth();
        });
    }

    const pathLower = window.location.pathname.toLowerCase();
    const isBiblioteca = pathLower.includes('biblioteca') ||
                         (document.querySelector('.grid-livros') && !document.querySelector('.titulo-heroi'));

    if (isBiblioteca) {
        carregarLivrosDaAPI().catch((error) => {
            console.error('Erro ao iniciar o catálogo da biblioteca:', error);
        });
    }

});

async function carregarLivrosDaAPI() {
    const container = document.querySelector('.grid-livros');
    if (!container) {
        return;
    }

    console.log("Página da biblioteca detectada. Carregando livros da API...");

    let temCacheInicial = false;
    try {
        localStorage.removeItem('atlas_books_cache');
        const cache = localStorage.getItem('atlas_catalog_cache');
        if (cache) {
            const data = JSON.parse(cache);
            if (data && (Array.isArray(data) || Array.isArray(data.results))) {
                console.log("[SWR] Carregando livros do cache do navegador instantaneamente.");
                renderizarLivrosDaAPI(data, container);
                temCacheInicial = true;
            }
        }
    } catch (e) {
        console.warn("[SWR] Falha ao carregar cache do local storage:", e);
    }

    if (!temCacheInicial && typeof livros !== 'undefined' && Array.isArray(livros)) {
        console.log("[SWR] Renderizando livros locais como fallback inicial.");
        renderizarLivrosDaAPI(livros, container);
    }

    try {
        const livrosAtualizados = await obterLivros();
        const data = { results: livrosAtualizados };

        try {
            localStorage.setItem('atlas_catalog_cache', JSON.stringify(data));
        } catch (e) {
            console.warn("Falha ao atualizar o cache local:", e);
        }

        renderizarLivrosDaAPI(data, container);
    } catch (error) {
        console.error('Erro ao buscar livros atualizados:', error);

        if (container.children.length === 0) {
            container.innerHTML = '<p style="grid-column:1/-1;text-align:center;margin-top:4rem;font-family:Cinzel,serif;">Não foi possível abrir o atlas. Tente novamente.</p>';
        }
    }
}

function renderizarLivrosDaAPI(data, container) {
    if (!container) return;
    container.innerHTML = "";

    if (!data) {
        container.innerHTML = '<p style="grid-column:1/-1;text-align:center;margin-top:4rem;font-family:Cinzel,serif;">Seu mundo ainda está em branco. Adicione o primeiro livro.</p>';
        return;
    }

    const booksList = Array.isArray(data) ? data : (data.results && Array.isArray(data.results) ? data.results : []);

    if (booksList.length === 0) {
        container.innerHTML = '<p style="grid-column:1/-1;text-align:center;margin-top:4rem;font-family:Cinzel,serif;">Seu mundo ainda está em branco. Adicione o primeiro livro.</p>';
        return;
    }

    booksList.forEach(book => {
        const coverUrl = book.imagem || (book.formats && book.formats['image/jpeg']) || null;
        const authorName = book.autor || (book.authors && book.authors.length > 0 ? book.authors[0].name : 'Autor desconhecido');
        const title = book.titulo || book.title || 'Sem título';

        const article = document.createElement('article');
        article.className = 'cartao-livro';

        const link = document.createElement('a');
        link.href = 'detalhe-livro.html';
        link.style.textDecoration = 'none';
        link.style.color = 'inherit';
        link.style.position = 'relative';

        if (coverUrl) {
            const img = document.createElement('img');
            img.src = coverUrl;
            img.alt = `Capa do livro ${title}`;
            img.className = 'imagem-livro';
            img.loading = 'lazy';
            link.appendChild(img);
        } else {
            const placeholder = document.createElement('div');
            placeholder.className = 'imagem-livro imagem-livro-placeholder';
            placeholder.setAttribute('aria-label', `Capa não disponível para ${title}`);
            placeholder.textContent = 'Capa indisponível';
            link.appendChild(placeholder);
        }

        const infoHover = document.createElement('div');
        infoHover.className = 'info-hover';

        const hoverTitle = document.createElement('h4');
        hoverTitle.className = 'fonte-titulo';
        hoverTitle.style.fontSize = '1.15rem';
        hoverTitle.style.marginBottom = '0.35rem';
        hoverTitle.textContent = title;

        const hoverAuthor = document.createElement('p');
        hoverAuthor.style.fontSize = '0.85rem';
        hoverAuthor.style.opacity = '0.85';
        hoverAuthor.style.margin = '0';
        hoverAuthor.textContent = authorName;

        const hoverTag = document.createElement('span');
        hoverTag.style.fontSize = '0.72rem';
        hoverTag.style.color = 'var(--cor-amarela)';
        hoverTag.style.marginTop = '0.5rem';
        hoverTag.style.fontWeight = '600';
        hoverTag.textContent = 'Obras Clássicas';

        infoHover.appendChild(hoverTitle);
        infoHover.appendChild(hoverAuthor);
        infoHover.appendChild(hoverTag);
        link.appendChild(infoHover);

        const infoDiv = document.createElement('div');
        infoDiv.className = 'info-livro';

        const titleH3 = document.createElement('h3');
        titleH3.className = 'titulo-livro';
        titleH3.textContent = title;

        const authorP = document.createElement('p');
        authorP.className = 'autor-livro';
        authorP.textContent = authorName;

        infoDiv.appendChild(titleH3);
        infoDiv.appendChild(authorP);

        container.appendChild(article);
    });
}

function criarLinkPdf(origem) {
    if (!origem) return '';

    const base64 = /^data:application\/pdf;base64,/i.exec(origem);
    if (base64) {
        const bytes = Uint8Array.from(atob(origem.slice(base64[0].length)), (byte) => byte.charCodeAt(0));
        return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    }

    const url = new URL(origem, document.baseURI);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
}

document.addEventListener('DOMContentLoaded', async () => {
    const detalhe = document.querySelector('.detalhe-livro');
    if (!detalhe) return;

    const id = Number(new URLSearchParams(window.location.search).get('id'));
    if (!Number.isInteger(id) || id < 1) return;

    try {
        const livro = await obterLivro(id);
        const titulo = livro.titulo || livro.title || 'Sem título';
        const autor = livro.autor || livro.authors?.[0]?.name || 'Autor desconhecido';
        const genero = livro.genero || 'Não informado';
        const imagem = livro.imagem || livro.formats?.['image/jpeg'] || '';
        const pdf = livro.pdf || livro.formats?.['application/pdf'] || '';

        const capa = document.getElementById('detalhe-capa');
        if (capa) {
            if (imagem) capa.src = imagem;
            capa.alt = `Capa de ${titulo}`;
        }

        const tituloElemento = document.getElementById('detalhe-titulo');
        const autorElemento = document.getElementById('detalhe-autor');
        const generoElemento = document.getElementById('detalhe-genero');
        const subtitulo = document.getElementById('detalhe-subtitulo');
        const pdfLink = document.getElementById('detalhe-pdf');

        if (tituloElemento) tituloElemento.textContent = titulo;
        if (autorElemento) autorElemento.textContent = autor;
        if (generoElemento) generoElemento.textContent = genero;
        if (subtitulo) subtitulo.textContent = `${autor} — ${genero}`;
        if (pdfLink) {
            try {
                const url = criarLinkPdf(pdf);
                pdfLink.hidden = !url;
                if (url) pdfLink.href = url;
            } catch (error) {
                pdfLink.hidden = true;
                console.warn('Não foi possível preparar o PDF deste livro:', error);
            }
        }

        let statusAtual = 'Nao iniciado';
        let curtidaAtual = false;
        if (typeof getSessao === 'function' && getSessao()) {
            try {
                const minhasObras = await obterMinhasObras();
                const minhaObra = minhasObras.find((item) => String(item.id) === String(id));
                if (minhaObra) {
                    statusAtual = minhaObra.status || 'Nao iniciado';
                    curtidaAtual = Boolean(minhaObra.curtida);
                }
            } catch (error) {
                console.warn('Não foi possível carregar o status:', error);
            }
        }

        const radioAtual = document.querySelector(`input[name="status-leitura"][value="${statusAtual}"]`);
        if (radioAtual) radioAtual.checked = true;

        const botaoCurtir = document.getElementById('curtirLivro');
        if (botaoCurtir) {
            const atualizarBotaoCurtir = (curtida) => {
                botaoCurtir.setAttribute('aria-pressed', String(curtida));
                const icone = botaoCurtir.querySelector('i');
                if (icone) icone.className = curtida ? 'bx bxs-heart' : 'bx bx-heart';
                botaoCurtir.style.color = curtida ? '#dc3545' : '';
                botaoCurtir.style.borderColor = curtida ? '#dc3545' : '';
            };
            atualizarBotaoCurtir(curtidaAtual);
            botaoCurtir.addEventListener('click', async () => {
                if (!getSessao()) {
                    window.alert('Entre na sua conta para curtir este livro.');
                    return;
                }
                const novaCurtida = botaoCurtir.getAttribute('aria-pressed') !== 'true';
                botaoCurtir.disabled = true;
                try {
                    await atualizarCurtidaLivro(id, novaCurtida);
                    atualizarBotaoCurtir(novaCurtida);
                } catch (error) {
                    window.alert(error.message || 'Não foi possível salvar a curtida.');
                } finally {
                    botaoCurtir.disabled = false;
                }
            });
        }

        const textareaNotas = document.getElementById('notasLivro');
        const botaoNotas = document.getElementById('salvarNotas');
        if (typeof getSessao === 'function' && getSessao()) {
            try {
                if (textareaNotas) textareaNotas.value = await obterNotaLivro(id);
            } catch (error) {
                console.warn('Não foi possível carregar a nota:', error);
            }
        }
        if (botaoNotas) {
            botaoNotas.addEventListener('click', async () => {
                if (!getSessao()) {
                    window.alert('Entre na sua conta para salvar suas notas.');
                    return;
                }
                botaoNotas.disabled = true;
                try {
                    await salvarNotaLivro(id, textareaNotas ? textareaNotas.value : '');
                    window.alert('Nota salva com sucesso.');
                } catch (error) {
                    window.alert(error.message || 'Não foi possível salvar a nota.');
                } finally {
                    botaoNotas.disabled = false;
                }
            });
        }

        document.querySelectorAll('input[name="status-leitura"]').forEach((radio) => {
            radio.addEventListener('change', async () => {
                if (!radio.checked) return;
                if (!getSessao()) {
                    radio.checked = false;
                    window.alert('Entre na sua conta para salvar o status da leitura.');
                    return;
                }
                try {
                    await atualizarStatusLivro(id, radio.value);
                } catch (error) {
                    window.alert(error.message || 'Não foi possível salvar o status.');
                }
            });
        });
    } catch (error) {
        console.error('Não foi possível carregar os detalhes:', error);
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const pagina = document.querySelector('.atlas-pagina');
    if (!pagina) return;

    const lista = document.getElementById('lista-livros');
    const contador = document.getElementById('contador-livros');
    const dialogo = document.getElementById('dialogo-livro');
    const formulario = document.getElementById('formulario-livro');
    const mensagem = document.getElementById('mensagem-formulario');

    const consulta = document.getElementById('consulta-livros');
    const paginacao = document.getElementById('paginacao-livros');
    const anterior = document.getElementById('livros-anterior');
    const proxima = document.getElementById('livros-proxima');
    const campoGenero = document.getElementById('genero-livro');
    const arquivos = document.getElementById('arquivos-livro');
    const botaoEnviar = formulario.querySelector('[type="submit"]');
    const limite = 8;
    let deslocamento = 0;
    let pedido = 0;
    let livroEmEdicao = null;

    for (const opcao of campoGenero.options) {
        if (opcao.value) document.getElementById('generos-consulta').append(new Option(opcao.text, opcao.value));
    }

    function abrirFormulario(livro = null) {
        livroEmEdicao = livro;
        mensagem.textContent = '';
        formulario.reset();
        campoGenero.querySelector('[data-genero-existente]')?.remove();
        arquivos.hidden = arquivos.disabled = Boolean(livro);
        campoGenero.required = !livro || Boolean(livro.genero);
        document.getElementById('titulo-dialogo-livro').textContent = livro ? 'Editar livro' : 'Adicionar ao Atlas';
        botaoEnviar.textContent = livro ? 'Salvar alterações' : 'Adicionar';
        if (livro) {
            formulario.elements.titulo.value = livro.titulo;
            formulario.elements.autor.value = livro.autor;
            if (livro.genero && !Array.from(campoGenero.options).some((opcao) => opcao.value === livro.genero)) {
                const opcao = new Option(livro.genero, livro.genero);
                opcao.dataset.generoExistente = '';
                campoGenero.add(opcao);
            }
            campoGenero.value = livro.genero || '';
        }
        dialogo.showModal();
        formulario.elements.titulo.focus();
    }

    async function carregar() {
        const pedidoAtual = ++pedido;
        paginacao.hidden = true;
        lista.replaceChildren();
        contador.textContent = '';

        const sessaoAtual = typeof getSessao === 'function' ? getSessao() : null;
        consulta.hidden = !sessaoAtual;
        if (!sessaoAtual) {
            const mensagemVisitante = document.createElement('p');
            mensagemVisitante.className = 'mensagem-visitante-atlas';
            mensagemVisitante.textContent = 'Entre com a sua conta para cadastrar e gerenciar seus livros pessoais.';

            const adicionarVisitante = document.createElement('button');
            adicionarVisitante.type = 'button';
            adicionarVisitante.className = 'botao-adicionar botao-adicionar-visitante';
            adicionarVisitante.textContent = 'Adicionar livro';
            adicionarVisitante.addEventListener('click', () => {
                window.location.href = 'login.html';
            });

            lista.append(mensagemVisitante, adicionarVisitante);
            atualizarAcoesUsuario();
            return;
        }

        try {
            const filtros = Object.fromEntries(new FormData(consulta));
            const { results, pagination } = await consultarMinhasObras({ ...filtros, offset: deslocamento, limit: limite });
            if (pedidoAtual !== pedido) return;
            if (deslocamento && !results.length) {
                deslocamento = Math.max(0, Math.floor((pagination.total - 1) / limite) * limite);
                return carregar();
            }
            contador.textContent = pagination.total + (pagination.total === 1 ? ' livro' : ' livros');
            anterior.disabled = !pagination.hasPrevious;
            proxima.disabled = !pagination.hasNext;
            document.getElementById('livros-pagina').textContent = 'Página ' + (Math.floor(deslocamento / limite) + 1) + ' de ' + Math.max(1, Math.ceil(pagination.total / limite));
            paginacao.hidden = pagination.total <= limite;
            renderizar(results, sessaoAtual.id);
        } catch (error) {
            if (pedidoAtual !== pedido) return;
            mostrarFalhaAoCarregar(error);
        }
    }

    function mostrarFalhaAoCarregar(error) {
        console.error('Erro ao carregar os livros da conta:', error);
        lista.innerHTML = '<p class="estado-vazio">Não foi possível carregar os livros.</p>';
    }

    function solicitarCarregamento() {
        carregar().catch(mostrarFalhaAoCarregar);
    }

    function renderizar(livros, usuarioId) {
        lista.replaceChildren();
        if (!livros.length) {
            lista.innerHTML = '<p class="estado-vazio">Nenhum livro encontrado.</p>';
        }

        for (const livro of livros) {
            const titulo = livro.titulo || livro.title || 'Sem título';
            const autor = livro.autor || (livro.authors?.[0]?.name) || 'Autor desconhecido';
            const imagem = livro.imagem || livro.formats?.['image/jpeg'] || '';
            const genero = livro.genero || '';

            const artigo = document.createElement('article');
            artigo.className = 'cartao-livro';

            const capa = document.createElement('div');
            capa.className = 'capa-livro';

            const abrirDetalhes = document.createElement('a');
            abrirDetalhes.href = `detalhe-livro.html?id=${encodeURIComponent(livro.id)}`;
            abrirDetalhes.className = 'capa-link';
            abrirDetalhes.setAttribute('aria-label', `Abrir detalhes de ${titulo}`);

            if (imagem) {
                const img = document.createElement('img');
                img.src = imagem;
                img.alt = `Capa de ${titulo}`;
                img.loading = 'lazy';
                abrirDetalhes.appendChild(img);
            } else {
                const placeholder = document.createElement('div');
                placeholder.className = 'capa-placeholder';
                placeholder.textContent = 'Capa indisponível';
                abrirDetalhes.appendChild(placeholder);
            }
            capa.appendChild(abrirDetalhes);

            if (livro.status === 'Concluido') {
                const selo = document.createElement('div');
                selo.className = 'selo-leitura-concluida';
                selo.innerHTML = '<span aria-hidden="true">✓</span><span>Leitura Concluída</span>';
                capa.appendChild(selo);
            } else if (livro.status === 'Em leitura') {
                const selo = document.createElement('div');
                selo.className = 'selo-em-leitura';
                selo.textContent = 'Em leitura';
                capa.appendChild(selo);
            }

            if (livro.curtida) {
                const coracao = document.createElement('div');
                coracao.className = 'coracao-curtida';
                coracao.setAttribute('aria-label', 'Livro curtido');
                coracao.innerHTML = '<span aria-hidden="true">♥</span>';
                capa.appendChild(coracao);
            }

            const info = document.createElement('div');
            info.className = 'info-livro-atlas';

            const tituloElemento = document.createElement('h2');
            tituloElemento.className = 'titulo-livro-atlas';
            tituloElemento.textContent = titulo;

            const autorElemento = document.createElement('p');
            autorElemento.className = 'autor-livro-atlas';
            autorElemento.textContent = autor;

            const elementosInfo = [tituloElemento, autorElemento];
            if (genero) {
                const generoElemento = document.createElement('p');
                generoElemento.className = 'genero-livro-atlas';
                generoElemento.textContent = genero;
                elementosInfo.push(generoElemento);
            }

            info.append(...elementosInfo);
            if (String(livro.ownerId) === String(usuarioId)) {
                const editar = document.createElement('button');
                editar.type = 'button';
                editar.className = 'botao-secundario botao-editar';
                editar.textContent = 'Editar';
                editar.setAttribute('aria-label', 'Editar ' + titulo);
                editar.addEventListener('click', () => abrirFormulario(livro));
                info.append(editar);

                const excluir = document.createElement('button');
                excluir.type = 'button';
                excluir.className = 'botao-excluir';
                excluir.textContent = 'Excluir';
                excluir.setAttribute('aria-label', 'Excluir ' + titulo);
                excluir.addEventListener('click', async () => {
                    if (!window.confirm('Excluir "' + titulo + '"?')) return;
                    excluir.disabled = true;
                    try {
                        await excluirLivro(livro.id);
                        await carregar();
                    } catch (error) {
                        window.alert(error.message || 'Não foi possível excluir o livro.');
                        excluir.disabled = false;
                    }
                });
                info.append(excluir);
            }
            artigo.append(capa, info);
            lista.appendChild(artigo);
        }

        const quadroAdicionar = document.createElement('button');
        quadroAdicionar.type = 'button';
        quadroAdicionar.className = 'quadro-adicionar';
        quadroAdicionar.setAttribute('aria-label', 'Adicionar livro');
        quadroAdicionar.innerHTML = '<span aria-hidden="true">+</span><b>Adicionar livro</b>';
        quadroAdicionar.addEventListener('click', () => {
            const sessao = typeof getSessao === 'function' ? getSessao() : null;
            if (!sessao) {
                window.location.href = 'login.html';
                return;
            }
            abrirFormulario();
        });
        lista.appendChild(quadroAdicionar);

        atualizarAcoesUsuario();
    }

    const botaoAdicionar = document.getElementById('abrir-adicionar');
    const acoesUsuario = document.getElementById('acoes-usuario-auth-container');

    function atualizarAcoesUsuario() {
        const sessao = typeof getSessao === 'function' ? getSessao() : null;

        if (sessao) {
            acoesUsuario.innerHTML = `
                ${linkConfiguracoesAtlas}
                <button id="botao-sair-atlas" class="botao-secundario" type="button">Sair</button>
            `;
            acoesUsuario.querySelector('.nome-usuario-atlas').textContent = sessao.nome || sessao.usuario || 'Usuário';
            botaoAdicionar.hidden = false;
            document.getElementById('botao-sair-atlas').addEventListener('click', () => {
                if (typeof fazerLogout === 'function') fazerLogout();
            });
        } else {
            acoesUsuario.innerHTML = `
                <a class="botao-secundario" href="login.html">Entrar</a>
                <a class="botao-adicionar" href="cadastro.html">Criar conta</a>
            `;
            botaoAdicionar.hidden = true;
        }

        document.querySelectorAll('.botao-excluir').forEach((botao) => {
            botao.hidden = !sessao;
        });
    }

    botaoAdicionar.addEventListener('click', () => abrirFormulario());
    consulta.addEventListener('submit', (event) => {
        event.preventDefault();
        deslocamento = 0;
        solicitarCarregamento();
    });
    anterior.addEventListener('click', () => {
        deslocamento -= limite;
        solicitarCarregamento();
    });
    proxima.addEventListener('click', () => {
        deslocamento += limite;
        solicitarCarregamento();
    });

    document.getElementById('fechar-dialogo').addEventListener('click', () => dialogo.close());
    document.getElementById('cancelar-livro').addEventListener('click', () => dialogo.close());

    formulario.addEventListener('submit', async (event) => {
        event.preventDefault();
        mensagem.textContent = '';

        const dados = new FormData(formulario);
        const arquivoCapa = dados.get('imagem');
        const arquivoPdf = dados.get('pdf');
        const livro = {
            titulo: String(dados.get('titulo')).trim(),
            autor: String(dados.get('autor')).trim(),
            genero: String(dados.get('genero')).trim()
        };

        if (!livro.titulo || !livro.autor || (!livro.genero && !livroEmEdicao)) {
            mensagem.textContent = 'Preencha título, autor e gênero.';
            return;
        }
        if (livroEmEdicao !== null) {
            botaoEnviar.disabled = true;
            try {
                const alteracoes = Object.fromEntries(Object.entries(livro).filter(([campo, valor]) =>
                    valor !== String(livroEmEdicao[campo] || '').trim()
                ));
                if (Object.keys(alteracoes).length) await editarLivro(livroEmEdicao.id, alteracoes);
                dialogo.close();
                await carregar();
            } catch (error) {
                mensagem.textContent = error.message || 'Não foi possível editar o livro.';
            } finally {
                botaoEnviar.disabled = false;
            }
            return;
        }
        if (!(arquivoCapa instanceof File) || arquivoCapa.size === 0) {
            mensagem.textContent = 'Preencha título, autor, gênero e imagem da capa.';
            return;
        }

        if (!['image/png', 'image/jpeg'].includes(arquivoCapa.type) ||
            !/\.(png|jpe?g)$/i.test(arquivoCapa.name)) {
            mensagem.textContent = 'A capa deve ser um arquivo PNG ou JPEG.';
            return;
        }

        if (arquivoCapa.size > 5 * 1024 * 1024) {
            mensagem.textContent = 'A capa deve ter no máximo 5 MB.';
            return;
        }

        if (arquivoPdf instanceof File && arquivoPdf.size > 0 &&
            ((arquivoPdf.type && arquivoPdf.type !== 'application/pdf') || !/\.pdf$/i.test(arquivoPdf.name))) {
            mensagem.textContent = 'O arquivo do livro deve estar no formato PDF.';
            return;
        }

        if (arquivoPdf instanceof File && arquivoPdf.size > 10 * 1024 * 1024) {
            mensagem.textContent = 'O PDF deve ter no máximo 10 MB.';
            return;
        }

        mensagem.textContent = 'Preparando os arquivos...';

        function lerArquivoComoDataUrl(arquivo) {
            return new Promise((resolve, reject) => {
                const leitor = new FileReader();
                leitor.onload = () => resolve(String(leitor.result));
                leitor.onerror = () => reject(new Error(`Não foi possível ler ${arquivo.name}.`));
                leitor.readAsDataURL(arquivo);
            });
        }

        botaoEnviar.disabled = true;

        try {
            livro.imagem = await lerArquivoComoDataUrl(arquivoCapa);
            if (arquivoPdf instanceof File && arquivoPdf.size > 0) {
                livro.pdf = await lerArquivoComoDataUrl(arquivoPdf);
            }
            await adicionarLivro(livro);
            dialogo.close();
            await carregar();
        } catch (error) {
            mensagem.textContent = error.message || 'Não foi possível adicionar o livro.';
        } finally {
            botaoEnviar.disabled = false;
        }
    });

    solicitarCarregamento();
    atualizarAcoesUsuario();

    if (typeof authNotifier !== 'undefined') {
        authNotifier.subscribe(() => atualizarAcoesUsuario());
    }
});
