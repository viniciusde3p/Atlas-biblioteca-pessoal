document.addEventListener("DOMContentLoaded", () => {
  console.log("Login carregado");
});

const formLogin = document.getElementById('formulario-login');
if(formLogin) {
    console.log("Página de login detectada.");
    formLogin.addEventListener('submit', (e) => {
        e.preventDefault();
        console.log("Formulário de login enviado.");

        const email = document.getElementById('email');
        const senha = document.getElementById('senha');
        const erroEmail = document.getElementById('erro-email-login');
        const erroSenha = document.getElementById('erro-senha-login');
        const erroEl = document.getElementById('erro-formulario-login');
        const botao = document.getElementById('botao-enviar-login');

        if (erroEmail) erroEmail.textContent = '';
        if (erroSenha) erroSenha.textContent = '';
        if (erroEl) erroEl.textContent = '';

        const emailValue = email ? email.value.trim().toLowerCase() : '';
        const senhaValue = senha ? senha.value : '';

        if (!emailValue || (emailValue.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue))) {
            if (erroEmail) erroEmail.textContent = 'Informe um email ou usuário válido.';
            if (email) email.focus();
            return;
        }

        if (!senhaValue) {
            if (erroSenha) erroSenha.textContent = 'Senha incorreta.';
            if (senha) senha.focus();
            return;
        }

        if (botao) { botao.disabled = true; botao.textContent = 'Entrando...'; }

        simularLoginAPI(emailValue, senhaValue)
            .then(sessaoUsuario => {

                console.log("Login bem-sucedido, salvando sessão...");
                salvarSessao(sessaoUsuario);

                const isPaginaLogin = window.location.pathname.endsWith('login.html');
                if (isPaginaLogin) {
                    const redirectUrl = localStorage.getItem('redirect_after_login');
                    if (redirectUrl) {
                        localStorage.removeItem('redirect_after_login');
                        console.log("Redirecionando para:", redirectUrl);
                        window.location.href = redirectUrl;
                    } else {
                        console.log("Redirecionando para index.html");
                        window.location.href = 'index.html';
                    }
                } else {

                    console.log("Login por modal bem-sucedido, recarregando página atual...");
                    window.location.reload();
                }
            })
            .catch(erro => {

                console.error("Falha no login:", erro.message);
                const mensagem = erro.message || '';

                if (/e-?mail|usuário não encontrado|email/i.test(mensagem)) {
                    if (erroEmail) erroEmail.textContent = 'E-mail incorreto.';
                    if (email) email.focus();
                } else if (/senha/i.test(mensagem)) {
                    if (erroSenha) erroSenha.textContent = 'Senha incorreta.';
                    if (senha) senha.focus();
                } else if (erroEl) {
                    erroEl.textContent = mensagem;
                }

                if (botao) { botao.disabled = false; botao.textContent = 'Entrar'; }
            });
    });
}
