import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";

const SUPABASE_URL = "https://xvemeofxxawajxyvdftw.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_2MM8BqWAOaMqUlxf_xGmYw_6fwh5U5C";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
});

const APP_BASE_PATH = new URL("./", import.meta.url).pathname;
const APP_URL = new URL(APP_BASE_PATH, window.location.origin).href;
const LOGIN_URL = new URL("login/", APP_URL).href;
const page = document.body.dataset.page;

async function recolorLogos() {
  const logos = [...document.querySelectorAll(".recolor-logo")];
  await Promise.all(logos.map(async (image) => {
    try {
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        if (pixels.data[i + 3] === 0) continue;
        pixels.data[i] = 255;
        pixels.data[i + 1] = 66;
        pixels.data[i + 2] = 95;
      }
      context.putImageData(pixels, 0, 0);
      image.src = canvas.toDataURL("image/png");
    } catch {
      // Keep the original white logo if canvas processing is unavailable.
    }
  }));
}

function providerProfile(user) {
  const meta = user.user_metadata ?? {};
  const name = meta.full_name || meta.name || meta.global_name || meta.user_name || meta.username || "Agente";
  const avatar = meta.avatar_url || meta.picture || null;
  return { name: String(name).slice(0, 80), avatar };
}

function setAvatar(imageId, fallbackId, url, name) {
  const image = document.getElementById(imageId);
  const fallback = document.getElementById(fallbackId);
  if (!image || !fallback) return;
  fallback.textContent = (name || "A").trim().slice(0, 1).toUpperCase() || "A";
  if (!url) {
    image.removeAttribute("src");
    image.hidden = true;
    fallback.hidden = false;
    return;
  }
  image.onerror = () => { image.hidden = true; fallback.hidden = false; };
  image.onload = () => { image.hidden = false; fallback.hidden = true; };
  image.src = url;
}

async function initLogin() {
  await recolorLogos();
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    window.location.replace(APP_URL);
    return;
  }

  const button = document.getElementById("discord-login");
  const message = document.getElementById("login-message");
  const error = new URLSearchParams(location.search).get("error_description");
  if (error && message) message.textContent = "Não foi possível entrar. Tente novamente.";

  button?.addEventListener("click", async () => {
    button.disabled = true;
    button.querySelector("span:nth-child(2)").textContent = "Conectando ao Discord…";
    if (message) message.textContent = "";
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo: APP_URL },
    });
    if (oauthError) {
      button.disabled = false;
      button.querySelector("span:nth-child(2)").textContent = "Continuar com Discord";
      if (message) message.textContent = "Não foi possível iniciar o login. Confira a configuração do Discord e tente novamente.";
    }
  });
}

async function getOrCreateProfile(user) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url, role, created_at, updated_at")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data;

  const initial = providerProfile(user);
  const { data: created, error: insertError } = await supabase
    .from("profiles")
    .insert({ id: user.id, display_name: initial.name, avatar_url: initial.avatar })
    .select("id, display_name, avatar_url, role, created_at, updated_at")
    .single();
  if (insertError) throw insertError;
  return created;
}

function setAccountStatus(message, isError = false) {
  const status = document.getElementById("account-status");
  if (!status) return;
  status.textContent = message;
  status.style.color = isError ? "#ff8795" : "#9acb8c";
}

function openAccountMenu(profile) {
  const backdrop = document.getElementById("account-backdrop");
  document.getElementById("profile-name").value = profile.display_name;
  document.getElementById("profile-avatar-url").value = profile.avatar_url || "";
  document.getElementById("delete-confirmation").hidden = true;
  document.getElementById("confirm-delete-check").checked = false;
  document.getElementById("delete-account-button").disabled = true;
  setAccountStatus("");
  backdrop.hidden = false;
  document.getElementById("account-trigger").setAttribute("aria-expanded", "true");
  document.body.classList.add("account-menu-open");
  document.getElementById("account-close").focus();
}

function closeAccountMenu() {
  const backdrop = document.getElementById("account-backdrop");
  if (!backdrop || backdrop.hidden) return;
  backdrop.hidden = true;
  document.getElementById("account-trigger").setAttribute("aria-expanded", "false");
  document.body.classList.remove("account-menu-open");
  document.getElementById("account-trigger").focus();
}

