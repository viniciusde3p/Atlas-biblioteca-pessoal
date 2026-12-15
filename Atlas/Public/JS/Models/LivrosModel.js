function obterBaseApiLivros() {
    const usarUrlAbsoluta = window.location.protocol === 'file:' || window.location.port === '5500';
    return usarUrlAbsoluta ? 'http://localhost:3000' : '';
}

async function requisitarApiLivros(path, token) {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const response = await fetch(`${obterBaseApiLivros()}/api/books${path}`, { headers });
    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || 'Não foi possível carregar as obras.');
    }

    return data;
}

async function obterLivros() {
    const livros = [];
    const limit = 100;
    let offset = 0;
    let temProximaPagina = true;

    while (temProximaPagina) {
        const query = new URLSearchParams({ offset: String(offset), limit: String(limit) });
        const data = await requisitarApiLivros(`?${query}`);
        const pagina = Array.isArray(data) ? data : data.results;

        if (!Array.isArray(pagina)) {
            throw new Error('A resposta de obras possui um formato inválido.');
        }

        livros.push(...pagina);
        temProximaPagina = Boolean(data.pagination && data.pagination.hasNext);
        offset += limit;
    }

    return livros;
}

async function obterLivro(id) {
    return requisitarApiLivros(`/${encodeURIComponent(id)}`, localStorage.getItem('atlas_token'));
}

async function requisicaoEscritaLivros(method, path, body) {
    const token = localStorage.getItem('atlas_token');
    let response;
    try {
        response = await fetch(`${obterBaseApiLivros()}/api/books${path}`, {
            method,
            headers: {
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: body ? JSON.stringify(body) : undefined
        });
    } catch (error) {
        throw new Error('Não foi possível conectar ao servidor. Inicie o Atlas com npm start na porta 3000.');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.message || 'Não foi possível concluir a operação.');
    }
    return data;
}

async function adicionarLivro(livro) {
    return requisicaoEscritaLivros('POST', '', livro);
}

async function editarLivro(id, livro) {
    return requisicaoEscritaLivros('PUT', `/${encodeURIComponent(id)}`, livro);
}

async function consultarMinhasObras(parametros) {
    const token = localStorage.getItem('atlas_token');
    return requisitarApiLivros(`/mine/page?${new URLSearchParams(parametros)}`, token);
}

async function excluirLivro(id) {
    return requisicaoEscritaLivros('DELETE', `/${encodeURIComponent(id)}`);
}

async function obterMinhasObras() {
    const token = localStorage.getItem('atlas_token');
    if (!token) throw new Error('Usuário não autenticado.');
    const response = await fetch(`${obterBaseApiLivros()}/api/books/mine`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Não foi possível carregar suas obras.');
    return Array.isArray(data) ? data : (data.results || []);
}

async function atualizarStatusLivro(id, status) {
    const token = localStorage.getItem('atlas_token');
    if (!token) throw new Error('Usuário não autenticado.');
    const response = await fetch(`${obterBaseApiLivros()}/api/books/${encodeURIComponent(id)}/status`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Não foi possível salvar o status.');
    return data;
}

async function salvarNotaLivro(id, nota) {
    const token = localStorage.getItem('atlas_token');
    if (!token) throw new Error('Usuário não autenticado.');
    const response = await fetch(`${obterBaseApiLivros()}/api/books/${encodeURIComponent(id)}/notes`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ nota })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Não foi possível salvar a nota.');
    return data;
}

async function obterNotaLivro(id) {
    const token = localStorage.getItem('atlas_token');
    if (!token) throw new Error('Usuário não autenticado.');
    const response = await fetch(`${obterBaseApiLivros()}/api/books/${encodeURIComponent(id)}/notes`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Não foi possível carregar a nota.');
    return data.nota || '';
}

async function atualizarCurtidaLivro(id, curtida) {
    const token = localStorage.getItem('atlas_token');
    if (!token) throw new Error('Usuário não autenticado.');
    const response = await fetch(`${obterBaseApiLivros()}/api/books/${encodeURIComponent(id)}/like`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ curtida })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || 'Não foi possível salvar a curtida.');
    return data;
}
