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
        // AUTENTICAÇÃO ADMINISTRATIVA — SESSÃO ASSINADA
        // Credenciais e chave de assinatura existem somente em Worker Secrets.
        // =================================================

        const encoder = new TextEncoder();
        const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
            .replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
        const fromBase64url = (value) => {
            const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
            const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
            return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
        };
        const chaveSessao = async () => crypto.subtle.importKey(
            "raw", encoder.encode(env.ADMIN_SESSION_SECRET),
            { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
        );
        const criarToken = async (usuario) => {
            const payload = base64url(encoder.encode(JSON.stringify({
                sub: usuario,
                exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60
            })));
            const assinatura = await crypto.subtle.sign(
                "HMAC", await chaveSessao(), encoder.encode(payload)
            );
            return payload + "." + base64url(assinatura);
        };
        const validarToken = async (token) => {
            try {
                const partes = token.split(".");
                if (partes.length !== 2) return false;
                const assinaturaValida = await crypto.subtle.verify(
                    "HMAC", await chaveSessao(),
                    fromBase64url(partes[1]), encoder.encode(partes[0])
                );
                if (!assinaturaValida) return false;
                const payload = JSON.parse(new TextDecoder().decode(fromBase64url(partes[0])));
                return payload.sub === env.ADMIN_USER &&
                    Number.isFinite(payload.exp) &&
                    payload.exp > Math.floor(Date.now() / 1000);
            } catch {
                return false;
            }
        };
        const compararSegredo = async (a, b) => {
            const [hashA, hashB] = await Promise.all([
                crypto.subtle.digest("SHA-256", encoder.encode(a)),
                crypto.subtle.digest("SHA-256", encoder.encode(b))
            ]);
            const x = new Uint8Array(hashA);
            const y = new Uint8Array(hashB);
            let diferenca = 0;
            for (let i = 0; i < x.length; i++) diferenca |= x[i] ^ y[i];
            return diferenca === 0;
        };

        if (pathname === "/api/admin/login" && method === "POST") {
            if (!env.ADMIN_USER || !env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) {
                return erro("Autenticação administrativa não configurada no Worker.", 503);
            }
            let credenciais;
            try {
                credenciais = await request.json();
            } catch {
                return erro("Envie usuário e senha em formato JSON.", 400);
            }
            const usuario = typeof credenciais.usuario === "string" ? credenciais.usuario.trim() : "";
            const senha = typeof credenciais.senha === "string" ? credenciais.senha : "";
            const usuarioValido = await compararSegredo(usuario, env.ADMIN_USER);
            const senhaValida = await compararSegredo(senha, env.ADMIN_PASSWORD);
            if (!usuarioValido || !senhaValida) {
                return erro("Usuário ou senha inválidos.", 401);
            }
            return json({
                sucesso: true,
                token: await criarToken(usuario),
                tipo: "Bearer",
                expira_em: 28800
            });
        }

        // =================================================
        // AUTENTICAÇÃO ADMINISTRATIVA PROVISÓRIA
        // =================================================

        const verificarAdmin = async () => {
            const authorization = request.headers.get("Authorization") || "";
            const token = authorization.startsWith("Bearer ")
                ? authorization.slice(7).trim()
                : "";
            if (!token || !env.ADMIN_SESSION_SECRET || !env.ADMIN_USER) return false;
            return await validarToken(token);
        };

        // =================================================
        // ROTAS ADMINISTRATIVAS
        // =================================================

        if (
            pathname === "/api/admin" ||
            pathname.startsWith("/api/admin/")
        ) {
            if (!(await verificarAdmin())) {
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