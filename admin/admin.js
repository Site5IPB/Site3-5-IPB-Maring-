const API_URL = "https://sipb-maringa-api.siteipbmaringa.workers.dev";
const token = sessionStorage.getItem("sipb-admin-token");
const content = document.getElementById("admin-content");
const title = document.getElementById("view-title");
const labels = {inicio:"Visão geral",eventos:"Eventos e programações",oracoes:"Pedidos de oração",materiais:"Materiais e estudos",imagens:"Biblioteca de imagens",usuarios:"Usuários e permissões",configuracoes:"Configurações"};
if (!token) window.location.replace("login.html");

async function api(path) {
  const response = await fetch(API_URL + path, { headers: { Authorization: "Bearer " + token } });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { sessionStorage.removeItem("sipb-admin-token"); window.location.replace("login.html"); }
  if (!response.ok) throw new Error(data.erro || "Falha ao consultar o servidor.");
  return data;
}
function renderModule(view) {
  title.textContent = labels[view] || "Área administrativa";
  document.querySelectorAll("[data-view]").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  if (view === "inicio") { loadOverview(); return; }
  const descriptions = {
    eventos:"Gerencie programações fixas, ocorrências e eventos especiais publicados no site.",
    oracoes:"Analise os pedidos recebidos. Nenhum pedido deve ser publicado antes da aprovação administrativa.",
    materiais:"Organize materiais, estudos bíblicos, documentos e conteúdos de apoio.",
    imagens:"Centralize arquivos de imagem e reutilize a mesma mídia em diferentes eventos.",
    usuarios:"Área destinada à administração de contas, funções e permissões.",
    configuracoes:"Gerencie informações institucionais, redes sociais e preferências do site."
  };
  content.innerHTML = `<section class="module-empty"><p class="admin-eyebrow">MÓDULO ADMINISTRATIVO</p><h2>${labels[view]}</h2><p>${descriptions[view]}</p><p id="module-status">Verificando disponibilidade do serviço…</p><button class="admin-button admin-button-outline" id="back-overview">Voltar à visão geral</button></section>`;
  document.getElementById("back-overview").addEventListener("click", () => renderModule("inicio"));
  api("/api/admin/status").then(data => {
    const el = document.getElementById("module-status");
    if (el) el.textContent = "Autenticação validada. A conexão do Worker está ativa; as operações deste módulo dependem da criação e validação das tabelas correspondentes no D1.";
  }).catch(err => { const el = document.getElementById("module-status"); if (el) el.textContent = err.message; });
}
async function loadOverview() {
  content.innerHTML = `<section class="welcome-panel"><div><p class="admin-eyebrow">BEM-VINDO À ADMINISTRAÇÃO</p><h2>Gerencie os conteúdos da igreja.</h2><p>Acompanhe as áreas do site e mantenha as informações atualizadas em um só lugar.</p></div><span class="welcome-mark">✦</span></section><div class="section-heading"><div><h2>Resumo do sistema</h2><p>Conexão com o serviço e bancos de dados.</p></div><button id="refresh-status" class="admin-button admin-button-outline">↻ Atualizar</button></div><div class="status-grid" id="status-grid"><article class="status-card"><span>API</span><strong>Verificando…</strong><small>Serviço principal</small></article><article class="status-card"><span>Bancos de dados</span><strong>Verificando…</strong><small>Conexões D1</small></article><article class="status-card"><span>Biblioteca de imagens</span><strong>Verificando…</strong><small>Integração de mídia</small></article></div><div class="section-heading"><div><h2>Módulos administrativos</h2><p>Selecione uma área para começar.</p></div></div><div class="module-grid">${Object.entries(labels).filter(([k])=>k!=="inicio").map(([k,v])=>`<button class="module-card" data-view="${k}"><span class="module-icon">${({eventos:"▦",oracoes:"♡",materiais:"▤",imagens:"▧",usuarios:"♙",configuracoes:"⚙"})[k]}</span><strong>${v}</strong><small>${({eventos:"Agenda fixa, ocorrências e eventos especiais.",oracoes:"Moderação e acompanhamento de solicitações.",materiais:"Estudos, documentos e conteúdos.",imagens:"Biblioteca de mídia reutilizável.",usuarios:"Contas e permissões administrativas.",configuracoes:"Dados institucionais e preferências."})[k]}</small><span class="module-action">Abrir módulo →</span></button>`).join("")}</div><p class="admin-notice" id="system-notice">A disponibilidade das operações depende da configuração das tabelas D1 e dos serviços de mídia.</p>`;
  document.getElementById("refresh-status").addEventListener("click", loadStatus);
  document.querySelectorAll("[data-view]").forEach(el => el.addEventListener("click",()=>renderModule(el.dataset.view)));
  await loadStatus();
}
async function loadStatus() {
  const grid = document.getElementById("status-grid");
  if (!grid) return;
  grid.innerHTML = '<article class="status-card"><span>API</span><strong>Verificando…</strong><small>Serviço principal</small></article><article class="status-card"><span>Bancos de dados</span><strong>Verificando…</strong><small>Conexões D1</small></article><article class="status-card"><span>Biblioteca de imagens</span><strong>Verificando…</strong><small>Integração de mídia</small></article>';
  try {
    const [status, banks] = await Promise.all([api("/api/admin/status"),api("/api/admin/bancos")]);
    const connected = Object.values(status.bancos || {}).filter(Boolean).length;
    grid.innerHTML = `<article class="status-card"><span>API</span><strong>Conectada</strong><small>Autenticação validada</small></article><article class="status-card"><span>Bancos de dados</span><strong>${connected}/5 bindings</strong><small>${Object.entries(banks).map(([k,v])=>k+": "+(v.conectado?"conectado":"indisponível")).join(" · ")}</small></article><article class="status-card"><span>Biblioteca de imagens</span><strong>${status.imagem?.configurado?"Configurada":"Pendente"}</strong><small>ImageKit</small></article>`;
    const notice = document.getElementById("system-notice");
    if (notice) notice.textContent = "Status atualizado. A interface está pronta; os módulos operacionais precisam que suas tabelas e integrações sejam configuradas e testadas.";
  } catch (error) {
    grid.innerHTML = `<article class="status-card"><span>Conexão</span><strong>Indisponível</strong><small>${error.message}</small></article>`;
  }
}
document.querySelectorAll(".admin-nav-link").forEach(el=>el.addEventListener("click",()=>{renderModule(el.dataset.view);document.getElementById("admin-sidebar").classList.remove("open")}));
document.querySelectorAll(".module-card").forEach(el=>el.addEventListener("click",()=>renderModule(el.dataset.view)));
document.getElementById("sidebar-toggle").addEventListener("click",()=>document.getElementById("admin-sidebar").classList.toggle("open"));
document.getElementById("logout-button").addEventListener("click",()=>{sessionStorage.removeItem("sipb-admin-token");window.location.replace("login.html")});
renderModule("inicio");
