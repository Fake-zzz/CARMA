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
let pendingCharacterDelete = null;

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
      const accent = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#ff425f";
      const color = accent.match(/^#([\da-f]{6})$/i)?.[1] || "ff425f";
      const red = parseInt(color.slice(0, 2), 16);
      const green = parseInt(color.slice(2, 4), 16);
      const blue = parseInt(color.slice(4, 6), 16);
      for (let i = 0; i < pixels.data.length; i += 4) {
        if (pixels.data[i + 3] === 0) continue;
        pixels.data[i] = red;
        pixels.data[i + 1] = green;
        pixels.data[i + 2] = blue;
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
  setAvatar("account-avatar", "account-avatar-fallback", profile.avatar_url, profile.display_name);
  setAvatar("account-panel-avatar", "account-panel-avatar-fallback", profile.avatar_url, profile.display_name);
}

async function loadCharacters(userId) {
  const container = document.getElementById("character-list");
  const { data, error } = await supabase
    .from("characters")
    .select("id, public_id, system_slug, name, character_data, created_at, updated_at")
    .eq("owner_id", userId)
    .eq("system_slug", ({ order1: "ordem1", jlurpg: "jlurpg", dagger: "dagger" })[page])
    .order("updated_at", { ascending: false });
  if (error) {
    container.innerHTML = '<p class="empty-state">Não foi possível carregar os personagens.</p>';
    console.error("Erro ao carregar personagens:", error);
    return;
  }
  if (!data?.length) {
    container.innerHTML = '<p class="empty-state">Sem Personagens</p>';
    return;
  }
  container.replaceChildren(...data.map((character) => {
    const card = document.createElement("article");
    card.className = "character-card";
    const link = document.createElement("a");
    link.className = "character-card-link";
    link.href = `personagem/${character.public_id}`;
    const name = document.createElement("h2");
    name.textContent = character.name;
    const summary = document.createElement("p");
    summary.className = "character-card-meta";
    summary.textContent = [character.character_data?.class, character.character_data?.origin, character.character_data?.nex ? `${character.character_data.nex}%` : "5%"].filter(Boolean).join(" · ");
    const created = document.createElement("p");
    created.className = "character-card-date";
    created.textContent = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(character.created_at));
    link.append(name, summary, created);

    const menuButton = document.createElement("button");
    menuButton.className = "character-menu-button";
    menuButton.type = "button";
    menuButton.setAttribute("aria-label", `Ações para ${character.name}`);
    menuButton.setAttribute("aria-haspopup", "menu");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.textContent = "•••";
    const menu = document.createElement("div");
    menu.className = "character-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const actions = [
      ["share", "Compartilhar"],
      ["duplicate", "Duplicar"],
      ["delete", "Excluir"],
    ];
    for (const [action, label] of actions) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = action === "delete" ? "character-menu-item is-danger" : "character-menu-item";
      item.setAttribute("role", "menuitem");
      item.textContent = label;
      item.addEventListener("click", async () => {
        menu.hidden = true;
        menuButton.setAttribute("aria-expanded", "false");
        if (action === "share") {
          const systemPath = character.system_slug === "jlurpg" ? "jlurpg/personagem" : "ordem1/personagem";
          const url = new URL(`${systemPath}/${character.public_id}`, APP_URL).href;
          try {
            await navigator.clipboard.writeText(url);
            item.textContent = "Link copiado!";
            setTimeout(() => { item.textContent = label; }, 1600);
          } catch {
            window.prompt("Copie o link do personagem:", url);
          }
        } else if (action === "duplicate") {
          const { error: duplicateError } = await supabase.from("characters").insert({
            owner_id: userId,
            system_slug: character.system_slug || (page === "order1" ? "ordem1" : "jlurpg"),
            name: `${character.name} (cópia)`.slice(0, 80),
            character_data: character.character_data ?? {},
          });
          if (duplicateError) {
            window.alert("Não foi possível duplicar a ficha. Tente novamente.");
            console.error("Erro ao duplicar personagem:", duplicateError);
          } else await loadCharacters(userId);
        } else if (action === "delete") {
          pendingCharacterDelete = { id: character.id, name: character.name, userId };
          document.getElementById("character-delete-name").textContent = character.name;
          document.getElementById("character-delete-check").checked = false;
          document.getElementById("character-delete-final").disabled = true;
          document.getElementById("character-delete-status").textContent = "";
          document.getElementById("character-delete-backdrop").hidden = false;
          document.getElementById("character-delete-close").focus();
        }
      });
      menu.append(item);
    }
    menuButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const shouldOpen = menu.hidden;
      container.querySelectorAll(".character-menu").forEach((other) => { other.hidden = true; });
      container.querySelectorAll(".character-menu-button").forEach((other) => other.setAttribute("aria-expanded", "false"));
      menu.hidden = !shouldOpen;
      menuButton.setAttribute("aria-expanded", String(shouldOpen));
    });
    card.append(link, menuButton, menu);
    return card;
  }));
}

