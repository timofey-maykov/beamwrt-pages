import { compareVersions } from "./profiles.js";
export const libraryKey = "beam-local-routers-v1";
const firmware = ["stock", "beam", "openwrt", "other"];
const text = (s, max) =>
  typeof s === "string" && s.length <= max && !/[\x00-\x1f\x7f]/.test(s);
export function sanitizeRouter(item) {
  if (!item || typeof item !== "object") return null;
  const { id, label, model, board, os, version, revision="" } = item;
  if (
    !text(id, 36) ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !text(label, 48) ||
    !label.trim() ||
    !text(model, 96) ||
    !model.trim() ||
    !text(board, 48) ||
    !firmware.includes(os) ||
    !text(version, 48) || !text(revision,24)
  )
    return null;
  return {
    id,
    label: label.trim(),
    model: model.trim(),
    board,
    os,
    version: version.trim(),
    ...(revision.trim()?{revision:revision.trim()}:{}),
  };
}
export function library(storage) {
  try {
    const data = JSON.parse((storage || localStorage).getItem(libraryKey));
    const rows = data.rows.slice(0, 30).map(sanitizeRouter).filter(Boolean);
    return { rows, current: rows.find((r) => r.id === data.selected) };
  } catch {
    return { rows: [] };
  }
}
export function matchModel(profile, models) {
  return models.find(
    (d) =>
      d.id === profile?.board && d.name + " · " + d.model === profile.model,
  );
}
export function restricted(route, p, model) {
  if (!p) return false;
  if (!model)
    return [
      "build",
      "store",
      "docs",
      "install",
      "update",
      "sos",
      "help",
      "learn",
      "devices",
      "releases",
    ].includes(route);
  if (route === "install") return p.os !== "stock";
  if (route === "update" || route === "build")
    return (
      p.os !== "beam" ||
      ["unknown", "newer"].includes(compareVersions(p.version, model.version))
    );
  if (route === "store")
    return (
      p.os !== "beam" || compareVersions(p.version, model.version) !== "same"
    );
  return false;
}
const el = (tag, parent, txt, cls) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.textContent = txt ?? "";
  parent.append(e);
  return e;
};
const btn = (parent, label, fn) => {
  const b = el("button", parent, label, "btn");
  b.type = "button";
  b.onclick = fn;
  return b;
};
function status(p, d, t) {
  if (!d)
    return t(
      "Этой модели нет в каталоге Beam WRT, совместимость не проверена. Не устанавливайте образ другой модели",
      "This model is not in the Beam WRT catalog. Do not install firmware for a different router.",
      "此设备尚未收录，请勿安装其他型号的固件",
    );
  if (p.os === "stock")
    return t(
      "Перед установкой проверьте ревизию и разметку",
      "Check revision and layout before installation",
      "安装前请检查硬件版本和分区",
    );
  if (p.os !== "beam")
    return t(
      "Прямое обновление на Beam WRT не подтверждено",
      "Direct upgrade to Beam WRT is unverified",
      "暂未确认能否直接升级到 Beam WRT",
    );
  const v = compareVersions(p.version, d.version);
  if (v === "older")
    return (
      t("Доступна новая версия", "New release available", "发现新版本") +
      " · " +
      d.version
    );
  if (v === "same")
    return t(
      "Версия актуальна, для модулей проверьте ABI по снимку",
      "Up to date. Check the module ABI using a snapshot.",
      "已是最新版本，使用快照检查模块 ABI",
    );
  return (
    t(
      "Сверьте версию, стабильная сборка",
      "Check your version. Stable release",
      "请核对版本，稳定版",
    ) +
    " · " +
    d.version
  );
}
export function localPanel(
  root,
  { models, t, route, names, redraw, icon },
  lib,
  blocked,
) {
  const { rows, current } = lib,
    selected = matchModel(current, models);
  const box = document.createElement("section");
  box.className = "profiles local-library";
  const view = route === "routers";
  if (view || blocked) root.prepend(box);
  else root.before(box);
  if (!view) {
    const bar = el("div", box, null, "local-current");
    const a = el("a", bar, current.label + " · " + current.model + " ↗");
    a.href = "#routers";
    if (
      blocked ||
      route === "home" ||
      ["store", "docs", "build", "install", "update"].includes(route)
    )
      el("span", bar, status(current, selected, t));
    if (blocked) {
      el(
        "p",
        box,
        t(
          "Для этого профиля раздел недоступен, выберите другой роутер или откройте сайт без профиля",
          "Unavailable for this profile. Change routers or browse without a profile.",
          "此配置不适用，请更换设备或取消选择",
        ),
      );
      el("a", box, names.routers, "btn primary").href = "#routers";
    }
    return;
  }
  el("h2",box,t("На этом устройстве","In this browser","此浏览器中"));
  el(
    "p",
    box,
    t(
      "Добавьте любую модель вручную, название и версия прошивки сохранятся только в этом браузере",
      "Add any model. Names and firmware versions stay in this browser. No connection to the router is made.",
      "可添加任意型号，名称及固件版本仅保存在此浏览器，网站不会连接路由器",
    ),
  );
  const note = el("p", box);
  note.role = "status";
  const save = (next, id) => {
    try {
      localStorage.setItem(
        libraryKey,
        JSON.stringify({ rows: next, selected: id }),
      );
    } catch {
      note.textContent = t(
        "Сохранить не удалось, проверьте доступ к хранилищу",
        "Cannot save, check browser storage",
        "无法保存，请检查浏览器存储",
      );
      return;
    }
    redraw();
  };
  const options = {
    stock: t("Заводская", "Stock", "原厂"),
    beam: "Beam WRT",
    openwrt: "OpenWrt",
    other: t("Другая", "Other", "其他"),
  };
  const grid = el("div", box, null, "local-grid");
  for (const r of rows) {
    const active = r === current;
    const card = el("article", grid, null, "panel");
    card.dataset.active = String(active);
    const title = el("h3", card, r.label);
    title.insertAdjacentHTML("afterbegin", icon("router"));
    if (active) el("small", card, t("Выбран", "Selected", "已选择"));
    el("strong", card, [r.model,r.revision].filter(Boolean).join(" · "));
    el("div", card, [options[r.os], r.version].join(" "));
    const d = matchModel(r, models);
    el("p", card, status(r, d, t));
    const actions = el("div", card, null, "local-actions");
    if (active && d)
      for (const k of ["releases", "install", "update", "stability", "store", "build", "docs"]) {
        if (!restricted(k, r, d))
          el("a", actions, names[k] + " ↗").href = "#" + k;
      }
    if (!d) {
      const request=el("a", actions, t("Найти заявку и подписаться", "Find and follow a request", "查找并关注申请"));
      request.href="#devices/request/"+new URLSearchParams({model:r.model});
    }
    if (!active)
      btn(actions, t("Выбрать", "Select", "选择"), () => save(rows, r.id));
    btn(actions, t("Изменить", "Edit", "编辑"), () => edit(r));
    btn(actions, t("Удалить", "Delete", "删除"), () => {
      if (
        confirm(
          t(
            "Удалить карточку из браузера?",
            "Delete this local card?",
            "删除本地卡片？",
          ),
        )
      )
        save(
          rows.filter((x) => x !== r),
          active ? null : current?.id,
        );
    });
  }
  const toolbar = el("div", box, null, "local-actions");
  if (rows.length < 30)
    btn(toolbar, t("Добавить роутер", "Add router", "添加路由器"), () =>
      edit(),
    ).classList.add("primary");
  if (current)
    btn(
      toolbar,
      t("Смотреть без профиля", "Browse without profile", "取消选择"),
      () => save(rows, null),
    );
  const slot = el("div", box);
  function edit(r) {
    slot.replaceChildren();
    const form = el("form", slot, null, "panel");
    form.autocomplete = "off";
    const fields = el("div", form, null, "local-grid");
    function field(name, caption, max, values) {
      const label = el("label", fields, caption);
      const input = el(values ? "select" : "input", label);
      input.name = name;
      if (values)
        for (const [id, display] of Object.entries(values))
          el("option", input, display).value = id;
      else {
        input.maxLength = max;
        input.required = !["version","revision"].includes(name);
      }
      if (r && Object.hasOwn(r, name)) input.value = r[name];
      return input;
    }
    const label = field("label", t("Название", "Name", "名称"), 48);
    label.placeholder = t("Например, дача", "Summer house", "例如家里");
    const boards = {
      "": t("Другая модель", "Other model", "其他型号"),
      ...Object.fromEntries(
        models.map((d) => [d.id, d.name + " · " + d.model]),
      ),
    };
    const board = field(
      "board",
      t("Модель из каталога", "Catalog model", "目录型号"),
      0,
      boards,
    );
    const manual = field(
      "model",
      t("Производитель и модель", "Brand and model", "品牌和型号"),
      96,
    );
    board.onchange = () => {
      manual.disabled = !!board.value;
      manual.parentElement.hidden = manual.disabled;
    };
    board.onchange();
    const revision=field("revision",t("Ревизия, если известна","Hardware revision, if known","硬件版本（可选）"),24);
    const os = field("os", t("Прошивка", "Firmware", "固件"), 0, options);
    const version = field(
      "version",
      t("Версия, если известна", "Version if known", "版本（可选）"),
      48,
    );
    const buttons = el("div", form, null, "local-actions");
    el(
      "button",
      buttons,
      t("Сохранить и выбрать", "Save and select", "保存并选择"),
      "btn primary",
    ).type = "submit";
    btn(buttons, t("Отмена", "Cancel", "取消"), () => slot.replaceChildren());
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = sanitizeRouter({
        id: r?.id || crypto.randomUUID(),
        label: label.value,
        board: board.value,
        model: board.value ? boards[board.value] : manual.value,
        os: os.value,
        version: version.value,
        revision: revision.value,
      });
      if (!data) {
        note.textContent = t(
          "Проверьте название и модель",
          "Check the name and model",
          "检查名称和型号",
        );
        return;
      }
      save(
        r ? rows.map((x) => (x === r ? data : x)) : [data, ...rows],
        data.id,
      );
    };
    label.focus();
  }
}
