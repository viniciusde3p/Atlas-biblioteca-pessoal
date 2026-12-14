async function carregarDadosUsuario(sessao) {
    console.log("Carregando dados do usuário na página de perfil...");
    const nomeEl = document.getElementById('perfil-nome-usuario');
    const bioEl = document.getElementById('perfil-bio-usuario');
    const fotoEl = document.getElementById('perfil-avatar');

    try {

        const usuarioCompleto = await obterPerfilAPI();

        if (nomeEl) {
            nomeEl.textContent = usuarioCompleto.nome || usuarioCompleto.usuario;
        }

        if (fotoEl && usuarioCompleto.foto) {
            fotoEl.src = usuarioCompleto.foto;
        }

        if (bioEl) {
            const data = new Date(usuarioCompleto.dataCadastro).toLocaleDateString('pt-BR', {
                month: 'long',
                year: 'numeric'
            });
            bioEl.textContent = `Um explorador de mundos literários. Juntou-se em ${data}.`;
        }

        const inputNome = document.getElementById('edit-nome');
        const inputNascimento = document.getElementById('edit-nascimento');

        if (inputNome) inputNome.value = usuarioCompleto.nome || '';
        if (inputNascimento && usuarioCompleto.nascimento) {

            const dataNasc = new Date(usuarioCompleto.nascimento);
            if (!isNaN(dataNasc.getTime())) {
                inputNascimento.value = dataNasc.toISOString().split('T')[0];
            }
        }

        async function carregarObrasUsuario() {
            const grade = document.querySelector('.secao-obras .grid-obras');
            if (!grade) return;

            grade.innerHTML = '<p>Carregando suas obras...</p>';
            try {
                const obras = await obterMinhasObras();
                const contador = document.querySelector('.secao-obras .stat-numero');
                if (contador) contador.textContent = String(obras.length);

                if (!obras.length) {
                    grade.innerHTML = '<p>Você ainda não publicou nenhuma obra.</p>';
                    return;
                }

                grade.replaceChildren();
                for (const obra of obras) {
                    const artigo = document.createElement('article');
                    artigo.className = 'obra-publicada';
                    const capa = obra.imagem || obra.formats?.['image/jpeg'];
                    if (capa) {
                        const imagem = document.createElement('img');
                        imagem.src = capa;
                        imagem.alt = `Capa de ${obra.titulo || obra.title || 'livro'}`;
                        imagem.className = 'obra-capa';
                        artigo.appendChild(imagem);
                    }
                    const titulo = document.createElement('h3');
                    titulo.textContent = obra.titulo || obra.title || 'Sem título';
                    artigo.appendChild(titulo);
                    const status = document.createElement('p');
                    const statusValue = obra.status || 'Nao iniciado';
                    status.className = 'obra-status';
                    status.textContent = statusValue === 'Concluido'
                        ? 'Concluído'
                        : statusValue;
                    artigo.appendChild(status);
                    grade.appendChild(artigo);
                }
            } catch (erro) {
                console.error('Erro ao carregar obras do perfil:', erro);
                grade.innerHTML = '<p>Não foi possível carregar suas obras.</p>';
            }
        }

    } catch (erro) {
        console.error("Erro ao carregar dados do usuário a partir do backend:", erro);

        fazerLogout();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const sessao = getSessao();
    if (sessao) {
        carregarDadosUsuario(sessao);
        carregarObrasUsuario();
    }
    const modalEditar = document.getElementById('model-editar-perfil');
    const btnAbrir = document.getElementById('botao-abrir-editar');
    const btnFechar = document.getElementById('FecharModalEditar');
    const formEditar = document.getElementById('formulario-editar-perfil');
    const btnExcluir = document.getElementById('botao-excluir-conta');

    if (btnAbrir && modalEditar) {
        btnAbrir.addEventListener('click', () => {
            modalEditar.showModal();
        });
    }

    if (btnFechar && modalEditar) {
        btnFechar.addEventListener('click', () => {
            modalEditar.close();
            limparMensagensErro();
        });
    }

    if (formEditar) {
        formEditar.addEventListener('submit', async (e) => {
            e.preventDefault();

            const inputNome = document.getElementById('edit-nome');
            const inputNascimento = document.getElementById('edit-nascimento');
            const inputSenha = document.getElementById('edit-senha');
            const erroForm = document.getElementById('erro-formulario-editar');
            const sucessoForm = document.getElementById('sucesso-formulario-editar');
            const btnSalvar = document.getElementById('botao-salvar-perfil');

            if (erroForm) erroForm.textContent = '';
            if (sucessoForm) sucessoForm.textContent = '';

            let valido = true;

            formEditar.querySelectorAll('.mensagem-erro').forEach(el => el.textContent = '');

            if (!inputNome || !inputNome.value.trim()) {
                const erroNome = document.getElementById('erro-edit-nome');
                if (erroNome) erroNome.textContent = 'Informe seu nome.';
                valido = false;
            }

            if (!inputNascimento || !inputNascimento.value) {
                const erroNasc = document.getElementById('erro-edit-nascimento');
                if (erroNasc) erroNasc.textContent = 'Informe sua data de nascimento.';
                valido = false;
            }

            if (!valido) return;

            if (btnSalvar) {
                btnSalvar.disabled = true;
                btnSalvar.textContent = 'Salvando...';
            }

            try {
                const dadosAtualizados = {
                    nome: inputNome.value.trim(),
                    nascimento: inputNascimento.value
                };

                if (inputSenha && inputSenha.value.trim() !== '') {
                    dadosAtualizados.senha = inputSenha.value;
                }

                const response = await atualizarPerfilAPI(dadosAtualizados);

                if (sucessoForm) sucessoForm.textContent = response.message || 'Perfil atualizado!';

                const sessao = getSessao();
                if (sessao) {
                    sessao.nome = response.user.nome;
                    salvarSessao(sessao);
                }

                await carregarDadosUsuario(sessao);

                setTimeout(() => {
                    modalEditar.close();
                    limparMensagensErro();
                }, 1500);

            } catch (erro) {
                console.error("Erro ao atualizar perfil:", erro);
                if (erroForm) erroForm.textContent = erro.message || 'Erro ao salvar alterações.';
            } finally {
                if (btnSalvar) {
                    btnSalvar.disabled = false;
                    btnSalvar.textContent = 'Salvar Alterações';
                }
            }
        });
    }

    if (btnExcluir) {
        btnExcluir.addEventListener('click', async () => {
            const confirmar = confirm("Tem certeza de que deseja excluir sua conta permanentemente? Todos os seus dados serão apagados definitivamente.");
            if (confirmar) {
                try {
                    await excluirPerfilAPI();
                    alert("Sua conta foi excluída com sucesso.");
                    fazerLogout();
                } catch (erro) {
                    console.error("Erro ao excluir conta:", erro);
                    const erroForm = document.getElementById('erro-formulario-editar');
                    if (erroForm) erroForm.textContent = erro.message || 'Erro ao excluir conta.';
                }
            }
        });
    }

    function limparMensagensErro() {
        if (formEditar) {
            formEditar.querySelectorAll('.mensagem-erro').forEach(el => el.textContent = '');
            const erroForm = document.getElementById('erro-formulario-editar');
            const sucessoForm = document.getElementById('sucesso-formulario-editar');
            if (erroForm) erroForm.textContent = '';
            if (sucessoForm) sucessoForm.textContent = '';
            const inputSenha = document.getElementById('edit-senha');
            if (inputSenha) inputSenha.value = '';
        }
    }
});