async function loadCampaigns(userId) {
  const container = document.getElementById("campaign-list");
  const [owned, memberships] = await Promise.all([
    supabase.from("campaigns").select("id, name, updated_at").eq("owner_id", userId).eq("is_active", true),
    supabase.from("campaign_members").select("campaign:campaigns!inner(id, name, updated_at, is_active)").eq("user_id", userId).eq("campaign.is_active", true),
  ]);
  if (owned.error || memberships.error) {
    container.innerHTML = '<p class="empty-state">Não foi possível carregar as campanhas.</p>';
    console.error("Erro ao carregar campanhas:", owned.error || memberships.error);
    return;
  }
  const campaigns = new Map();
  for (const campaign of owned.data ?? []) campaigns.set(campaign.id, campaign);
  for (const row of memberships.data ?? []) if (row.campaign) campaigns.set(row.campaign.id, row.campaign);
  const list = [...campaigns.values()].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  if (!list.length) {
    container.innerHTML = '<p class="empty-state">Sem Campanhas Ativas</p>';
    return;
  }
  container.replaceChildren(...list.map((campaign) => {
    const card = document.createElement("article");
    card.className = "campaign-card";
    const name = document.createElement("h3");
    name.textContent = campaign.name;
    card.append(name);
    return card;
  }));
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
    const profile = await getOrCreateProfile(session.user);
    renderAccount(profile);
    await recolorLogos();
    appShell.hidden = false;
    loading.hidden = true;
    if (["order1", "jlurpg", "dagger"].includes(page)) await loadCharacters(session.user.id);
    if (page === "order1") document.querySelector(".create-character-button")?.addEventListener("click", () => { window.location.href = "novo-personagem/"; });
    if (page === "app") await loadCampaigns(session.user.id);

    const menuToggle = document.querySelector(".menu-toggle");
    const siteNav = document.getElementById("site-nav");
    if (menuToggle && siteNav) {
      menuToggle.addEventListener("click", () => {
        const isOpen = siteNav.classList.toggle("is-open");
        menuToggle.setAttribute("aria-expanded", String(isOpen));
      });
    }

    const trigger = document.getElementById("account-trigger");
    trigger.hidden = false;
    trigger.addEventListener("click", () => openAccountMenu(profile));

    const deleteBackdrop = document.getElementById("character-delete-backdrop");
    const closeCharacterDelete = () => {
      deleteBackdrop.hidden = true;
      pendingCharacterDelete = null;
    };
    document.getElementById("character-delete-close").addEventListener("click", closeCharacterDelete);
    deleteBackdrop.addEventListener("click", (event) => {
      if (event.target === deleteBackdrop) closeCharacterDelete();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !deleteBackdrop.hidden) closeCharacterDelete();
    });
    document.getElementById("character-delete-check").addEventListener("change", (event) => {
      document.getElementById("character-delete-final").disabled = !event.target.checked;
    });
    document.getElementById("character-delete-final").addEventListener("click", async (event) => {
      if (!pendingCharacterDelete || !document.getElementById("character-delete-check").checked) return;
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "Excluindo…";
      const { error } = await supabase.from("characters").delete().eq("id", pendingCharacterDelete.id);
      if (error) {
        document.getElementById("character-delete-status").textContent = "Não foi possível excluir a ficha. Tente novamente.";
        button.textContent = "Excluir permanentemente";
        button.disabled = false;
        console.error("Erro ao excluir personagem:", error);
        return;
      }
      const userId = pendingCharacterDelete.userId;
      closeCharacterDelete();
      button.textContent = "Excluir permanentemente";
      await loadCharacters(userId);
    });

    const backdrop = document.getElementById("account-backdrop");
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAccountMenu();
    });
    document.getElementById("account-close").addEventListener("click", closeAccountMenu);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAccountMenu();
    });

    document.getElementById("profile-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const saveButton = document.getElementById("save-profile");
      const displayName = document.getElementById("profile-name").value.trim();
      if (!displayName || displayName.length > 80) {
        setAccountStatus("Informe um nome de até 80 caracteres.", true);
        return;
      }
      saveButton.disabled = true;
      setAccountStatus("Salvando…");
      const { data, error } = await supabase
        .from("profiles")
        .update({ display_name: displayName, updated_at: new Date().toISOString() })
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

if (page === "character") initCharacterPage().catch((error) => { console.error("Erro ao renderizar ficha:", error); const loading = document.getElementById("character-loading"); if (loading) loading.textContent = "Não foi possível carregar a ficha. Atualize a página para tentar novamente."; });
if (page === "login") initLogin();
if (page === "app" || ["order1", "jlurpg", "dagger", "new-character"].includes(page)) initApp();

const CHARACTER_DEFAULTS = {
  class: "Combatente", origin: "Nenhuma",
  attributes: { agi: 1, int: 1, for: 1, pre: 1, vig: 1 },
  nex: 5, pd_per_turn: 0, movement: 0,
  hp: { current: 0, max: 0 }, sanity: { current: 0, max: 0 },
  effort: { current: 0, max: 0 }, defense: 0, defense_equipment: 0, defense_other: 0, block: 0, dodge: 0,
  protection: "Nenhuma", resistances: "", proficiencies: "",
};

function fillCharacterForm(data) {
  for (const [key, value] of Object.entries(data)) {
    if (key === "attributes" || key === "hp" || key === "sanity" || key === "effort") {
      for (const [subkey, subvalue] of Object.entries(value ?? {})) {
        const input = document.querySelector(`[name="${key}.${subkey}"]`);
        if (input) input.value = subvalue;
      }
    } else {
      const input = document.querySelector(`[name="${key}"]`);
      if (input) input.value = value ?? "";
    }
  }
}

function readCharacterForm() {
  const data = structuredClone(CHARACTER_DEFAULTS);
  const form = document.getElementById("character-form");
  for (const [key, value] of Object.entries(data)) {
    if (key === "attributes" || key === "hp" || key === "sanity" || key === "effort") {
      for (const subkey of Object.keys(value)) {
        const input = form.elements.namedItem(`${key}.${subkey}`);
        data[key][subkey] = Number(input.value || 0);
      }
    } else {
      const input = form.elements.namedItem(key);
      data[key] = ["nex", "pd_per_turn", "movement", "defense", "defense_equipment", "defense_other", "block", "dodge"].includes(key) ? Number(input.value || 0) : input.value;
    }
  }
  return data;
}

async function initCharacterPage() {
  await recolorLogos();
  const loading = document.getElementById("character-loading");
  const form = document.getElementById("character-form");
  const id = location.pathname.match(/\/ordem1\/personagem\/([A-Za-z0-9]{20})\/?$/)?.[1];
  if (!id) { loading.textContent = "Link de personagem inválido."; return; }

  const { data: publicRows, error: publicError } = await supabase.rpc("get_public_character", { p_public_id: id });
  const publicCharacter = publicRows?.[0];
  if (publicError || !publicCharacter || publicCharacter.system_slug !== "ordem1") {
    loading.textContent = "Personagem não encontrado.";
    return;
  }

  let ownedCharacter = null;
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    const { data } = await supabase.from("characters").select("id, owner_id, name, character_data").eq("public_id", id).maybeSingle();
    if (data?.owner_id === session.user.id) ownedCharacter = data;
  }

  const character = ownedCharacter ?? publicCharacter;
  const data = { ...CHARACTER_DEFAULTS, ...(character.character_data ?? {}) };
  data.attributes = { ...CHARACTER_DEFAULTS.attributes, ...(character.character_data?.attributes ?? {}) };
  const origin = character.character_data?.origin;
  data.origin = typeof origin === "object" ? (origin?.name || "Nenhuma") : (origin || "Nenhuma");
  for (const key of ["hp", "sanity", "effort"]) data[key] = { ...CHARACTER_DEFAULTS[key], ...(character.character_data?.[key] ?? {}) };
  document.getElementById("character-name").value = character.name;
  if (document.getElementById("sheet-title")) document.getElementById("sheet-title").textContent = character.name;
  document.getElementById("class-name").textContent = data.class || "—";
  document.getElementById("origin-name").textContent = data.origin;
  document.getElementById("portrait-mark").textContent = (character.name || "?").trim().slice(0,1).toUpperCase();
  document.getElementById("origin-power-name").textContent = origin?.powerName || "Poder de Origem";
  document.getElementById("origin-power-description").textContent = origin?.powerDescription || "Nenhum poder de origem selecionado.";
  document.getElementById("character-history").textContent = character.character_data?.history || "Nenhum histórico informado.";
  document.getElementById("character-objective").textContent = character.character_data?.objective || "Nenhum objetivo informado.";
  document.getElementById("character-appearance").textContent = character.character_data?.appearance || "Nenhuma descrição informada.";
  document.getElementById("class-description-title").textContent = data.class || "Classe";
  document.getElementById("class-description").textContent = "PV iniciais: 20 + VIG; PE iniciais: 2 + PRE; Sanidade inicial: 12. Proficiências e progressão de classe.";
  const skillRows = [["Acrobacia","agi"],["Adestramento","pre"],["Artes","pre"],["Atletismo","for"],["Atualidades","int"],["Ciências","int"],["Crime","agi"],["Diplomacia","pre"],["Enganação","pre"],["Fortitude","vig"],["Furtividade","agi"],["Iniciativa","agi"],["Intimidação","pre"],["Intuição","pre"],["Investigação","int"],["Luta","for"],["Medicina","int"],["Ocultismo","int"],["Percepção","pre"],["Pilotagem","agi"],["Pontaria","agi"],["Profissão","int"],["Reflexos","agi"],["Religião","pre"],["Sobrevivência","int"],["Tática","int"],["Tecnologia","int"],["Vontade","pre"]];
  document.getElementById("skills-list").innerHTML = skillRows.map(([n,a]) => `<div class="skill-row"><span>${n}</span><span>( ${a.toUpperCase()} )</span><span>( 0 )</span><span>0</span><span>0</span></div>`).join("");
  document.querySelectorAll("[data-sheet-tab]").forEach(button => button.addEventListener("click", () => { document.querySelectorAll("[data-sheet-tab]").forEach(b => b.classList.toggle("active", b===button)); document.querySelectorAll("[data-sheet-panel]").forEach(p => p.classList.toggle("active", p.dataset.sheetPanel===button.dataset.sheetTab)); }));
  const numericFields = [...form.querySelectorAll('input[inputmode="numeric"]')];
  numericFields.forEach(input => input.addEventListener("input", () => { input.value = input.value.replace(/[^0-9]/g, ""); }));
  const syncResourceBars = () => {
    for (const key of ["hp", "sanity", "effort"]) {
      const current = Number(form.elements.namedItem(key+".current")?.value || 0);
      const max = Number(form.elements.namedItem(key+".max")?.value || 0);
      const control = form.querySelector(".resource-block."+({hp:"hp",sanity:"sanity",effort:"effort"})[key]+" .resource-control");
      if (control) control.style.setProperty("--resource-fill", (max > 0 ? Math.max(0,Math.min(100,current/max*100)) : 0)+"%");
    }
  };
  syncResourceBars();
  form.querySelectorAll('.resource-value input').forEach(input => input.addEventListener("input", syncResourceBars));
  document.querySelectorAll(".ability-card").forEach(card => {
    const summary=card.querySelector("summary"), body=card.querySelector("p");
    if (!summary || !body) return;
    summary.addEventListener("click", event => {
      event.preventDefault();
      if (card.open) {
        const height=body.getBoundingClientRect().height;
        body.style.height=height+"px";
        const animation=body.animate([{height:height+"px",opacity:1},{height:"0px",opacity:0}],{duration:220,easing:"ease"});
        animation.onfinish=()=>{card.open=false;body.style.height="";};
      } else {
        card.open=true;body.style.height="0px";
        requestAnimationFrame(()=>{const height=body.scrollHeight;const animation=body.animate([{height:"0px",opacity:0},{height:height+"px",opacity:1}],{duration:220,easing:"ease"});animation.onfinish=()=>body.style.height="";});
      }
    });
  });
  fillCharacterForm(data);
  const defenseInput = form.elements.namedItem("defense");
  const calcDefense = () => { defenseInput.value = 10 + Number(form.elements.namedItem("attributes.agi").value || 0) + Number(form.elements.namedItem("defense_equipment").value || 0) + Number(form.elements.namedItem("defense_other").value || 0); };
  ["attributes.agi", "defense_equipment", "defense_other"].forEach(name => form.elements.namedItem(name).addEventListener("input", calcDefense));
  calcDefense();
  form.querySelectorAll("input, select").forEach((input) => { input.disabled = !ownedCharacter; });
  form.querySelectorAll(".resource-adjust").forEach((button) => { button.disabled = !ownedCharacter; });
  document.getElementById("attribute-edit").disabled = !ownedCharacter;
  document.getElementById("character-loading").hidden = true;
  document.getElementById("character-content").hidden = false;
  document.getElementById("character-access").textContent = ownedCharacter ? "Suas alterações são salvas automaticamente." : "Visualização somente leitura.";

  if (!ownedCharacter) return;
  const attrEdit = document.getElementById("attribute-edit");
  const attrInputs = [...form.querySelectorAll(".attribute-wheel input")];
  let attrEditing = false;
  if (attrEdit) {
    attrEdit.disabled = !ownedCharacter;
    attrEdit.addEventListener("click", () => {
      if (!ownedCharacter) return;
      attrEditing = !attrEditing;
      attrInputs.forEach(input => { input.disabled = !attrEditing; });
      attrEdit.textContent = attrEditing ? "✓" : "✎";
      attrEdit.setAttribute("aria-label", attrEditing ? "Salvar atributos" : "Editar atributos");
      if (!attrEditing) form.dispatchEvent(new Event("change", { bubbles: true }));
    });
    attrInputs.forEach(input => { input.disabled = true; });
  }
  form.querySelectorAll(".resource-adjust").forEach(button => {
    button.disabled = !ownedCharacter;
    button.addEventListener("click", () => {
      if (!ownedCharacter) return;
      const input = form.elements.namedItem(button.dataset.target);
      const maxName = button.dataset.target.replace(".current", ".max");
      const max = Number(form.elements.namedItem(maxName)?.value ?? Infinity);
      const limit = max > 0 ? max : Infinity;
      input.value = Math.max(0, Math.min(limit, Number(input.value || 0) + Number(button.dataset.delta)));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  let saveTimer;
  form.addEventListener("input", scheduleSave);
  form.addEventListener("change", scheduleSave);
  function scheduleSave() {
    clearTimeout(saveTimer);
    document.getElementById("save-status").textContent = "Alterações pendentes…";
    saveTimer = setTimeout(save, 500);
  }
  async function save() {
    const name = document.getElementById("character-name").value.trim() || "Sem nome";
    const characterData = readCharacterForm();
    document.getElementById("save-status").textContent = "Salvando…";
    const { error } = await supabase.from("characters").update({
      name, character_data: characterData, updated_at: new Date().toISOString(),
    }).eq("id", ownedCharacter.id);
    document.getElementById("save-status").textContent = error ? "Falha ao salvar. Tente novamente." : "Salvo automaticamente.";
  }
}


if(document.body.dataset.page==="new-character"){
(async()=>{const root=document.querySelector(".wizard"), key="carma-draft", names=["Combatente","Especialista","Ocultista","Mundano","Sobrevivente"], attrs=["agi","int","for","pre","vig"];
let draft=JSON.parse(sessionStorage.getItem(key)||"{}"), tab=0, origins=[], completed=false;const save=()=>sessionStorage.setItem(key,JSON.stringify(draft)), toast=t=>{const e=document.getElementById("toast");e.textContent=t;setTimeout(()=>e.textContent="",2400)};
root.querySelectorAll("input,textarea").forEach(x=>{x.value=draft[x.name]||"";x.oninput=()=>{draft[x.name]=x.value;save()}});
fetch("../../assets/data/ordem1/origins.json").then(r=>r.json()).then(v=>{origins=v;renderOrigins()}).catch(()=>{});
function renderOrigins(){const cats=[...new Set(origins.map(o=>o.category))],f=document.getElementById("origin-filters");f.innerHTML='<button data-cat="">Todas</button>'+cats.map(x=>'<button data-cat="'+x+'">'+x+'</button>').join("");f.onclick=e=>{if(e.target.dataset.cat!==undefined)list(e.target.dataset.cat)};list("")}
function list(cat){const el=document.getElementById("origin-list");el.innerHTML="";origins.filter(o=>!cat||o.category===cat).slice().sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name)).forEach(o=>{let b=document.createElement("button");b.textContent=o.name;b.className="origin-option";b.style.setProperty("--origin-color",o.color);b.onclick=()=>{draft.origin=o;save();el.querySelectorAll("button").forEach(x=>x.classList.toggle("selected",x===b));document.getElementById("origin-detail").innerHTML="<h2>"+o.name+"</h2><p>"+o.description+"</p><p>Perícias: "+o.skills+"</p><h3>"+o.powerName+"</h3><p>"+o.powerDescription+"</p>"};el.append(b)})}
document.getElementById("class-list").innerHTML=names.map(n=>'<button data-class="'+n+'">'+n+'</button>').join("");document.getElementById("class-list").onclick=e=>{if(e.target.dataset.class){draft.class=e.target.dataset.class;save();document.getElementById("class-detail").innerHTML="<p>PV: 20 + VIG; por NEX: 4 PV (+VIG)</p><p>PE: 2 + PRE; por NEX: 2 PE (+PRE)</p><p>Sanidade: 12; por NEX: 3 SAN</p><p>Proficiências: Armas simples, táticas e proteções leves.</p>";document.querySelectorAll("[data-class]").forEach(b=>b.classList.toggle("selected",b.dataset.class===draft.class));update()}};
document.getElementById("progression").innerHTML=[[5,"Ataque especial (2 PE, +5)",1],[10,"Habilidade de Trilha",2],[15,"Poder de combatente",3],[20,"Aumento de atributo",4],[25,"Ataque especial (3 PE, +10)",5],[30,"Poder de combatente",6],[35,"Grau de treinamento",7],[40,"Habilidade de Trilha",8],[45,"Poder de combatente",9],[50,"Aumento de atributo, versatilidade",10],[55,"Ataque especial (4 PE, +15)",11],[60,"Poder de combatente",12],[65,"Habilidade de Trilha",13],[70,"Grau de treinamento",14],[75,"Poder de combatente",15],[80,"Aumento de atributo",16],[85,"Ataque especial (5 PE, +20)",17],[90,"Poder de combatente",18],[95,"Aumento de atributo",19],[99,"Habilidade de trilha",20]].map(x=>"<p><b>"+x[0]+"%</b><span>"+x[1]+"</span><b>"+x[2]+" PE</b></p>").join("");
document.getElementById("attrs").innerHTML=attrs.map(a=>'<label>'+a.toUpperCase()+'<input type="number" name="attr-'+a+'" min="0" max="3" value="'+(draft["attr-"+a]??1)+'"></label>').join("");
const update=()=>{let v=attrs.map(a=>+root.querySelector('[name="attr-'+a+'"]').value),z=v.filter(n=>n===0).length;if(z>1){toast("Apenas um atributo pode ser 0.");document.getElementById("finish").disabled=true;document.getElementById("remaining").dataset.value="-1";return}let budget=(["Mundano","Sobrevivente"].includes(draft.class)?3:4)+(z===1?1:0);let spent=v.reduce((s,n)=>s+Math.max(0,n-1),0);let left=budget-spent;document.getElementById("remaining").textContent=Math.max(0,left);document.getElementById("remaining").dataset.value=String(left);document.getElementById("finish").disabled=false;draft.attributes=Object.fromEntries(attrs.map((a,i)=>[a,v[i]]));save()};
root.querySelectorAll('#attrs input').forEach(x=>x.oninput=()=>{if(+x.value>3){x.value=3;toast("O limite máximo é 3.")}update()});
function show(n){tab=Math.max(0,Math.min(3,n));root.querySelectorAll("[data-page]").forEach(x=>x.hidden=+x.dataset.page!==tab);root.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",+x.dataset.tab===tab));document.getElementById("back").hidden=tab===0;document.getElementById("next").hidden=tab===3}
root.querySelector(".wizard-tabs").onclick=e=>{if(e.target.dataset.tab)show(+e.target.dataset.tab)};addEventListener("beforeunload",e=>{if(!completed&&Object.keys(draft).length){e.preventDefault();e.returnValue=""}});
document.getElementById("finish").onclick=async()=>{update();if(+document.getElementById("remaining").dataset.value!==0){toast("Distribua todos os pontos antes de concluir.");return}if(!draft.name||!draft.class||!draft.attributes){toast("Preencha nome, classe e atributos.");return}let u=(await supabase.auth.getUser()).data.user;let r=await supabase.from("characters").insert({owner_id:u.id,system_slug:"ordem1",name:draft.name,character_data:draft}).select("public_id").single();if(r.error){toast("Erro ao salvar personagem.");return}completed=true;sessionStorage.removeItem(key);location.href="../personagem/"+r.data.public_id+"/"};show(0)
})()}