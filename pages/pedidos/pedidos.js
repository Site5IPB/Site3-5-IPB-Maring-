/* =========================================================
   PEDIDOS DE ORAÇÃO — SIPB MARINGÁ
   ========================================================= */
(() => {
    const API_URL = "https://sipb-maringa-api.siteipbmaringa.workers.dev/api/oracoes";

    const form = document.getElementById("pedido-oracao-form");
    if (!form) return;

    const campoIdentificacao = document.getElementById("campo-identificacao");
    const identificacao = document.getElementById("pedido-nome");
    const campoExibirNome = document.getElementById("campo-exibir-nome");
    const consentimento = document.getElementById("pedido-consentimento");
    const exibirNome = document.getElementById("pedido-exibir-nome");
    const texto = document.getElementById("pedido-texto");
    const contador = document.getElementById("pedido-contagem");
    const botao = document.getElementById("pedido-enviar");
    const feedback = document.getElementById("pedido-feedback");

    const anonimoSelecionado = () =>
        form.querySelector('input[name="anonimo"]:checked')?.value === "sim";

    function atualizarCampos() {
        const anonimo = anonimoSelecionado();
        campoIdentificacao.hidden = anonimo;
        identificacao.required = !anonimo;
        if (anonimo) identificacao.value = "";

        const podeExibirNome = !anonimo && consentimento.checked;
        campoExibirNome.hidden = !podeExibirNome;
        if (!podeExibirNome) exibirNome.checked = false;
    }

    function mensagem(textoMensagem, tipo = "") {
        feedback.textContent = textoMensagem;
        feedback.className = `pedidos-feedback ${tipo}`.trim();
    }

    form.querySelectorAll('input[name="anonimo"]').forEach(radio => {
        radio.addEventListener("change", atualizarCampos);
    });
    consentimento.addEventListener("change", atualizarCampos);
    texto.addEventListener("input", () => {
        contador.textContent = String(texto.value.length);
    });

    form.addEventListener("submit", async evento => {
        evento.preventDefault();
        const anonimo = anonimoSelecionado();
        const contato = identificacao.value.trim();
        const pedido = texto.value.trim();

        if (!pedido || pedido.length > 700) {
            mensagem("Escreva seu pedido de oração (até 700 caracteres).", "erro");
            texto.focus();
            return;
        }
        if (!anonimo && !contato) {
            mensagem("Informe seu nome ou e-mail, ou escolha o envio anônimo.", "erro");
            identificacao.focus();
            return;
        }

        botao.disabled = true;
        botao.textContent = "Enviando...";
        mensagem("");

        try {
            const resposta = await fetch(API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    nome: anonimo ? null : contato,
                    pedido,
                    anonimo,
                    consentimento_publicacao: consentimento.checked,
                    exibir_nome: !anonimo && exibirNome.checked
                })
            });

            const dados = await resposta.json().catch(() => ({}));
            if (!resposta.ok || !dados.sucesso) {
                throw new Error(dados.erro || "Não foi possível enviar seu pedido agora.");
            }

            form.reset();
            contador.textContent = "0";
            atualizarCampos();
            mensagem("Seu pedido foi recebido e encaminhado para análise da equipe. Obrigado por compartilhar conosco.", "sucesso");
        } catch (erro) {
            console.error("Falha ao enviar pedido de oração:", erro);
            mensagem(erro.message || "Falha de conexão. Tente novamente em instantes.", "erro");
        } finally {
            botao.disabled = false;
            botao.textContent = "Enviar pedido de oração";
        }
    });

    atualizarCampos();
})();