document.addEventListener('DOMContentLoaded', async () => {
    const sessao = getSessao();
    if (!sessao || !localStorage.getItem('atlas_token')) {
        window.location.replace('login.html');
        return;
    }

    const carregamento = document.getElementById('carregamento-perfil');
    const formPerfil = document.getElementById('formulario-editar-perfil');
    const formSenha = document.getElementById('formulario-alterar-senha');
    const avatar = document.getElementById('perfil-avatar');
    const avatarVazio = document.getElementById('perfil-sem-foto');
    const campoFoto = document.getElementById('edit-foto');
    const botaoRemoverFoto = document.getElementById('remover-foto');
    const botaoExcluirConta = document.getElementById('botao-excluir-conta');
    let fotoAtual = null;
    let removerFoto = false;

    function mostrarResultado(id, texto, erro = false) {
        const elemento = document.getElementById(id);
        elemento.textContent = texto;
        elemento.dataset.erro = String(erro);
    }

    function mostrarFoto(foto) {
        avatar.hidden = !foto;
        avatarVazio.hidden = Boolean(foto);
        botaoRemoverFoto.hidden = !foto;
        if (foto) avatar.src = foto;
        else avatar.removeAttribute('src');
    }

    function lerFoto(arquivo) {
        return new Promise((resolve, reject) => {
            const leitor = new FileReader();
            leitor.onload = () => resolve(leitor.result);
            leitor.onerror = () => reject(new Error('Não foi possível ler a foto.'));
            leitor.readAsDataURL(arquivo);
        });
    }

    try {
        const perfil = await obterPerfilAPI();
        formPerfil.elements.nome.value = perfil.nome || '';
        formPerfil.elements.nascimento.value = perfil.nascimento?.slice(0, 10) || '';
        formPerfil.elements.endereco.value = perfil.endereco || '';
        fotoAtual = perfil.foto || null;
        mostrarFoto(fotoAtual);
        carregamento.hidden = true;
        document.getElementById('conteudo-perfil').hidden = false;
    } catch (error) {
        if (error.status === 401) {
            fazerLogout();
            return;
        }
        carregamento.textContent = error.message || 'Não foi possível carregar seu perfil.';
        return;
    }

    botaoRemoverFoto.addEventListener('click', () => {
        campoFoto.value = '';
        removerFoto = true;
        mostrarFoto(null);
        mostrarResultado('resultado-perfil', 'Salve o perfil para confirmar a remoção da foto.');
    });

    formPerfil.addEventListener('submit', async (event) => {
        event.preventDefault();
        const botao = formPerfil.querySelector('button[type="submit"]');
        botao.disabled = true;
        mostrarResultado('resultado-perfil', 'Salvando…');
        try {
            const dados = {
                nome: formPerfil.elements.nome.value.trim(),
                nascimento: formPerfil.elements.nascimento.value || null,
                endereco: formPerfil.elements.endereco.value.trim() || null
            };
            const foto = campoFoto.files[0];
            if (foto) {
                if (!['image/png', 'image/jpeg'].includes(foto.type) || foto.size > 2 * 1024 * 1024) {
                    throw new Error('Selecione uma foto PNG ou JPEG de até 2 MB.');
                }
                dados.foto = await lerFoto(foto);
            } else if (removerFoto) {
                dados.foto = null;
            }

            const resposta = await atualizarPerfilAPI(dados);
            salvarSessao({ ...sessao, ...resposta.user });
            if (Object.hasOwn(dados, 'foto')) fotoAtual = dados.foto;
            campoFoto.value = '';
            removerFoto = false;
            mostrarFoto(fotoAtual);
            mostrarResultado('resultado-perfil', 'Perfil atualizado.');
        } catch (error) {
            mostrarResultado('resultado-perfil', error.message, true);
        } finally {
            botao.disabled = false;
        }
    });

    formSenha.addEventListener('submit', async (event) => {
        event.preventDefault();
        const { senhaAtual, senha, confirmacao } = Object.fromEntries(new FormData(formSenha));
        if (senha !== confirmacao) {
            mostrarResultado('resultado-senha', 'As novas senhas não coincidem.', true);
            return;
        }

        const botao = formSenha.querySelector('button[type="submit"]');
        botao.disabled = true;
        mostrarResultado('resultado-senha', 'Salvando…');
        try {
            await atualizarPerfilAPI({ senhaAtual, senha });
            formSenha.reset();
            mostrarResultado('resultado-senha', 'Senha alterada.');
        } catch (error) {
            mostrarResultado('resultado-senha', error.message, true);
        } finally {
            botao.disabled = false;
        }
    });

    botaoExcluirConta.addEventListener('click', async () => {
        if (!window.confirm('Excluir sua conta do Atlas? Você perderá o acesso à sua biblioteca privada.')) return;
        botaoExcluirConta.disabled = true;
        mostrarResultado('resultado-exclusao', 'Excluindo…');
        try {
            await excluirPerfilAPI();
            fazerLogout();
        } catch (error) {
            mostrarResultado('resultado-exclusao', error.message, true);
            botaoExcluirConta.disabled = false;
        }
    });
});
