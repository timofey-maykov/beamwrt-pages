// Keep LuCI views intact. All simulated RPC state is scoped to this demo tab.
const note = t(
  "Только в демо, роутер и аккаунт не изменятся",
  "Demo only, your router and account will not change",
  "仅供演示，不会更改路由器和账户",
);
function el(tag, attrs, children) {
  if (Array.isArray(tag)) return E(tag.length ? tag : attrs || []);
  if (
    typeof attrs === "string" ||
    Array.isArray(attrs) ||
    attrs instanceof Node
  )
    return E(tag, {}, attrs);
  return E(tag, attrs, children);
}
function save() {
  sessionStorage.setItem(key, JSON.stringify(state));
}
const ok = { ok: true };
function data(value) {
  return { ...ok, data: value };
}
function store(method, name = "", feed, page = 0) {
  const requests = (opts.requests ??= []);
  if (method === "profile")
    return {
      device: "rc06",
      version: profile.version,
      report: [
        "BEAM_PROFILE_1",
        "board=xiaomi,be7000",
        "version=" + profile.version,
        "kernel=" + profile.kernel,
        "packages=" +
          (catalogRows.filter((r) => r[6]).length + state.packages.length),
        "overlay=" + ((opts.extroot ?? true) ? "disk" : "flash"),
        "bql=" + ((opts.bql ?? true) ? "Y" : "N"),
        "",
      ].join("\n"),
    };
  if (method === "history") return { items: requests };
  if (method === "search") {
    const q = name.toLowerCase();
    const rows = catalogRows.filter(
      (r) => (!feed || r[7] === feed) && r[0].toLowerCase().includes(q),
    );
    if (q) rows.sort((a, b) => Number(b[0] === q) - Number(a[0] === q));
    return {
      count: catalogRows.length,
      total: rows.length,
      items: rows
        .slice(page * 15, page * 15 + 15)
        .map(([name, version, , , , , , feed, category, title]) => ({
          name,
          version,
          feed,
          category,
          title,
        })),
    };
  }
  const row = catalogRows.find((r) => r[0] === name);
  if (!row) return { state: "failed" };
  if (method === "forget") {
    opts.requests = requests.filter((r) => r.name !== name);
    save();
    return { state: "removed" };
  }
  if (row[6] || state.packages.includes(name)) return { state: "installed" };
  if (!row[2] && !row[3]) return { state: "failed" };
  if (method === "request" && !requests.some((r) => r.name === name)) {
    requests.unshift({ name, stamp: Math.floor(Date.now() / 1000) });
    save();
  }
  if (!row[2] && !requests.some((r) => r.name === name))
    return { state: "missing" };
  if (method === "prepare")
    return {
      state: "plan",
      items: "(1/1) Installing " + name,
      hash: "demo",
      size: row[4] || 0,
      free: 33554432,
    };
  if (method === "install") {
    state.packages.push(name);
    save();
    return { state: "installed" };
  }
  return { state: row[2] ? "feed" : "ready" };
}
function respond(object, method, a, b) {
  const id = object + "." + method;
  const version = profile.version;
  const ext = opts.extroot ?? true;
  switch (id) {
    case "system.board":
      return {
        board_name: "xiaomi,be7000",
        model: profile.name,
        release: { description: "Beam WRT " + version },
      };
    case "rc.list":
      return Object.fromEntries(
        profile.services.map((n) => [
          n,
          {
            start: profile.enabled[n] ?? 99,
            enabled: opts["svc" + n] ?? Object.hasOwn(profile.enabled, n),
          },
        ]),
      );
    case "rc.init":
      if (["enable", "disable"].includes(b)) opts["svc" + a] = b === "enable";
      save();
      return 0;
    case "system.reboot":
      state.boot = Date.now();
      save();
      return 0;
    case "luci.getProcessList":
      return ["procd", "ubusd", "uhttpd", "dnsmasq", "netifd", "hostapd"]
        .map((COMMAND, i) => ({
          COMMAND,
          PID: i ? 100 + i : 1,
          USER: "root",
          "%CPU": i,
          "%MEM": 1,
        }))
        .filter((proc) => !opts["kill" + proc.PID]);
    case "be7000-update.check":
      return ok;
    case "be7000-update.autocheck_set":
      opts.auto = !!Number(a);
      break;
    case "beam-profile.status":
      return { version, state: opts.beamLinked ? "linked" : "off" };
    case "beam-profile.start":
      opts.beamLinked = true;
      save();
      return { claim: "0".repeat(64) };
    case "beam-profile.forget":
      opts.beamLinked = false;
      break;
    case "beam-installs.status":
      return { enabled: !!opts.beamStats };
    case "beam-installs.enable":
    case "beam-installs.disable":
      opts.beamStats = method === "enable";
      break;
    case "be7000-ppe.status":
      return {
        present: true,
        hw_conns: 42,
        nat: opts.ppe ?? true,
        bridge: opts.bridge ?? true,
        bridge_active: opts.bridge ?? true,
        bql: opts.bql ?? true,
        bql_active: opts.bql ?? true,
      };
    case "be7000-ppe.set":
      opts[a === "nat" ? "ppe" : a] = !!Number(b);
      break;
    case "be7000-crash.status":
      return {
        configured: true,
        state: opts["be7000_crash.enabled"] === "1" ? "ready" : "off",
        id: opts["be7000_crash.enabled"] === "1" ? "DEMO" : "",
      };
    case "be7000-storage.revert":
    case "be7000-storage.use":
      opts.extroot = method === "use";
      break;
    case "be7000-storage.status":
      return data({
        extroot_enabled: ext ? "1" : "0",
        available_kb: ext ? 30146560 : 32768,
        total_kb: ext ? 33554432 : 65536,
        device: ext ? "/dev/sda1" : "ubi0",
      });
    case "be7000-storage.list":
      return data([
        {
          model: "Demo USB",
          device: "/dev/sda1",
          size_mb: 32768,
          mounted: ext,
        },
      ]);
    case "be7000-storage.reset_status":
      return data({ inspect_ok: true });
    case "be7000-slots.switch":
      opts.slot = Number(a);
      persist(note);
      break;
    case "be7000-slots.status":
      return {
        current: opts.slot ?? 1,
        this: "Beam WRT " + version,
        last_success: 1,
        ota_reboot: 0,
        try_sys1_failed: 0,
        try_sys2_failed: 0,
        boot_success: 1,
      };
    case "be7000-slots.storage_status":
      return {
        active: false,
        configured: false,
        backups: [],
        capacity_kb: 65536,
        free_kb: 32768,
        overlay_used_kb: 14336,
        fit_cfg_kb: 32768,
      };
    case "be7000-slots.info":
      return { kind: "stock" };
    case "be7000-update.status":
      return {
        ...ok,
        installed: { version, tag: "v" + version },
        latest: { available: false, latest: version },
        autocheck: opts.auto ?? true,
      };
    case "be7000-addons.status": {
      const installed = a === "hybrid-failover" || opts["addon." + a];
      return {
        installed: installed ? "demo" : "",
        feed: "demo",
        manual: false,
        newer: false,
        panel: !!installed,
        service: !!installed,
        running: !!installed,
      };
    }
    case "be7000-addons.install":
      opts["addon." + a] = true;
      persist(note);
      break;
    case "be7000-docker.status":
      return data({ installed: true, daemon_ok: true, version: "Demo" });
    case "be7000-docker.stacks":
      return data(
        Object.entries((opts.stacks ??= { web: true })).map(([name, on]) => ({
          name,
          state: on ? "running" : "stopped",
        })),
      );
    case "be7000-docker.firewall_status":
      return data({ configured: true });
    case "be7000-docker.stack_read":
      return data({ compose: "services:\n  web:\n    image: nginx:alpine" });
    case "be7000-docker.stack_up":
    case "be7000-docker.stack_down":
    case "be7000-docker.stack_write":
      if (a)
        Object.defineProperty(opts.stacks, a, {
          value: method === "stack_up",
          enumerable: true,
          configurable: true,
        });
      break;
    case "be7000-docker.stack_remove":
      delete opts.stacks[a];
      break;
    default:
      return { ok: false, error: note, output: note };
  }
  save();
  return ok;
}
const form = {
  Flag: "checkbox",
  ListValue: "select",
  Value: "text",
  Button: "button",
};
form.Map = class DemoMap {
  fields = [];
  constructor(name, title, description) {
    Object.assign(this, { name, title, description });
  }
  section() {
    return {
      option: (type, id, label, help) => {
        const item = {
          id,
          label,
          help,
          type,
          values: [],
          value(k, v) {
            this.values.push([k, v]);
          },
          depends(k, v) {
            this.when = [k, v];
          },
        };
        this.fields.push(item);
        return item;
      },
    };
  }
  async render() {
    const fields = this.fields;
    const saveFields = () => {
      for (const f of fields) {
        if (f.validate && f.validate(null, f.input.value) !== true) {
          f.input.reportValidity();
          return;
        }
        if (f.type !== "button") opts[f.key] = f.formvalue();
      }
      persist(note);
    };
    const nodes = fields.map((f) => {
      f.key = this.name + "." + f.id;
      const value = opts[f.key] ?? f.default;
      const tag = f.type === "select" ? "select" : "input";
      f.input = E(
        tag,
        { "aria-label": f.label, type: f.type, placeholder: f.placeholder },
        f.values.map(([k, v]) =>
          E("option", { value: k, selected: value === k }, v),
        ),
      );
      if (f.type === "checkbox") f.input.checked = value === "1";
      if (f.type === "text") {
        f.input.value = value || "";
        f.input.oninput = () => {
          const error = f.validate?.(null, f.input.value);
          f.input.setCustomValidity(typeof error === "string" ? error : "");
        };
      }
      f.formvalue = () =>
        f.type === "checkbox" ? (f.input.checked ? "1" : "0") : f.input.value;
      return (f.node = field(f.label, [
        f.type === "button" ? action(f.inputtitle, saveFields) : f.input,
        f.help && E("p", {}, f.help),
      ]));
    });
    for (const f of fields)
      if (f.when) {
        const parent = fields.find((p) => p.id === f.when[0]);
        const update = () => (f.node.hidden = parent.formvalue() !== f.when[1]);
        parent.input.addEventListener("change", update);
        update();
      }
    return section(this.title, [
      this.description,
      ...nodes,
      action(apply, saveFields),
    ]);
  }
};
function updateTable(target, rows) {
  const table =
    typeof target === "string" ? document.querySelector(target) : target;
  while (table.rows.length > 1) table.deleteRow(1);
  for (const row of rows)
    table.append(
      E(
        "tr",
        { class: "tr" },
        row.map((cell) => E("td", { class: "td" }, cell)),
      ),
    );
}
function tabs(nodes) {
  const items = Array.from(nodes);
  const bar = E("div", { class: "demo-tabs" });
  items[0].before(bar);
  items.forEach((item, i) => {
    item.hidden = i !== 0;
    bar.append(
      action(item.dataset.tabTitle, () =>
        items.forEach((x) => (x.hidden = x !== item)),
      ),
    );
  });
}
export async function mount(module, output) {
  if (path.endsWith("/beam-store"))
    await new Promise((resolve, reject) => {
      const script = E("script", { src: "../packages.js" });
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  const notice = E("div", { role: "status" });
  output.addEventListener("click", (ev) => {
    const link = ev.target.closest("a[href]");
    if (!link) return;
    const route = new URL(link.href, document.baseURI).searchParams.get("page");
    if (route && !routes.has(route)) {
      ev.preventDefault();
      notice.textContent = t(
        "Этот раздел доступен только на роутере",
        "This page requires a router",
        "此页面仅在路由器上可用",
      );
      notice.scrollIntoView({ block: "nearest" });
    }
  });
  let modal;
  const hideModal = () => modal?.close();
  const ui = {
    tabs: { initTabGroup: tabs },
    createHandlerFn:
      (ctx, fn, ...args) =>
      (ev) =>
        (typeof fn === "function" ? fn : ctx[fn]).call(ctx, ...args, ev),
    addNotification: (_, child) => notice.replaceChildren(child),
    hideModal,
    awaitReconnect: () => persist(note),
    uploadFile: () => Promise.reject(Error(note)),
    showModal(title, children) {
      hideModal();
      modal = E("dialog", { class: "demo-dialog" }, [
        action("×", hideModal),
        E("h3", {}, title),
        children,
      ]);
      modal.onclose = (ev) => ev.target.remove();
      document.body.append(modal);
      modal.showModal();
      return modal;
    },
  };
  const rpc = {
    declare:
      ({ object, method }) =>
      async (...args) =>
        object === "beam-store"
          ? store(method, ...args)
          : respond(object, method, ...args),
  };
  const localStorage = new Map();
  const location = {
    assign: () => persist(note),
    reload: () => persist(note),
    replace: () => persist(note),
  };
  const page = module.create({
    baseclass: { extend: (v) => v },
    uci: { load: async () => {}, changes: async () => ({}), get: () => ({}) },
    cbi_update_table: updateTable,
    view: { extend: (v) => v },
    rpc,
    ui,
    E: el,
    L: {
      ...L,
      ui,
      isObject: (x) => x && typeof x === "object",
      resource: (file) => "../" + file,
      hasViewPermission: () => true,
      bind: (fn, obj, ...args) => fn.bind(obj, ...args),
      dom: { content: (node, child) => node.replaceChildren(child) },
    },
    _: (s) => (Object.hasOwn(module.strings, s) ? t(...module.strings[s]) : s),
    fs: {
      list: async () => [],
      read: async (file) => opts[file] || "",
      write: async (file, value) => {
        opts[file] = value;
        save();
      },
      exec: async (file, args) => {
        if (file === "/bin/kill") opts["kill" + args[1]] = true;
        save();
      },
      read_direct: async () => new Blob([note]),
    },
    window: { location, open: () => null, setTimeout },
    location,
    poll: { add() {}, remove() {} },
    form,
    request: {},
    localStorage: {
      getItem: (k) => localStorage.get(k),
      setItem: (k, v) => localStorage.set(k, v),
      removeItem: (k) => localStorage.delete(k),
    },
  });
  const content = await page.render(await page.load?.());
  output.replaceChildren(notice, content);
  if (path.endsWith("/crontab"))
    output.append(action(apply, () => page.handleSave()));
  output.dataset.ready = "true";
}
