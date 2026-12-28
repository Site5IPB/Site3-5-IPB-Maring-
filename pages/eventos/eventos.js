/* =========================================================
   EVENTOS — SIPB MARINGÁ
   Os dados são carregados exclusivamente da API/Cloudflare D1.
   Não manter programações ou eventos fixos neste arquivo.
   ========================================================= */
(() => {
    const API_BASE = "https://sipb-maringa-api.siteipbmaringa.workers.dev/api";

    const GRUPOS = [
        { id: "eventos-connect-misto", match: /connect.*(misto|geral)|culto connect/i },
        { id: "eventos-connect-adolescentes", match: /connect.*(teens|adolesc|teen)/i },
        { id: "eventos-connect-jovens", match: /connect.*(life|jovens)/i },
        { id: "eventos-ebd", match: /escola b[ií]blica|\bebd\b/i },
        { id: "eventos-culto", match: /^culto$|culto de celebra/i },
        { id: "eventos-especiais", match: /.*/ }
    ];

    const elemento = id => document.getElementById(id);

    function dataLocal(valor) {
        if (!valor) return null;
        const partes = String(valor).slice(0, 10).split("-");
        if (partes.length !== 3) return null;
        const [ano, mes, dia] = partes.map(Number);
        const data = new Date(ano, mes - 1, dia);
        return Number.isNaN(data.getTime()) ? null : data;
    }

    function formatarData(valor) {
        const data = dataLocal(valor);
        if (!data) return "Data a confirmar";
        return new Intl.DateTimeFormat("pt-BR", {
            day: "2-digit",
            month: "long",
            year: "numeric"
        }).format(data);
    }

    function criarTexto(tag, classe, valor) {
        const node = document.createElement(tag);
        if (classe) node.className = classe;
        node.textContent = valor || "";
        return node;
    }

    function criarCard(item, anterior = false) {
        const card = document.createElement("article");
        card.className = "evento-card";
        if (item.destaque) card.classList.add("destaque");
        if (anterior) card.classList.add("evento-anterior");

        if (item.imagem_url) {
            const imagemArea = document.createElement("div");
            imagemArea.className = "evento-imagem";
            const imagem = document.createElement("img");
            imagem.src = item.imagem_url;
            imagem.alt = item.titulo || item.nome || "Imagem do evento";
            imagem.loading = "lazy";
            imagemArea.appendChild(imagem);
            card.appendChild(imagemArea);
        }

        const conteudo = document.createElement("div");
        conteudo.className = "evento-conteudo";
        conteudo.appendChild(criarTexto("p", "evento-tipo", item.categoria || item.programacao_tipo || item.tipo || "Programação"));
        conteudo.appendChild(criarTexto("h3", "", item.titulo || item.nome || "Programação da igreja"));

        const horario = [item.horario_inicio, item.horario_fim]
            .filter(Boolean)
            .join(" – ");
        const detalhes = [formatarData(item.data), horario || item.horario]
            .filter(Boolean)
            .join(" • ");
        conteudo.appendChild(criarTexto("p", "evento-detalhes", detalhes));

        if (item.local) conteudo.appendChild(criarTexto("p", "evento-local", item.local));
        if (item.descricao || item.observacoes) {
            conteudo.appendChild(criarTexto("p", "evento-descricao", item.descricao || item.observacoes));
        }

        card.appendChild(conteudo);
        return card;
    }

    function mostrarVazio(lista, texto) {
        lista.replaceChildren(criarTexto("p", "eventos-vazio", texto));
    }

    function renderizarGrupo(id, itens, mensagemVazia) {
        const lista = elemento(id);
        if (!lista) return;
        lista.replaceChildren();

        if (!itens.length) {
            mostrarVazio(lista, mensagemVazia);
            return;
        }

        itens.forEach(item => lista.appendChild(criarCard(item)));
    }

    function classificarProgramacao(item) {
        const nome = item.programacao_nome || item.nome || item.titulo || "";
        const tipo = item.programacao_tipo || item.tipo || "";
        const texto = `${nome} ${tipo}`.trim();

        for (const grupo of GRUPOS.slice(0, -1)) {
            if (grupo.match.test(texto)) return grupo.id;
        }
        return "eventos-especiais";
    }

    function configurarCarrosseis() {
        document.querySelectorAll(".eventos-carrossel").forEach(carrossel => {
            const lista = carrossel.querySelector(".eventos-carrossel-lista");
            const anterior = carrossel.querySelector(".eventos-carrossel-anterior");
            const proximo = carrossel.querySelector(".eventos-carrossel-proximo");
            if (!lista || !anterior || !proximo) return;

            const atualizar = () => {
                const maximo = lista.scrollWidth - lista.clientWidth;
                anterior.disabled = lista.scrollLeft <= 2;
                proximo.disabled = lista.scrollLeft >= maximo - 2;
            };

            anterior.addEventListener("click", () => {
                lista.scrollBy({ left: -lista.clientWidth * 0.85, behavior: "smooth" });
            });
            proximo.addEventListener("click", () => {
                lista.scrollBy({ left: lista.clientWidth * 0.85, behavior: "smooth" });
            });
            lista.addEventListener("scroll", atualizar, { passive: true });
            window.addEventListener("resize", atualizar);
            atualizar();
        });
    }

    async function buscarJson(caminho) {
        const resposta = await fetch(`${API_BASE}${caminho}`, {
            method: "GET",
            headers: { "Accept": "application/json" }
        });
        if (!resposta.ok) throw new Error(`Falha ao carregar ${caminho} (HTTP ${resposta.status}).`);
        return resposta.json();
    }

    async function carregarEventos() {
        const ids = GRUPOS.map(grupo => grupo.id);
        ids.forEach(id => {
            const lista = elemento(id);
            if (lista) mostrarVazio(lista, "Carregando programações...");
        });
        const historico = elemento("eventos-anteriores");
        if (historico) mostrarVazio(historico, "Carregando histórico...");

        try {
            const [ocorrencias, eventos] = await Promise.all([
                buscarJson("/ocorrencias"),
                buscarJson("/eventos")
            ]);

            const hoje = new Date();
            hoje.setHours(0, 0, 0, 0);

            const ocorrenciasValidas = (Array.isArray(ocorrencias) ? ocorrencias : [])
                .filter(item => item.status !== "cancelada" && item.data);
            const eventosValidos = (Array.isArray(eventos) ? eventos : [])
                .filter(item => item.data);

            const futuros = ocorrenciasValidas.filter(item => {
                const data = dataLocal(item.data);
                return data && data >= hoje;
            });
            const passados = ocorrenciasValidas.filter(item => {
                const data = dataLocal(item.data);
                return data && data < hoje;
            });

            GRUPOS.slice(0, -1).forEach(grupo => {
                const grupoItens = futuros
                    .filter(item => classificarProgramacao(item) === grupo.id)
                    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
                renderizarGrupo(grupo.id, grupoItens, "Nenhuma programação futura cadastrada nesta categoria.");
            });

            const eventosFuturos = eventosValidos
                .filter(item => {
                    const data = dataLocal(item.data);
                    return data && data >= hoje;
                })
                .sort((a, b) => String(a.data).localeCompare(String(b.data)));
            const especiais = elemento("eventos-especiais");
            if (especiais) {
                especiais.replaceChildren();
                const programacoesEspeciais = futuros.filter(
                    item => classificarProgramacao(item) === "eventos-especiais"
                );
                const especiaisCombinados = [
                    ...programacoesEspeciais,
                    ...eventosFuturos.map(item => ({
                        ...item,
                        titulo: item.titulo,
                        categoria: item.categoria || "Evento especial"
                    }))
                ];
                especiaisCombinados
                    .sort((a, b) => String(a.data).localeCompare(String(b.data)))
                    .forEach(item => especiais.appendChild(criarCard(item)));
                if (!especiaisCombinados.length) {
                    mostrarVazio(especiais, "Nenhum evento especial cadastrado no momento.");
                }
            }

            const todosPassados = [
                ...passados,
                ...eventosValidos.filter(item => {
                    const data = dataLocal(item.data);
                    return data && data < hoje;
                })
            ].sort((a, b) => String(b.data).localeCompare(String(a.data)));

            if (historico) {
                historico.replaceChildren();
                if (!todosPassados.length) {
                    mostrarVazio(historico, "Ainda não há eventos anteriores cadastrados.");
                } else {
                    todosPassados.forEach(item => historico.appendChild(criarCard(item, true)));
                }
            }
        } catch (erro) {
            console.error("Erro ao carregar eventos da API:", erro);
            GRUPOS.forEach(grupo => {
                const lista = elemento(grupo.id);
                if (lista) mostrarVazio(lista, "Não foi possível carregar esta programação. Tente novamente mais tarde.");
            });
            if (historico) mostrarVazio(historico, "Não foi possível carregar o histórico.");
        } finally {
            configurarCarrosseis();
        }
    }

    document.addEventListener("DOMContentLoaded", carregarEventos);
})();