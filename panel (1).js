"use strict";

// Server panel categories. DEMO: everything is stored in this browser.
// Real coins and payments must be checked and stored on the backend.
(() => {
    const FREE_COST = 50, FREE_DAYS = 7, DAILY_COINS = 10, YEAR_MONTHS = 10;
    const DAY = 86400000;
    const TABS = ["Overview", "Console", "Files", "Mods", "Schedules", "Backups", "Network", "Settings", "Renewal"];
    let server, data, tab = "Overview", editing = null;

    const read = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    };
    const write = (key, value) => {
        try { localStorage.setItem(key, JSON.stringify(value)); }
        catch { showToast("Could not save in this browser."); }
    };
    const save = () => write("bh_panel_" + server.id, data);
    const walletKey = () => "bh_wallet_" + state.user.username.toLowerCase();
    const wallet = () => read(walletKey(), { coins: 100, claimed: "" });
    const isFree = () => Number(server.priceCents) === 0;
    const esc = escapeHTML;

    const defaults = () => ({
        files: server.game === "rust"
            ? { "server/cfg/server.cfg": 'server.hostname "My Rust server"\nserver.maxplayers 50\n', "server/cfg/users.cfg": "" }
            : { "server.properties": "motd=A BlockHost server\nmax-players=20\ndifficulty=normal\n", "eula.txt": "eula=true\n", "plugins/readme.txt": "Put plugins here.\n" },
        schedules: [], backups: [],
        startup: { slots: server.game === "rust" ? 50 : 20, title: server.name, version: "latest" },
        expires: Date.parse(server.createdAt || new Date()) + (isFree() ? FREE_DAYS : 30) * DAY
    });

    // Build the menu and panes around the existing panel markup
    const content = $("panelOverview");
    const sidebar = document.querySelector(".sidebar");
    sidebar.querySelectorAll(".side-link").forEach(link => link.remove());
    const nav = document.createElement("nav");
    nav.className = "side-nav";
    nav.innerHTML = TABS.map(t => `<button type="button" class="side-link" data-tab="${t}">${t === "Files" ? "File manager" : t}</button>`).join("");
    sidebar.querySelector(".sidebar-foot").before(nav);

    const panes = {};
    TABS.forEach(t => {
        panes[t] = document.createElement("div");
        panes[t].className = "pane";
        content.insertBefore(panes[t], $("panelMessage"));
    });
    panes.Overview.append(content.querySelector(".power-card"), content.querySelector(".stat-grid"));
    const info = document.createElement("div");
    panes.Overview.append(info);
    panes.Console.append($("console"));
    $("console").insertAdjacentHTML("beforeend",
        `<form class="console-form" id="commandForm"><input id="commandInput" placeholder="Type a command, e.g. help" aria-label="Command" autocomplete="off"><button>Send</button></form>`);

    const card = (title, note, body) =>
        `<div class="console-card"><div class="console-head"><div><h2>${title}</h2><p>${note}</p></div></div>${body}</div>`;
    const row = (name, sub, actions) =>
        `<div class="row"><div><b>${esc(name)}</b><small>${esc(sub)}</small></div><div class="acts">${actions}</div></div>`;
    const btn = (act, label, id = "") =>
        `<button type="button" class="open-panel" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
    const form = (name, fields, label) =>
        `<form class="console-form" data-form="${name}">${fields}<button>${label}</button></form>`;

    // MOTD editor: server.properties is the source of truth
    const COLORS = { "0": "#000000", "1": "#0000aa", "2": "#00aa00", "3": "#00aaaa", "4": "#aa0000", "5": "#aa00aa", "6": "#ffaa00", "7": "#aaaaaa",
        "8": "#555555", "9": "#5555ff", a: "#55ff55", b: "#55ffff", c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff" };
    const STYLES = { l: ["Bold", "font-weight:700"], o: ["Italic", "font-style:italic"], n: ["Underline", "text-decoration:underline"], m: ["Strike", "text-decoration:line-through"] };

    const readMotd = () => ((data.files["server.properties"] || "").match(/^motd=(.*)$/m)?.[1] ?? "A BlockHost server")
        .replace(/\\u00a7/gi, "§").replace(/\\n/g, "\n");

    function writeMotd(text) {
        const line = "motd=" + text.split("\n").slice(0, 2).join("\\n");
        const file = data.files["server.properties"] || "";
        data.files["server.properties"] = /^motd=.*$/m.test(file) ? file.replace(/^motd=.*$/m, () => line) : line + "\n" + file;
    }

    function motdHTML(text) {
        return text.split("\n").slice(0, 2).map(line => {
            let color = "#aaaaaa", styles = new Set();
            return "<div>" + line.split(/(§[0-9a-fk-or])/i).map(part => {
                if (/^§[0-9a-fk-or]$/i.test(part)) {
                    const code = part[1].toLowerCase();
                    if (COLORS[code]) { color = COLORS[code]; styles = new Set(); }
                    else if (code === "r") { color = "#aaaaaa"; styles = new Set(); }
                    else if (STYLES[code]) styles.add(code);
                    return "";
                }
                const decoration = ["n", "m"].filter(c => styles.has(c)).map(c => c === "n" ? "underline" : "line-through").join(" ");
                const css = `color:${color};` + (styles.has("l") ? "font-weight:700;" : "") + (styles.has("o") ? "font-style:italic;" : "") + (decoration ? `text-decoration:${decoration};` : "");
                return part ? `<span style="${css}">${esc(part)}</span>` : "";
            }).join("") + "</div>";
        }).join("");
    }

    function motdCard() {
        const text = readMotd();
        const codeButton = (code, label, style) =>
            `<button type="button" class="motd-code" data-code="§${code}" title="${label}" aria-label="${label}" style="${style}">${code in COLORS ? "" : label}</button>`;
        return card("MOTD editor", "The message players see in their server list. Up to 2 lines.",
            `<div class="motd-preview"><b>${esc(data.startup.title)}</b><div id="motdPreview">${motdHTML(text)}</div></div>`
            + `<div class="motd-tools">${Object.entries(COLORS).map(([c, hex]) => codeButton(c, "Color " + c, "background:" + hex)).join("")}</div>`
            + `<div class="motd-tools">${Object.entries(STYLES).map(([c, [label, css]]) => codeButton(c, label, css)).join("")}${codeButton("r", "Reset", "")}</div>`
            + `<textarea id="motdInput" rows="2" maxlength="120" aria-label="MOTD text" spellcheck="false">${esc(text)}</textarea>`
            + `<div class="console-form">${btn("saveMotd", "Save MOTD")}</div>`);
    }

    // One-click installer (Modrinth, Minecraft only)
    const MODRINTH = "https://api.modrinth.com/v2";
    let search = { query: "", loader: "fabric", version: "", hits: [], note: "" }, installing = false;

    async function modrinth(path, params = {}) {
        const response = await fetch(`${MODRINTH}${path}?${new URLSearchParams(params)}`);
        if (!response.ok) throw new Error(`Modrinth error (${response.status})`);
        return response.json();
    }

    async function searchMods(values) {
        search = { ...search, ...values, hits: [], note: "Searching..." };
        render();
        const type = search.loader === "paper" ? "plugin" : "mod";
        try {
            const result = await modrinth("/search", {
                query: search.query, limit: 8,
                facets: JSON.stringify([[`project_type:${type}`], [`categories:${search.loader}`], [`versions:${search.version}`], ["server_side:required", "server_side:optional"]])
            });
            search.hits = result.hits;
            search.note = result.hits.length ? "" : "Nothing found. Check the game version or try another word.";
        } catch (error) { search.note = error.message; }
        render();
    }

    // Finds the newest matching release and everything it requires
    async function resolve(projectId, versionId, found) {
        if (projectId && found.has(projectId)) return;
        const version = versionId
            ? await modrinth(`/version/${versionId}`)
            : (await modrinth(`/project/${projectId}/version`, { loaders: JSON.stringify([search.loader]), game_versions: JSON.stringify([search.version]) }))[0];
        if (!version) throw new Error("A required file has no build for this version.");
        const file = version.files.find(f => f.primary) || version.files[0];
        found.set(version.project_id, { id: version.project_id, versionId: version.id, file: file.filename, folder: search.loader === "paper" ? "plugins" : "mods" });
        for (const dep of version.dependencies.filter(d => d.dependency_type === "required")) {
            await resolve(dep.project_id, dep.version_id, found);
        }
    }

    async function installMod(projectId) {
        if (installing) return;
        installing = true;
        const target = data, targetId = server.id;
        showToast("Installing...");
        try {
            const found = new Map();
            await resolve(projectId, null, found);
            target.mods = [...(target.mods || []).filter(m => !found.has(m.id)), ...found.values()];
            write("bh_panel_" + targetId, target);
            showToast(`Demo install: ${found.size} file(s) added.`);
        } catch (error) { showToast(error.message); }
        installing = false;
        render();
    }

    const views = {
        Mods: () => {
            if (server.game === "rust") return card("Mods", "One-click install supports Minecraft only for now.", "");
            const options = [["fabric", "Fabric"], ["forge", "Forge"], ["neoforge", "NeoForge"], ["paper", "Paper plugins"]]
                .map(([v, l]) => `<option value="${v}" ${v === search.loader ? "selected" : ""}>${l}</option>`).join("");
            return card("Install mods", "Search Modrinth. Demo: files are listed, not downloaded.",
                form("mods", `<input name="query" value="${esc(search.query)}" placeholder="Search, e.g. lithium" aria-label="Search"><select name="loader" aria-label="Loader">${options}</select><input name="version" value="${esc(search.version)}" placeholder="Game version, e.g. 1.21.1" aria-label="Game version" required>`, "Search")
                + (search.note ? `<p>${esc(search.note)}</p>` : "")
                + search.hits.map(h => row(h.title, h.description, btn("install", "Install", h.project_id))).join(""))
                + card("Installed", "", (data.mods || []).map(m => row(m.file, m.folder, btn("removeMod", "Remove", m.id))).join("") || "<p>Nothing installed yet.</p>");
        },

        Files: () => card("File manager", "Demo files, saved in this browser.",
            Object.keys(data.files).sort().map(f => row(f, `${data.files[f].length} characters`, btn("edit", "Edit", f) + btn("delFile", "Delete", f))).join("")
            + (editing !== null ? `<textarea id="editor" aria-label="${esc(editing)}">${esc(data.files[editing])}</textarea><div class="console-form">${btn("saveFile", "Save " + esc(editing))}${btn("closeFile", "Close")}</div>` : "")
            + form("file", `<input name="path" placeholder="New file, e.g. config/test.yml" maxlength="80" required>`, "Create file")),

        Schedules: () => card("Schedules", "Demo only: tasks are listed but never run.",
            (data.schedules.map((s, i) => row(s.name, `${s.action} every ${s.hours} h, ${s.on ? "on" : "paused"}`, btn("toggle", s.on ? "Pause" : "Resume", i) + btn("delSchedule", "Delete", i))).join("") || "<p>No schedules yet. Add one below.</p>")
            + form("schedule", `<input name="name" placeholder="Task name" maxlength="40" required><select name="action" aria-label="Action"><option>Restart</option><option>Backup</option><option>Stop</option><option>Start</option></select><input name="hours" type="number" min="1" max="168" placeholder="Every (hours)" required>`, "Add schedule")),

        Backups: () => card("Backups", "Demo backups keep a copy of your demo files. Up to 5.",
            (data.backups.map((b, i) => row(new Date(b.at).toLocaleString(), `${Object.keys(b.files).length} files`, btn("restore", "Restore", i) + btn("delBackup", "Delete", i))).join("") || "<p>No backups yet.</p>")
            + `<div class="console-form">${btn("backup", "Create backup")}</div>`),

        Network: () => card("Network", "An address is assigned once a real node is connected.",
            row("Server address", "Not assigned", "") + row("Default port", server.game === "rust" ? "28015" : "25565", "")),

        Settings: () => card("Settings", "Basic server settings (demo).",
            form("startup", `<input name="title" value="${esc(data.startup.title)}" aria-label="Server title" maxlength="60" required><input name="slots" type="number" min="1" max="500" value="${esc(data.startup.slots)}" aria-label="Player slots" required><input name="version" value="${esc(data.startup.version)}" aria-label="Game version" maxlength="20" required>`, "Save settings"))
            + (server.game === "rust" ? "" : motdCard()),

        Renewal: () => {
            const left = Math.max(0, Math.ceil((data.expires - Date.now()) / DAY));
            const status = row(isFree() ? "Free tier" : esc(server.planName), `${left} days left, until ${new Date(data.expires).toLocaleDateString()}`, "");
            if (isFree()) {
                return card("Renewal", "Free servers are renewed with coins.",
                    status + row(`${wallet().coins} coins`, "Your balance", btn("claim", `Claim ${DAILY_COINS} daily coins`))
                    + row(`Renew ${FREE_DAYS} days`, `${FREE_COST} coins`, btn("coins", "Pay with coins")));
            }
            const price = Number(server.priceCents);
            return card("Renewal", "Demo only. No money is taken.",
                status + row("Monthly", `${formatPrice(price)} for 30 days`, btn("month", "Renew monthly"))
                + row("Yearly", `${formatPrice(price * YEAR_MONTHS)} for 365 days, 2 months free`, btn("year", "Renew yearly")));
        }
    };

    function render() {
        $("panelName").textContent = $("sidebarName").textContent = data.startup.title;
        $("panelMeta").textContent = `${getGameName(server.game)} · ${server.planName || "Demo plan"}`;
        $("sidebarStatus").textContent = "Offline (demo)";
        $("panelMessage").hidden = true;
        TABS.forEach(t => panes[t].hidden = t !== tab);
        nav.querySelectorAll("button").forEach(b => b.classList.toggle("selected", b.dataset.tab === tab));
        if (views[tab]) panes[tab].innerHTML = views[tab]();
        info.innerHTML = card("Server information", "Configuration and connection details.",
            [["Server ID", server.id], ["Game", getGameName(server.game)], ["Plan", server.planName || "Demo plan"],
             ["Memory", formatMemory(server.memoryMb)], ["Storage", `${server.storageGb || "--"} GB`], ["Address", "Not assigned"]]
                .map(([k, v]) => row(k, String(v), "")).join(""));
    }

    function extend(days) {
        data.expires = Math.max(data.expires, Date.now()) + days * DAY;
        showToast(`Demo renewal: ${days} days added.`);
    }

    const actions = {
        edit: id => editing = id,
        closeFile: () => editing = null,
        saveFile: () => { data.files[editing] = $("editor").value; showToast("File saved."); },
        delFile: id => { if (confirm(`Delete ${id}?`)) { delete data.files[id]; if (editing === id) editing = null; } },
        toggle: i => data.schedules[i].on = !data.schedules[i].on,
        delSchedule: i => data.schedules.splice(i, 1),
        backup: () => { data.backups = [{ at: Date.now(), files: { ...data.files } }, ...data.backups].slice(0, 5); },
        restore: i => { if (confirm("Replace current files with this backup?")) { data.files = { ...data.backups[i].files }; editing = null; } },
        delBackup: i => { if (confirm("Delete this backup?")) data.backups.splice(i, 1); },
        saveMotd: () => { writeMotd($("motdInput").value); showToast("MOTD saved."); },
        install: id => { installMod(id); },
        removeMod: id => { data.mods = data.mods.filter(m => m.id !== id); },
        claim: () => {
            const w = wallet(), today = new Date().toDateString();
            if (w.claimed === today) return showToast("Already claimed today.");
            write(walletKey(), { coins: w.coins + DAILY_COINS, claimed: today });
        },
        coins: () => {
            const w = wallet();
            if (w.coins < FREE_COST) return showToast("Not enough coins.");
            write(walletKey(), { ...w, coins: w.coins - FREE_COST });
            extend(FREE_DAYS);
        },
        month: () => extend(30),
        year: () => extend(365)
    };

    content.addEventListener("click", event => {
        const button = event.target.closest("[data-act]");
        if (!button) return;
        actions[button.dataset.act](button.dataset.id);
        save();
        render();
    });

    content.addEventListener("input", event => {
        if (event.target.id !== "motdInput") return;
        const lines = event.target.value.split("\n");
        if (lines.length > 2) event.target.value = lines.slice(0, 2).join("\n");
        $("motdPreview").innerHTML = motdHTML(event.target.value);
    });

    content.addEventListener("click", event => {
        const button = event.target.closest("[data-code]");
        if (!button) return;
        const input = $("motdInput");
        input.setRangeText(button.dataset.code, input.selectionStart, input.selectionEnd, "end");
        input.focus();
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    content.addEventListener("submit", event => {
        event.preventDefault();
        if (event.target.id === "commandForm") {
            const command = $("commandInput").value.trim();
            if (!command) return;
            const reply = command === "help" ? "Demo commands: help, list, say <message>"
                : command === "list" ? "0 players online (demo)"
                : command.startsWith("say ") ? `[Server] ${command.slice(4)}`
                : "Not run: no real server is connected.";
            $("consoleLog").textContent += `\n> ${command}\n${reply}`;
            $("consoleLog").scrollTop = $("consoleLog").scrollHeight;
            event.target.reset();
            return;
        }
        const values = Object.fromEntries(new FormData(event.target));
        const type = event.target.dataset.form;
        if (type === "mods") return searchMods(values);
        if (type === "file") {
            const path = values.path.trim();
            if (!/^[\w.-]+(\/[\w.-]+)*$/.test(path) || Object.hasOwn(data.files, path)) return showToast("Use a new name with letters, numbers, dots or slashes.");
            data.files[path] = "";
            editing = path;
        }
        if (type === "schedule") data.schedules.push({ ...values, on: true });
        if (type === "startup") { data.startup = { ...data.startup, ...values }; showToast("Settings saved."); }
        save();
        render();
    });

    nav.addEventListener("click", event => {
        const button = event.target.closest("[data-tab]");
        if (!button) return;
        tab = button.dataset.tab;
        render();
    });

    window.addEventListener("blockhost:panel", event => {
        server = event.detail;
        data = read("bh_panel_" + server.id, null) || defaults();
        tab = "Overview";
        editing = null;
        search = { ...search, hits: [], note: "" };
        save();
        render();
    });
})();
