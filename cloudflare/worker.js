export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const pathname = url.pathname;
        const method = request.method;

        // =================================================
        // RESPOSTAS E CONFIGURAÇÕES
        // =================================================

        const json = (data, status = 200) => {
            return Response.json(data, {
                status,
                headers: {
                    "Cache-Control": "no-store",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type, Authorization"
                }
            });
        };

        const erro = (mensagem, status = 400) => {
            return json({ erro: mensagem }, status);
        };

        const verificarBanco = (banco) => {
            if (!banco) {
                throw new Error("Banco de dados não configurado.");
            }
            return banco;
        };

        // =================================================
        // CORS
        // =================================================

        const corsHeaders = {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Authorization",
            "Access-Control-Max-Age": "86400"
        };

        if (method === "OPTIONS") {
            return new Response(null, {
                status: 204,
                headers: corsHeaders
            });
        }

        // =================================================
        // AUTENTICAÇÃO ADMINISTRATIVA PROVISÓRIA
        // =================================================

        const verificarAdmin = () => {
            const secret = env.Admin_IPB;
            const authorization =
                request.headers.get("Authorization");

            if (!secret || !authorization) {
                return false;
            }

            return authorization === `Bearer ${secret}`;
        };

        // =================================================
        // ROTAS ADMINISTRATIVAS
        // =================================================

        if (
            pathname === "/api/admin" ||
            pathname.startsWith("/api/admin/")
        ) {
            if (!verificarAdmin()) {
                return erro("Acesso não autorizado.", 401);
            }

            if (
                pathname === "/api/admin/status" &&
                method === "GET"
            ) {
                return json({
                    projeto: "SIPB Maringá",
                    area: "Administrativa",
                    autenticacao: "validada",
                    bancos: {
                        eventos: !!env.DB_EVENTOS,
                        materiais: !!env.DB_MATERIAIS,
                        oracoes: !!env.DB_ORACOES,
                        admin: !!env.DB_ADMIN,
                        config: !!env.DB_CONFIG
                    },
                    imagem: {
                        servico: "ImageKit",
                        configurado: false
                    }
                });
            }

            if (
                pathname === "/api/admin/bancos" &&
                method === "GET"
            ) {
                const bancos = {
                    eventos: env.DB_EVENTOS,
                    materiais: env.DB_MATERIAIS,
                    oracoes: env.DB_ORACOES,
                    admin: env.DB_ADMIN,
                    config: env.DB_CONFIG
                };

                const resultado = {};

                for (const [nome, banco] of Object.entries(bancos)) {
                    if (!banco) {
                        resultado[nome] = {
                            conectado: false
                        };
                        continue;
                    }

                    try {
                        const tabelas = await banco.prepare(`
                            SELECT name
                            FROM sqlite_master
                            WHERE type = 'table'
                              AND name NOT LIKE 'sqlite_%'
                            ORDER BY name
                        `).all();

                        resultado[nome] = {
                            conectado: true,
                            tabelas: tabelas.results.map(t => t.name)
                        };
                    } catch {
                        resultado[nome] = {
                            conectado: false,
                            erro: "Não foi possível consultar o banco."
                        };
                    }
                }

                return json(resultado);
            }

            return erro(
                "Rota administrativa ainda não implementada.",
                404
            );
        }

        // =================================================
        // API PÚBLICA — STATUS
        // =================================================

        if (pathname === "/api" && method === "GET") {
            return json({
                projeto: "SIPB Maringá",
                status: "online",
                versao: "3.0"
            });
        }

        // =================================================
        // BANCO: EVENTOS
        // =================================================

        if (pathname === "/api/programacoes" && method === "GET") {
            const banco = verificarBanco(env.DB_EVENTOS);

            const resultado = await banco.prepare(`
                SELECT *
                FROM programacoes_fixas
                WHERE ativo = 1
                ORDER BY id
            `).all();

            return json(resultado.results);
        }

        if (pathname === "/api/ocorrencias" && method === "GET") {
            const banco = verificarBanco(env.DB_EVENTOS);

            const resultado = await banco.prepare(`
                SELECT
                    o.*,
                    p.nome AS programacao_nome,
                    p.tipo AS programacao_tipo
                FROM ocorrencias_programacao o
                INNER JOIN programacoes_fixas p
                    ON p.id = o.programacao_id
                ORDER BY o.data
            `).all();

            return json(resultado.results);
        }

        if (pathname === "/api/eventos" && method === "GET") {
            const banco = verificarBanco(env.DB_EVENTOS);

            const resultado = await banco.prepare(`
                SELECT *
                FROM eventos
                WHERE status = 'ativo'
                ORDER BY data
            `).all();

            return json(resultado.results);
        }

        // =================================================
        // BANCO: MATERIAIS
        // =================================================

        if (
            pathname === "/api/materiais" &&
            method === "GET"
        ) {
            const banco = verificarBanco(env.DB_MATERIAIS);

            const resultado = await banco.prepare(`
                SELECT *
                FROM materiais
                WHERE status = 'publicado'
                ORDER BY id DESC
            `).all();

            return json(resultado.results);
        }

        if (
            pathname === "/api/materiais/categorias" &&
            method === "GET"
        ) {
            const banco = verificarBanco(env.DB_MATERIAIS);

            const resultado = await banco.prepare(`
                SELECT *
                FROM categorias_materiais
                ORDER BY id
            `).all();

            return json(resultado.results);
        }

        // =================================================
        // BANCO: ORAÇÕES — PEDIDOS APROVADOS PARA EXIBIÇÃO
        // =================================================

        if (
            pathname === "/api/oracoes" &&
            method === "GET"
        ) {
            const banco = verificarBanco(env.DB_ORACOES);

            const resultado = await banco.prepare(`
                SELECT
                    id,
                    pedido,
                    CASE
                        WHEN anonimo = 0 AND exibir_nome = 1 THEN nome
                        ELSE NULL
                    END AS nome_publico,
                    criado_em
                FROM pedidos_oracao
                WHERE status = 'aprovado'
                  AND consentimento_publicacao = 1
                ORDER BY criado_em DESC
                LIMIT 100
            `).all();

            return json(resultado.results);
        }

        // =================================================
        // BANCO: ORAÇÕES
        // =================================================

        if (
            pathname === "/api/oracoes" &&
            method === "POST"
        ) {
            const banco = verificarBanco(env.DB_ORACOES);

            let dados;

            try {
                dados = await request.json();
            } catch {
                return erro("O conteúdo enviado não é um JSON válido.");
            }

            const nome = typeof dados.nome === "string"
                ? dados.nome.trim()
                : null;

            const pedido = typeof dados.pedido === "string"
                ? dados.pedido.trim()
                : "";

            const anonimo = dados.anonimo === true ? 1 : 0;
            const consentimento =
                dados.consentimento_publicacao === true ? 1 : 0;
            const exibirNome =
                dados.exibir_nome === true ? 1 : 0;

            if (!pedido || pedido.length > 700) {
                return erro(
                    "O pedido deve ter entre 1 e 700 caracteres."
                );
            }

            if (!anonimo && !nome) {
                return erro(
                    "Informe seu nome ou escolha o envio anônimo."
                );
            }

            if (anonimo && exibirNome) {
                return erro(
                    "Um pedido anônimo não pode exibir o nome."
                );
            }

            if (exibirNome && !consentimento) {
                return erro(
                    "A exibição do nome exige consentimento para publicação."
                );
            }

            try {
                const resultado = await banco.prepare(`
                    INSERT INTO pedidos_oracao (
                        nome,
                        anonimo,
                        pedido,
                        status,
                        consentimento_publicacao,
                        exibir_nome
                    )
                    VALUES (?, ?, ?, 'pendente', ?, ?)
                    RETURNING id
                `).bind(
                    anonimo ? null : nome,
                    anonimo,
                    pedido,
                    consentimento,
                    exibirNome
                ).first();

                await banco.prepare(`
                    INSERT INTO historico_pedidos_oracao (
                        pedido_id,
                        acao,
                        status_anterior,
                        status_novo,
                        descricao,
                        realizado_por
                    )
                    VALUES (?, 'criado', NULL, 'pendente',
                            'Pedido recebido pelo site.', 'visitante')
                `).bind(resultado.id).run();

                return json({
                    sucesso: true,
                    mensagem: "Pedido recebido e enviado para moderação.",
                    id: resultado.id
                }, 201);

            } catch (error) {
                return erro(
                    "Não foi possível registrar o pedido.",
                    500
                );
            }
        }

        // =================================================
        // BANCO: CONFIGURAÇÕES
        // =================================================

        if (
            pathname === "/api/config/institucional" &&
            method === "GET"
        ) {
            const banco = verificarBanco(env.DB_CONFIG);

            const resultado = await banco.prepare(`
                SELECT *
                FROM informacoes_institucionais
                ORDER BY id
                LIMIT 1
            `).first();

            return json(resultado || {});
        }

        if (
            pathname === "/api/config/redes-sociais" &&
            method === "GET"
        ) {
            const banco = verificarBanco(env.DB_CONFIG);

            const resultado = await banco.prepare(`
                SELECT *
                FROM links_redes_sociais
                WHERE ativo = 1
                ORDER BY ordem, id
            `).all();

            return json(resultado.results);
        }

        // =================================================
        // ROTA NÃO ENCONTRADA
        // =================================================

        return erro("Rota não encontrada.", 404);
    }
};