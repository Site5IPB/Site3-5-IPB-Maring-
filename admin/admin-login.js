const API_URL = "https://sipb-maringa-api.siteipbmaringa.workers.dev";
const form = document.getElementById("login-form");
const message = document.getElementById("login-message");
const submit = document.getElementById("login-submit");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  submit.disabled = true;
  submit.textContent = "Verificando…";
  const usuario = document.getElementById("usuario").value.trim();
  const senha = document.getElementById("senha").value;
  try {
    const response = await fetch(`${API_URL}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario, senha })
    });
    const data = await response.json();
    if (!response.ok || !data.token) throw new Error(data.erro || "Não foi possível autenticar.");
    sessionStorage.setItem("sipb-admin-token", data.token);
    window.location.href = "index.html";
  } catch (error) {
    message.textContent = error.message || "Falha de conexão. Tente novamente.";
  } finally {
    submit.disabled = false;
    submit.textContent = "Entrar no painel";
    document.getElementById("senha").value = "";
  }
});