function renderAccount(profile) {
  document.getElementById("account-trigger-name").textContent = profile.display_name;
  document.getElementById("account-trigger-role").textContent = profile.role;
  document.getElementById("account-panel-role").textContent = profile.role;
  setAvatar("account-avatar", "account-avatar-fallback", profile.avatar_url, profile.display_name);
  setAvatar("account-panel-avatar", "account-panel-avatar-fallback", profile.avatar_url, profile.display_name);
}

async function initApp() {
  const loading = document.getElementById("auth-loading");
  const appShell = document.getElementById("app-shell");
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session) {
    window.location.replace(LOGIN_URL);
    return;
  }

  try {
    const discordProfile = providerProfile(session.user);
    const profile = await getOrCreateProfile(session.user);
    renderAccount(profile);
    await recolorLogos();
    appShell.hidden = false;
    loading.hidden = true;

    const trigger = document.getElementById("account-trigger");
    trigger.hidden = false;
    trigger.addEventListener("click", () => openAccountMenu(profile));

    const backdrop = document.getElementById("account-backdrop");
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAccountMenu();
    });
    document.getElementById("account-close").addEventListener("click", closeAccountMenu);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAccountMenu();
    });

    const avatarInput = document.getElementById("profile-avatar-url");
    avatarInput.addEventListener("input", () => {
      setAvatar("account-panel-avatar", "account-panel-avatar-fallback", avatarInput.value.trim(), document.getElementById("profile-name").value || profile.display_name);
    });
    document.getElementById("profile-name").addEventListener("input", (event) => {
      setAvatar("account-panel-avatar", "account-panel-avatar-fallback", avatarInput.value.trim() || profile.avatar_url, event.target.value || profile.display_name);
    });
    document.getElementById("restore-discord-avatar").addEventListener("click", () => {
      avatarInput.value = discordProfile.avatar || "";
      setAvatar("account-panel-avatar", "account-panel-avatar-fallback", discordProfile.avatar, profile.display_name);
    });

    document.getElementById("profile-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const saveButton = document.getElementById("save-profile");
      const displayName = document.getElementById("profile-name").value.trim();
      const avatarUrl = avatarInput.value.trim() || null;
      if (!displayName || displayName.length > 80) {
        setAccountStatus("Informe um nome de até 80 caracteres.", true);
        return;
      }
      if (avatarUrl) {
        try {
          const parsed = new URL(avatarUrl);
          if (parsed.protocol !== "https:") throw new Error("HTTPS required");
        } catch {
          setAccountStatus("Use um link HTTPS válido para a foto.", true);
          return;
        }
      }

      saveButton.disabled = true;
      setAccountStatus("Salvando…");
      const { data, error } = await supabase
        .from("profiles")
        .update({ display_name: displayName, avatar_url: avatarUrl, updated_at: new Date().toISOString() })
        .eq("id", session.user.id)
        .select("id, display_name, avatar_url, role, created_at, updated_at")
        .single();
      saveButton.disabled = false;
      if (error) {
        setAccountStatus("Não foi possível salvar as alterações.", true);
        return;
      }
      Object.assign(profile, data);
      renderAccount(profile);
      setAccountStatus("Perfil atualizado.");
    });

    document.getElementById("logout-button").addEventListener("click", async (event) => {
      event.currentTarget.disabled = true;
      await supabase.auth.signOut();
      window.location.replace(LOGIN_URL);
    });

    document.getElementById("show-delete-confirm").addEventListener("click", () => {
      document.getElementById("delete-confirmation").hidden = false;
      document.getElementById("confirm-delete-check").focus();
    });
    document.getElementById("confirm-delete-check").addEventListener("change", (event) => {
      document.getElementById("delete-account-button").disabled = !event.target.checked;
    });
    document.getElementById("delete-account-button").addEventListener("click", async (event) => {
      if (!document.getElementById("confirm-delete-check").checked) return;
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "Excluindo conta…";
      const { error } = await supabase.functions.invoke("delete-own-account", { method: "POST" });
      if (error) {
        button.textContent = "Excluir permanentemente";
        setAccountStatus("Não foi possível excluir a conta. Tente novamente.", true);
        button.disabled = false;
        return;
      }
      await supabase.auth.signOut();
      window.location.replace(LOGIN_URL);
    });

    supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") window.location.replace(LOGIN_URL);
    });
  } catch (error) {
    loading.innerHTML = '<span class="loading-mark">!</span><span>Não consegui carregar seu perfil. Recarregue a página para tentar novamente.</span>';
    console.error("Erro ao carregar perfil:", error);
  }
}

if (page === "login") initLogin();
if (page === "app") initApp();
