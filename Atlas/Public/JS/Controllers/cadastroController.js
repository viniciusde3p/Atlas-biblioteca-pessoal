document.addEventListener('DOMContentLoaded', () => {
    const formCadastro = document.getElementById('formulario-cadastro');
    if (!formCadastro) return;

    formCadastro.addEventListener('submit', (event) => {
        event.preventDefault();

        const nome = document.getElementById('nome');
        const usuario = document.getElementById('usuario');
        const email = document.getElementById('email');
        const nascimento = document.getElementById('nascimento');
        const senha = document.getElementById('senha');
        const confirmar = document.getElementById('confirmar-senha');
        const botao = document.getElementById('botao-enviar');
        const erroForm = document.getElementById('erro-formulario');

        formCadastro.querySelectorAll('.mensagem-erro').forEach((elemento) => elemento.textContent = '');

        let valido = true;
        if (!nome.value.trim()) {
            document.getElementById('erro-nome').textContent = 'Informe seu nome.';
            valido = false;
        }
        if (!usuario.value.trim()) {
            document.getElementById('erro-usuario').textContent = 'Informe um nome de usuário.';
            valido = false;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
            document.getElementById('erro-email').textContent = 'Informe um email válido.';
            valido = false;
        }
        if (!nascimento || !nascimento.value) {
            document.getElementById('erro-nascimento').textContent = 'Informe sua data de nascimento.';
            valido = false;
        }
        if (senha.value.length < 8) {
            document.getElementById('erro-senha').textContent = 'A senha deve ter pelo menos 8 caracteres.';
            valido = false;
        }
        if (senha.value !== confirmar.value) {
            document.getElementById('erro-confirmar-senha').textContent = 'As senhas não coincidem.';
            valido = false;
        }
        if (!valido) return;

        botao.disabled = true;
        botao.textContent = 'Criando conta...';

        simularRegistroAPI({
            nome: nome.value.trim(),
            usuario: usuario.value.trim(),
            email: email.value.trim().toLowerCase(),
            nascimento: nascimento.value,
            senha: senha.value
        }).then((sessao) => {
            salvarSessao(sessao);
            window.location.href = 'index.html';
        }).catch((erro) => {
            if (/email/i.test(erro.message)) {
                document.getElementById('erro-email').textContent = erro.message;
            } else if (/usuário/i.test(erro.message)) {
                document.getElementById('erro-usuario').textContent = erro.message;
            } else {
                erroForm.textContent = erro.message;
            }
            botao.disabled = false;
            botao.textContent = 'Criar conta';
        });
    });
});
