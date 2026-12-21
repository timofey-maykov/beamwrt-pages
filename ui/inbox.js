import { browserTools } from "./inbox-browser.js";
import { received, prepareAudio, dismissNotice } from "./inbox-notice.js";
import { richComposer, decorate, watchSelection } from "./inbox-rich.js";
// Only invalidations travel over the held request. Every data fetch rechecks membership.
async function listen(signal, reload, active) {
  let cursor = "",
    delay = 900;
  const sleep = (ms) =>
    new Promise((done) => {
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        document.removeEventListener("visibilitychange", finish);
        done();
      }
      const timer = setTimeout(finish, ms);
      signal.addEventListener("abort", finish, { once: true });
      document.addEventListener("visibilitychange", finish, { once: true });
    });
  while (!signal.aborted) {
    if (document.hidden || !active()) {
      await sleep(1500);
      continue;
    }
    try {
      const r = await api("watch", { cursor }, signal);
      if (signal.aborted) return;
      if (!r.cursor) throw Error("unsupported");
      if (!document.hidden && active()) {
        await reload();
        cursor = r.cursor;
      }
      delay = 900;
    } catch (e) {
      if (signal.aborted) return;
      if (e.message === "401") {
        await reload().catch(() => {});
        return;
      }
      await sleep(delay);
      delay = Math.min(delay * 2, 15000);
      if (!signal.aborted && active() && !document.hidden)
        await reload().catch(() => {});
    }
  }
}
const api = async (action, fields = {}, signal) => {
  const res = await fetch("https://api.beamwrt.cc/site/inbox", {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fields, action }),
    signal: signal
      ? AbortSignal.any([
          signal,
          AbortSignal.timeout(
            action === "watch" ? 32000 : fields.files?.length ? 65000 : 14000,
          ),
        ])
      : AbortSignal.timeout(
          action === "watch" ? 32000 : fields.files?.length ? 65000 : 14000,
        ),
  });
  if (!res.ok) throw Error(String(res.status));
  return res.json();
};
function element(tag, cls, text) {
  const x = document.createElement(tag);
  x.className = cls;
  if (text != null) x.textContent = text;
  return x;
}
function badge(n) {
  const b = document.querySelector("#inbox-open output");
  if (b) {
    const link=b.parentElement;
    link.dataset.label ||= link.title;
    link.title=link.dataset.label+(n?" · "+n:"");
    link.setAttribute("aria-label",link.title);
    b.hidden = !n;
    b.textContent = n > 99 ? "99+" : String(n || "");
  }
}
export function trackInbox(signal, t) {
  const b = document.querySelector("#inbox-open");
  if (!b || b.dataset.ready) return;
  b.dataset.ready = "1";
  prepareAudio(signal);
  signal.addEventListener("abort", dismissNotice, { once: true });
  let checkId = 0;
  const check = async () => {
    if (document.hidden || document.querySelector("#beam-inbox")) return;
    try {
      const token = ++checkId;
      const data = await api("count", {}, signal);
      if (
        token !== checkId ||
        signal.aborted ||
        document.querySelector("#beam-inbox")
      )
        return;
      badge(data.unread);
      received(data, t, (id) => openInbox(t, "", id));
    } catch {}
  };
  listen(signal, check, () => !document.querySelector("#beam-inbox"));
  check();
  document.addEventListener("visibilitychange", check, { signal });
}
export const helpTickets=signal=>api("list",{ticketsOnly:true},signal);
export function openInbox(t, peer = "", initialThread = "", help=null) {
  dismissNotice();
  if (document.querySelector("#beam-inbox")) return;
  const dialog = element("dialog", ""),
    lifetime = new AbortController(),
    signal = lifetime.signal;
  dialog.id = "beam-inbox";
  dialog.setAttribute("aria-labelledby", "inbox-heading");
  const button = (text, fn, cls = "") => {
    const b = element("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    return b;
  };
  const heading = element("h2", "", t("Сообщения", "Messages", "私信"));
  heading.id = "inbox-heading";
  const head = element("div", "ib-head"),
    error = element("div", "ib-error"),
    main = element("div", "ib-main"),
    side = element("div", "ib-side"),
    pane = element("div", "ib-pane");
  error.role = "alert";
  const exit = button("×", () => dialog.close(), "ib-x");
  exit.setAttribute("aria-label", t("Закрыть", "Close", "关闭"));
  const settings = element("a", "ib-settings");
  settings.href = "#community/profile/alerts";
  settings.title = t(
    "Уведомления и подписки",
    "Notifications and subscriptions",
    "通知与关注",
  );
  settings.setAttribute("aria-label", settings.title);
  settings.innerHTML =
    '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 10a6 6 0 0 1 12 0q0 5 2 7H4q2-2 2-7M10 20q2 2 4 0"/></svg>';
  settings.hidden = true;
  settings.onclick = () => dialog.close();
  head.append(heading, settings, exit);
  main.append(side, pane);
  dialog.append(head, error, main);
  document.body.append(dialog);
  dialog.showModal();
  let selected = "",
    me = "",
    guest = false,
    admin = false,
    filter = "",
    category = "all",
    rows = [],
    more = false,
    mode = "",
    generation = 0,
    version = 0,
    queue = 0,
    busy = false;
  const drafts = new Map(),
    richDrafts = new Map();
  watchSelection(pane, signal);
  const support = t("Поддержка", "Support", "支持"),
    newTicket = t("Написать в поддержку", "Contact support", "联系支持"),
    direct = t("Написать", "New message", "写私信");
  const hint = t(
    "Не отправляйте пароли, ключи и коды входа.",
    "Never send passwords, keys or sign-in codes.",
    "请勿发送密码、密钥或登录验证码。",
  );
  function problem(e) {
    if (signal.aborted) return;
    error.textContent =
      {
        429: t(
          "Слишком часто, попробуйте позже",
          "Please try again later",
          "请稍后再试",
        ),
        403: t(
          "Действие недоступно. Проверьте код или права доступа.",
          "Action unavailable. Check the code or permissions.",
          "请检查验证码或权限。",
        ),
        404: t(
          "Диалог или пользователь не найден",
          "Conversation or user not found",
          "未找到对话或用户",
        ),
        413: t(
          "Общий размер файлов до 5 МБ",
          "Maximum 5 MB total",
          "文件总大小不能超过 5 MB",
        ),
        415: t(
          "Проверьте тип и содержимое файла",
          "Check file type and contents",
          "请检查文件格式和内容",
        ),
        401: t(
          "Сеанс истёк, войдите снова",
          "Session expired, sign in again",
          "请重新登录",
        ),
      }[e.message] ||
      t(
        "Не удалось выполнить запрос, повторите попытку",
        "Request failed, try again",
        "请求失败，请重试",
      );
    if (e.message === "401") {
      dialog.close();
    }
  }
  const request = (action, data) => api(action, data, signal);
  const input = (text, max) => {
    const x = element("input", "");
    x.placeholder = text;
    x.setAttribute("aria-label", text);
    x.maxLength = max;
    return x;
  };
  const date = (n) =>
    new Date(n * 1000).toLocaleString(document.documentElement.lang, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const clock = (n) =>
    new Date(n * 1000).toLocaleTimeString(document.documentElement.lang, {
      hour: "2-digit",
      minute: "2-digit",
    });
  function day(n) {
    const d = new Date(n * 1000),
      now = new Date();
    if (d.toDateString() === now.toDateString())
      return t("Сегодня", "Today", "今天");
    now.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString())
      return t("Вчера", "Yesterday", "昨天");
    return d.toLocaleDateString(document.documentElement.lang, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }
  const blacklist = button(
    t("Чёрный список", "Blocked users", "黑名单"),
    async () => {
      const modal = element("dialog", "ib-blocks"),
        title = element("h3", "", blacklist.textContent);
      const close = button("×", () => modal.close(), "ib-x");
      close.setAttribute("aria-label", exit.getAttribute("aria-label"));
      const bar = element("div", "ib-row"),
        items = element("div", "ib-block-items");
      bar.append(title, close);
      modal.setAttribute("aria-label", blacklist.textContent);
      modal.append(
        bar,
        element(
          "p",
          "",
          t(
            "Блокировка запрещает обмен личными сообщениями в обе стороны. История сохраняется.",
            "Blocking stops direct messages in both directions. Chat history is kept.",
            "屏蔽后双方无法互发私信，聊天记录会保留。",
          ),
        ),
        items,
      );
      dialog.append(modal);
      modal.onclose = () => modal.remove();
      modal.showModal();
      function empty() {
        if (!items.children.length)
          items.textContent = t(
            "Список пуст",
            "No blocked users",
            "暂无已屏蔽用户",
          );
      }
      async function page(after, more) {
        if (more) more.disabled = true;
        try {
          const data = await request("blocked", { after });
          if (!modal.open) return;
          more?.remove();
          for (const row of data.rows) {
            const line = element("div", "ib-row");
            const unblock = button(
              t("Разблокировать", "Unblock", "取消屏蔽"),
              async () => {
                unblock.disabled = true;
                try {
                  await request("block", { id: row.id, value: false });
                  line.remove();
                  empty();
                  if (selected === row.id) await read(row.id);
                  await refresh();
                } catch (e) {
                  modal.close();
                  problem(e);
                }
              },
            );
            line.append(
              portrait(row.peer),
              element("strong", "", row.peer),
              unblock,
            );
            items.append(line);
          }
          if (data.more) {
            const next = button(
              t("Показать ещё", "Show more", "查看更多"),
              () => page(data.rows.at(-1).peer, next),
            );
            items.append(next);
          }
          empty();
        } catch (e) {
          modal.close();
          problem(e);
        }
      }
      await page();
    },
    "ib-blacklist",
  );
  blacklist.hidden = true;
  settings.before(blacklist);
  const portraits = new Map();
  function portrait(peer) {
    const img = element("span", "ib-avatar");
    img.setAttribute("aria-hidden", "true");
    const letter = peer === "guest" ? "?" : peer[0].toUpperCase();
    img.textContent = letter;
    if (portraits.has(peer)) {
      const photo = new Image(40, 40);
      photo.alt = "";
      photo.onerror = () => (img.textContent = letter);
      photo.src = "data:image/jpeg;base64," + portraits.get(peer);
      img.replaceChildren(photo);
    }
    return img;
  }
  const title = (r) => (r.kind === "dm" ? r.peer : r.subject);
  const label = (r) =>
    r.kind === "ticket"
      ? (admin
          ? r.peer === "guest"
            ? t("Гость", "Guest", "访客")
            : r.peer
          : support) +
        " · #" +
        r.id.slice(0, 6) +
        (r.closed ? " · " + t("Закрыто", "Closed", "已关闭") : "")
      : "";
  function auth() {
    mode = "auth";
    main.className = "ib-auth";
    const form = element("form", ""),
      email = input("Email", 254),
      otp = input(t("Код из письма", "Email code", "邮件验证码"), 8),
      submit = element(
        "button",
        "ib-primary",
        t("Получить код", "Get code", "获取验证码"),
      );
    email.type = "email";
    email.required = true;
    email.autocomplete = "email";
    otp.inputMode = "numeric";
    otp.autocomplete = "one-time-code";
    otp.hidden = true;
    const change = button(t("Другой адрес", "Change email", "更换邮箱"), () => {
      error.textContent = "";
      auth();
    });
    change.hidden = true;
    form.append(
      element("h3", "", newTicket),
      element(
        "p",
        "",
        t(
          "Нет доступа к профилю? Подтвердите доступ к любой своей почте. По ней можно вернуться к обращениям. Это не вход в профиль.",
          "Locked out? Verify an email you can access. Use it to revisit your tickets. This does not sign you in.",
          "无法登录？请验证可用邮箱，之后可通过此邮箱查看工单。这不会登录账户。",
        ),
      ),
      email,
      otp,
      submit,
      change,
    );
    main.replaceChildren(form);
    email.focus();
    let nonce;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      error.textContent = "";
      try {
        if (!nonce) {
          const r = await request("email", {
            email: email.value,
            lang: document.documentElement.lang,
          });
          nonce = r.nonce;
          email.readOnly = true;
          change.hidden = otp.hidden = false;
          otp.required = true;
          otp.focus();
          submit.textContent = t(
            "Открыть обращения",
            "View tickets",
            "打开工单",
          );
        } else {
          await request("verify", { nonce, code: otp.value });
          await start();
        }
      } catch (e) {
        problem(e);
      } finally {
        submit.disabled = false;
      }
    };
  }
  function back() {
    generation++;
    mode = "list";
    selected = "";
    main.classList.remove("ib-open");
    pane.replaceChildren(
      element(
        "p",
        "ib-empty",
        t(
          "Выберите диалог или начните новый",
          "Select a conversation or start one",
          "请选择或新建对话",
        ),
      ),
    );
    renderList();
  }
  const goBack = () =>
    button("‹ " + t("Назад", "Back", "返回"), back, "ib-back");
  function renderList() {
    const list = side.querySelector(".ib-list");
    if (!list) return;
    const pos = list.scrollTop;
    list.replaceChildren();
    for (const row of rows) {
      if (
        (category === "unread" && !row.unread) ||
        (category === "ticket" && row.kind !== "ticket") ||
        (category === "open" && (row.kind !== "ticket" || row.closed)) ||
        (category === "dm" && row.kind !== "dm")
      )
        continue;
      if (
        filter &&
        ![title(row), label(row), row.preview]
          .join(" ")
          .toLowerCase()
          .includes(filter)
      )
        continue;
      const b = button(
        "",
        () => read(row.id),
        row.id === selected ? "ib-selected" : "",
      );
      b.classList.add("ib-person");
      b.append(
        portrait(row.peer),
        element("strong", "", title(row)),
        element(
          "time",
          "",
          day(row.created) === day(Date.now() / 1000)
            ? clock(row.created)
            : day(row.created),
        ),
        element(
          "span",
          "ib-snippet",
          drafts.get(row.id)
            ? t("Черновик · ", "Draft · ", "草稿 · ") + drafts.get(row.id)
            : row.preview,
        ),
      );
      if (label(row)) b.append(element("small", "", label(row)));
      if (row.unread) {
        const total = element("b", "", row.unread > 99 ? "99+" : row.unread);
        total.title=String(row.unread);
        b.append(total);
      }
      list.append(b);
    }
    if (!list.children.length)
      list.append(
        element(
          "p",
          "",
          filter
            ? t("Ничего не найдено", "No matches", "无结果")
            : t(
                "Здесь появятся ваши диалоги",
                "Your conversations will appear here",
                "暂无对话",
              ),
        ),
      );
    if (more)
      list.append(
        button(t("Показать ещё", "Show more", "查看更多"), () =>
          refresh(true).catch(problem),
        ),
      );
    list.scrollTop = pos;
  }
  async function refresh(older = false) {
    const tick = ++queue;
    const r = await request("list", {
      known: [...portraits.keys()].slice(0, 50),
      ...(older ? { before: rows.at(-1).latest } : {}),
    });
    if (tick !== queue || signal.aborted) return;
    if (me && me !== r.me) {
      dialog.close();
      return;
    }
    for (const { handle, avatar } of r.avatars || [])
      portraits.set(handle, avatar);
    me = r.me;
    guest = r.guest;
    settings.hidden = guest;
    blacklist.hidden = guest;
    admin = r.admin;
    badge(r.unread);
    if (!older) received(r, t, (id) => read(id), selected);
    const merged = new Map(
      (older || rows.length > 50 ? rows : []).map((x) => [x.id, x]),
    );
    for (const x of r.rows) merged.set(x.id, x);
    rows = [...merged.values()].sort((a, b) => b.latest - a.latest);
    if (older || rows.length <= 50 || !r.more) more = r.more;
    renderList();
  }
  function composer(target, key, fields, done) {
    const form = element("form", "ib-compose"),
      box = element("textarea", ""),
      send = element("button", "ib-primary", t("Отправить", "Send", "发送"));
    box.maxLength = 4000;
    box.rows = key === selected ? 1 : 3;
    box.placeholder = t("Ваше сообщение", "Your message", "输入消息");
    box.setAttribute("aria-label", box.placeholder);
    box.required = true;
    box.value = drafts.get(key) || "";
    box.oninput = () => drafts.set(key, box.value);
    box.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    };
    const bottom = element("div", "ib-row");
    bottom.append(element("small", "", hint), send);
    form.append(box, bottom);
    target.append(form);
    const state = richDrafts.get(key) || { files: [], ref: null };
    richDrafts.set(key, state);
    const rich = richComposer({ form, box, state, t, error });
    let last = "",
      nonce;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (busy || (!box.value.trim() && !state.files.length)) return;
      busy = true;
      send.disabled = true;
      box.readOnly = true;
      error.textContent = "";
      if (
        /\b[0-9a-f]{32}\b/i.test(box.value + " " + (fields().subject || ""))
      ) {
        error.textContent = t(
          "Не вставляйте код роутера в сообщение. Используйте отдельное поле в обращении.",
          "Use the separate router verification field, not the message.",
          "请在专用字段输入路由器验证码。",
        );
        busy = false;
        send.disabled = false;
        box.readOnly = false;
        return;
      }
      const label = send.textContent;
      send.textContent = t("Отправляем…", "Sending…", "发送中…");
      try {
        const data = {
          ...fields(),
          body: box.value,
          ...(await rich.payload()),
        };
        if (last !== JSON.stringify(data)) {
          nonce = crypto.randomUUID();
          last = JSON.stringify(data);
        }
        const result = await request(data.id ? "send" : "create", {
          ...data,
          nonce,
        });
        drafts.delete(key);
        rich.reset();
        box.value = "";
        last = "";
        if (form.isConnected) {
          await done(result.id);
          await refresh();
          window.dispatchEvent(new Event("beam-ticket-change"));
        }
      } catch (e) {
        problem(e);
      } finally {
        send.textContent = label;
        busy = false;
        send.disabled = false;
        box.readOnly = false;
      }
    };
    return form;
  }
  function compose(kind, who = "") {
    generation++;
    mode = "compose";
    selected = "";
    main.classList.add("ib-open");
    error.textContent = "";
    renderList();
    const ticket = kind === "ticket",
      field = input(
        ticket
          ? t("Тема обращения", "Subject", "工单主题")
          : t("Пользователь", "Username", "用户"),
        ticket ? 100 : 25,
      );
    field.value = who;
    field.required = true;
    pane.replaceChildren(
      goBack(),
      element("h3", "", ticket ? newTicket : direct),
    );
    if (ticket)
      pane.append(
        element(
          "p",
          "",
          t(
            "Переписку видит владелец проекта. Для восстановления опишите, какой способ входа перестал работать.",
            "The project owner reads tickets. For sign-in issues, tell us which method failed.",
            "项目负责人可查看工单。请描述无法使用的登录方式。",
          ),
        ),
      );
    const context=ticket&&help?.newTicket?help:null;
    const share=document.createElement("input");
    share.type="checkbox";
    if(context?.router&&!guest){
      const label=element("label","ib-row");
      label.append(share,document.createTextNode(t("Связать с роутером","Link router","关联路由器")+" · "+context.name));
      pane.append(label);
    }
    if(context?.body)drafts.set(kind+who,context.body);
    const form = composer(
      pane,
      kind + who,
      () =>
        ticket ? { kind, subject: field.value, ...(share.checked?{router:context.router}:{}) } : { kind, peer: field.value },
      (id) => read(id),
    );
    form.prepend(field);
    (who ? form.querySelector("textarea") : field).focus();
  }
  async function jump(mid, active = () => true) {
    const log = pane.querySelector(".ib-log");
    if (!log) return;
    const find = () => log.querySelector('[data-mid="' + mid + '"]');
    while (!find() && log.isConnected && active()) {
      const first = Number(log.querySelector("[data-mid]")?.dataset.mid);
      if (!first || first <= mid) break;
      await read(selected, false, first);
      if (first === Number(log.querySelector("[data-mid]")?.dataset.mid)) break;
    }
    const target = find();
    if (!target || !active() || !log.isConnected) return;
    target.scrollIntoView({ block: "center" });
    target.classList.add("ib-focus");
    setTimeout(() => target.classList.remove("ib-focus"), 1600);
  }
  async function read(id, update = false, before = 0) {
    if (!update && !before) {
      generation++;
      dismissNotice();
      selected = id;
      mode = "thread";
      error.textContent = "";
      main.classList.add("ib-open");
      pane.replaceChildren(goBack());
      renderList();
    }
    const turn = generation,
      seq = ++version;
    try {
      const r = await request("read", {
        id,
        before,
        needAvatar: !update && !before && !rows.some((x) => x.id === id),
      });
      if (turn !== generation || version !== seq || signal.aborted) return;
      let log = pane.querySelector(".ib-log");
      const lock = String(!!r.closed || r.blocked) + "/" + r.checked+JSON.stringify([r.target,r.router]);
      let redraw = !log || log.dataset.lock !== lock;
      if (redraw) {
        const top = element("div", "ib-row");
        if (r.avatar) portraits.set(r.peer, r.avatar);
        const identity = element("strong", "ib-identity");
        identity.append(portrait(r.peer), document.createTextNode(title(r)));
        top.append(goBack(), identity);
        const ticket = r.kind === "ticket",
          locked = ticket ? !!r.closed : r.blocked;
        const action = button(
          ticket
            ? locked
              ? t("Открыть снова", "Reopen", "重新开启")
              : t("Закрыть обращение", "Resolve", "关闭工单")
            : locked
              ? t("Разблокировать", "Unblock", "取消屏蔽")
              : t("Блокировать", "Block", "屏蔽"),
          async () => {
            try {
              await request(ticket ? "close" : "block", { id, value: !locked });
              if (turn === generation) {
                await read(id);
                await refresh();
              }
            } catch (e) {
              problem(e);
            }
          },
        );
        top.classList.add("ib-chat-head");
        const options = element("details", "ib-options"),
          summary = element("summary", "", "•••");
        summary.setAttribute("aria-label", t("Действия", "Actions", "操作"));
        options.append(summary, action);
        if(ticket&&r.router)identity.append(element("small","",r.router.model+" · "+r.router.version));
        if(ticket&&admin)options.append(button(t("Исправление и GitHub","Fix & GitHub","修复和 GitHub"),async()=>{
          options.open=false;
          const {manageTicket}=await import("./help-owner.js");
          manageTicket({t,r,request,update:()=>read(id)});
        }));
        options.addEventListener("focusout", (e) => {
          if (!options.contains(e.relatedTarget)) options.open = false;
        });
        if (!ticket && !locked) {
          const block = action.onclick;
          action.onclick = () => {
            if (
              confirm(
                t(
                  "Заблокировать " +
                    r.peer +
                    "? Вы не сможете писать друг другу. История останется.",
                  "Block " +
                    r.peer +
                    "? Neither of you will be able to send messages. History will be kept.",
                  "屏蔽 " + r.peer + "？双方将无法互发私信，聊天记录会保留。",
                ),
              )
            )
              block();
          };
        }
        log = element("div", "ib-log");
        log.role = "log";
        let paging = false;
        log.addEventListener("scroll", async () => {
          if (paging || busy || selected !== id || !log.isConnected) return;
          if (
            log.scrollHeight - log.scrollTop - log.clientHeight < 48 &&
            pane.querySelector(".ib-new")
          ) {
            pane.querySelector(".ib-new").remove();
            await read(id, true);
          } else if (
            log.scrollTop < 32 &&
            log.querySelector(":scope > button")
          ) {
            const first = Number(log.querySelector("[data-mid]")?.dataset.mid);
            if (!first) return;
            paging = true;
            try {
              await read(id, false, first);
            } finally {
              paging = false;
            }
          }
        });
        log.tabIndex = 0;
        log.dataset.lock = lock;
        pane.replaceChildren(top, element("small", "", label(r)), log);
        browserTools({
          top,
          log,
          button,
          element,
          input,
          t,
          id,
          jump,
          request,
          problem,
          signal,
          date,
        });
        top.append(options);
        if (!ticket && locked) {
          const notice = element("div", "ib-row ib-lock");
          notice.append(
            element(
              "small",
              "",
              t("Пользователь заблокирован", "User blocked", "用户已屏蔽"),
            ),
            action,
          );
          options.remove();
          log.after(notice);
        }
        if (ticket && r.checked) {
          const proof = element(
            "small",
            "ib-confirmed",
            t(
              "Доступ к роутеру подтверждён, владение профилем не проверено",
              "Router access verified, account ownership not verified",
              "已验证路由器访问权限，未验证账户归属",
            ) +
              " · " +
              date(r.checked),
          );
          log.before(proof);
        } else if (ticket && !admin && !locked) {
          const proof = element("details", "ib-proof"),
            code = input(t("Код из LuCI", "LuCI code", "LuCI 验证码"), 32);
          code.autocomplete = "off";
          code.type = "password";
          const verify = button(
            t("Подтвердить", "Verify", "验证"),
            async () => {
              verify.disabled = true;
              error.textContent = "";
              try {
                await request("prove", {
                  id,
                  code: code.value.trim().toLowerCase(),
                });
                code.value = "";
                if (turn === generation) await read(id, true);
              } catch (e) {
                problem(e);
              } finally {
                verify.disabled = false;
              }
            },
          );
          const controls = element("div", "ib-row");
          controls.append(code, verify);
          proof.append(
            element(
              "summary",
              "",
              t(
                "Подтвердить доступ к роутеру",
                "Verify router access",
                "验证路由器访问权限",
              ),
            ),
            element(
              "small",
              "",
              t(
                "LuCI → Система → Beam WRT. Введите код здесь в течение трёх минут. Он не попадёт в переписку и не даст вход в профиль.",
                "LuCI → System → Beam WRT. Enter the code here within three minutes. It is never posted or used to sign in.",
                "LuCI → 系统 → Beam WRT。请在三分钟内输入验证码。此码不会发到对话中，也无法用于登录。",
              ),
            ),
            controls,
          );
          log.before(proof);
        }
        if (!locked)
          composer(
            pane,
            id,
            () => ({ id }),
            () => read(id, true),
          );
      }
      // A long disconnect can leave an entire page missing. Keep the composer intact.
      if (
        update &&
        r.more &&
        r.rows.length &&
        Number(log.lastElementChild?.dataset.mid) < r.rows[0].id
      ) {
        log.replaceChildren();
        redraw = true;
      }
      // Resync already loaded history only when another edit was committed.
      const history = [];
      if (
        update &&
        !redraw &&
        log.dataset.editVersion !== String(r.editVersion)
      ) {
        const first = Number(log.querySelector("[data-mid]")?.dataset.mid);
        let page = r;
        while (page.more && page.rows[0]?.id > first) {
          page = await request("read", { id, before: page.rows[0].id });
          if (turn !== generation || version !== seq || signal.aborted) return;
          history.push(...page.rows.filter((m) => m.id >= first));
        }
      }
      if (!before) log.dataset.editVersion = String(r.editVersion);
      const end =
          redraw || log.scrollHeight - log.scrollTop - log.clientHeight < 48,
        prev = log.scrollHeight;
      if (before) log.querySelector(":scope > button")?.remove();
      const group = document.createDocumentFragment();
      if ((!update || redraw) && r.more && r.rows.length)
        group.append(
          button(t("Ранее", "Older", "更早"), () =>
            read(id, false, r.rows[0].id),
          ),
        );
      for (const m of [...history, ...r.rows]) {
        const stamp =
          clock(m.created) +
          (m.edited ? t(" · изменено", " · edited", " · 已编辑") : "") +
          (m.mine ? (m.seen ? " ✓✓" : " ✓") : "");
        const existing = log.querySelector('[data-mid="' + m.id + '"]');
        const signature = JSON.stringify([m.revision, m.reply?.excerpt]);
        const status =
          date(m.created) +
          (m.mine
            ? " · " +
              (m.seen
                ? t("Прочитано", "Read", "已读")
                : t("Отправлено", "Sent", "已发送"))
            : "");
        if (m.mine && !before && !existing && update) delete log.dataset.unread;
        if (!m.mine && !m.seen && !log.dataset.unread)
          log.dataset.unread = m.id;
        if (existing && existing.dataset.signature === signature) {
          const time = existing.querySelector(":scope > small");
          if (time.textContent !== stamp) time.textContent = stamp;
          time.title = status;
          time.setAttribute("aria-label", status);
          continue;
        }
        const line = element("div", m.mine ? "ib-mine" : "ib-theirs");
        decorate(line, m, {
          t,
          pane,
          jump,
          error,
          request,
          problem,
          signal,
          thread: id,
          updated: async () => {
            if (selected === id) await read(id, true);
            await refresh();
          },
        });
        line.dataset.signature = signature;
        line.dataset.mid = m.id;
        line.dataset.created = m.created;
        const time = element("small", "", stamp);
        time.title = status;
        time.setAttribute("aria-label", status);
        line.append(time);
        if (existing) existing.replaceWith(line);
        else group.append(line);
      }
      const changed = !!group.childElementCount;
      if (before) log.prepend(group);
      else log.append(group);
      if (changed) {
        log.querySelectorAll(".ib-date").forEach((x) => x.remove());
        let previous = "";
        for (const item of log.querySelectorAll(":scope > [data-mid]")) {
          const label = day(Number(item.dataset.created));
          if (label !== previous) item.before(element("div", "ib-date", label));
          previous = label;
          if (item.dataset.mid === log.dataset.unread)
            item.before(
              element(
                "div",
                "ib-date ib-unread",
                t("Новые сообщения", "New messages", "新消息"),
              ),
            );
        }
      }
      if (before) {
        log.scrollTop += log.scrollHeight - prev;
      } else {
        if (end || !update || busy) log.scrollTop = log.scrollHeight;
        else if (
          r.rows.some((m) => !m.mine && !m.seen) &&
          !pane.querySelector(".ib-new")
        ) {
          const next = button(
            t("↓ Новые сообщения", "↓ New messages", "↓ 新消息"),
            () => {
              log.scrollTop = log.scrollHeight;
              next.remove();
              read(id, true);
            },
            "ib-new",
          );
          log.after(next);
        }
        if (log.scrollHeight - log.scrollTop - log.clientHeight < 48)
          pane.querySelector(".ib-new")?.remove();
      }
      if (
        !before &&
        !document.hidden &&
        log.scrollHeight - log.scrollTop - log.clientHeight < 60 &&
        r.rows.some((m) => !m.mine && !m.seen)
      ) {
        await request("seen", { id, through: r.rows.at(-1).id });
        await refresh();
      }
    } catch (e) {
      problem(e);
    }
  }
  async function start() {
    try {
      await refresh();
      main.className = "ib-main";
      main.replaceChildren(side, pane);
      side.replaceChildren();
      const actions = element("div", "ib-row");
      if (!guest)
        actions.append(button(direct, () => compose("dm"), "ib-primary"));
      if (!admin) actions.append(button(newTicket, () => compose("ticket")));
      if (guest)
        actions.append(
          button(t("Выйти", "Sign out", "退出"), async () => {
            try {
              await request("leave");
              dialog.close();
            } catch (e) {
              problem(e);
            }
          }),
        );
      const search = input(
        t("Поиск по диалогам", "Search conversations", "搜索对话"),
        100,
      );
      search.type = "search";
      search.oninput = () => {
        filter = search.value.toLowerCase();
        renderList();
      };
      const selector = element("select", "");
      selector.setAttribute(
        "aria-label",
        t("Фильтр сообщений", "Message filter", "消息筛选"),
      );
      for (const [value, name] of [
        ["all", t("Все диалоги", "All conversations", "全部对话")],
        ["unread", t("Непрочитанные", "Unread", "未读")],
        ["open", t("Открытые обращения", "Open tickets", "待处理工单")],
        ["ticket", t("Все обращения", "All tickets", "全部工单")],
        ["dm", t("Личные сообщения", "Direct messages", "私信")],
      ]) {
        if (guest && value === "dm") continue;
        selector.add(new Option(name, value));
      }
      selector.onchange = () => {
        category = selector.value;
        renderList();
      };
      const filters = element("div", "ib-filters");
      for (const [value, name] of [
        ["all", t("Все", "All", "全部")],
        ["unread", t("Непрочитанные", "Unread", "未读")],
        ["ticket", support],
      ]) {
        const b = button(name, () => {
          selector.value = value;
          if(help)selector.value="ticket";
      selector.onchange();
        });
        b.value = value;
        filters.append(b);
      }
      const sync = selector.onchange;
      selector.onchange = () => {
        for (const b of filters.children)
          b.setAttribute("aria-pressed", String(b.value === selector.value));
        selector.title = selector.selectedOptions[0].textContent;
        sync();
      };
      if(help)selector.value="ticket";
      selector.onchange();
      const tools = element("div", "ib-row ib-filter-row");
      tools.append(search, selector);
      side.append(actions, tools, filters, element("div", "ib-list"));
      back();
      if (help?.newTicket && !admin) {compose("ticket",help.title);help=null}
      else if (initialThread) await read(initialThread);
      else if (peer && !guest && peer !== me) {
        const conversation = rows.find(
          (r) => r.kind === "dm" && r.peer === peer,
        );
        if (conversation) await read(conversation.id);
        else compose("dm", peer);
      } else if (!rows.length && guest) compose("ticket");
    } catch (e) {
      if (e.message === "401") auth();
      else problem(e);
    }
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden && selected && !busy) read(selected, true);
    },
    { signal },
  );
  listen(
    signal,
    async () => {
      if (document.hidden || busy || mode === "auth" || !me) return;
      try {
        await refresh();
        if (selected) await read(selected, true);
      } catch (e) {
        problem(e);
      }
    },
    () => !!me && !busy && mode !== "auth",
  );
  dialog.onclose = () => {
    dismissNotice();
    lifetime.abort();
    dialog.remove();
  };
  window.addEventListener(
    "hashchange",
    () => {
      if (location.hash !== "#inbox") dialog.close();
    },
    { signal },
  );
  start();
}
