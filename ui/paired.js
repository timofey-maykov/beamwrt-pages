import {applicable} from "./fixes.js";
const slot = "beam-pending-link";
export function capturePair() {
  if (location.hostname !== "beamwrt.cc") return;
  const m = location.hash.match(/^#routers\/link\/([a-f0-9]{64})$/);
  if (!m) {
    try {
      if (
        location.hash === "#community/profile" &&
        !new URL(location.href).searchParams.has("identity") &&
        JSON.parse(sessionStorage.getItem(slot))?.end > Date.now()
      )
        history.replaceState(
          null,
          "",
          location.pathname + location.search + "#routers",
        );
    } catch {}
    return;
  }
  history.replaceState(
    null,
    "",
    location.pathname + location.search + "#routers",
  );
  try {
    sessionStorage.setItem(
      slot,
      JSON.stringify({ claim: m[1], end: Date.now() + 600000 }),
    );
  } catch {}
}
let working;
export function devicePanel(root, t, route) {
  if (location.hostname !== "beamwrt.cc") return;
  let pending;
  try {
    pending = JSON.parse(sessionStorage.getItem(slot));
    if (pending && pending.end <= Date.now()) {
      sessionStorage.removeItem(slot);
      pending = null;
    }
  } catch {}
  const box = document.createElement("section");
  box.className = "profiles paired";
  root.prepend(box);
  const title = document.createElement("h2");
  title.textContent = t("В профиле Beam WRT", "Linked routers", "已关联路由器");
  box.append(title);
  const note = document.createElement("p");
  note.role = "status";
  box.append(note);
  const rows = document.createElement("div");
  box.append(rows);
  function button(parent, label, fn) {
    const b = document.createElement("button");
    b.className = "btn";
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    parent.append(b);
  }
  async function update(action = "list", id) {
    note.textContent = t(
      "Проверяем привязку…",
      "Checking devices…",
      "正在检查…",
    );
    rows.replaceChildren();
    try {
      const body = JSON.stringify({
        action,
        id,
        claim: action === "claim" ? pending.claim : undefined,
      });
      const send = () =>
        fetch("https://api.beamwrt.cc/site/devices", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body,
          signal: AbortSignal.timeout(12000),
        }).then(async (r) => ({ status: r.status, data: await r.json() }));
      let result;
      if (action === "claim") {
        if (working?.key !== pending.claim)
          working = {
            key: pending.claim,
            promise: send().finally(() => {
              working = null;
            }),
          };
        result = await working.promise;
      } else result = await send();
      if (!box.isConnected) return;
      const { status, data } = result;
      if (status === 401) {
        note.textContent = pending
          ? t(
              "Войдите, чтобы завершить привязку",
              "Sign in to finish linking",
              "登录以完成关联",
            )
          : t(
              "Войдите и привяжите роутер через LuCI, он появится в вашем профиле на всех устройствах",
              "Sign in to view linked routers on all devices",
              "登录后可跨设备查看路由器",
            );
        const login = () => document.querySelector("#account")?.click();
        button(rows, t("Войти", "Sign in", "登录"), login);
        if (pending) {
          button(
            rows,
            t("Отменить привязку", "Cancel linking", "取消关联"),
            () => {
              sessionStorage.removeItem(slot);
              pending = null;
              update();
            },
          );
          if (!document.querySelector("#signin")) login();
        }
        return;
      }
      if (status === 410) {
        sessionStorage.removeItem(slot);
        pending = null;
        await update();
        note.textContent = t(
          "Ссылка истекла или уже использована, проверьте список ниже",
          "Link expired or used, check the list below",
          "链接已失效或已使用",
        );
        return;
      }
      if (status !== 200) throw Error();
      if (action === "claim") {
        sessionStorage.removeItem(slot);
        pending = null;
      }
      note.textContent =
        (action === "claim"
          ? t("Роутер привязан к @", "Router linked to @", "已关联至 @")
          : "@") + data.handle;
      if (!data.devices.length)
        note.textContent += t(
          " · В LuCI откройте Система → Beam WRT и нажмите «Привязать к профилю»",
          " · In LuCI open System → Beam WRT and select Link to profile",
          " · 在 LuCI 系统 → Beam WRT 中关联设备",
        );
      for (const r of data.devices) {
        const line = document.createElement("article");
        line.className = "panel";
        const h = document.createElement("strong");
        h.textContent =
          (r.model === "xiaomi,be7000" ? "Xiaomi BE7000" : r.model) +
          " · " +
          r.id.slice(0, 6);
        const p = document.createElement("p");
        p.textContent =
          "Beam WRT " +
          r.version +
          " · " +
          t("Данные на ", "Updated ", "更新于 ") +
          new Date(r.updated * 1000).toLocaleString(document.documentElement.lang);
        line.append(h, p);
        if(applicable(r).length){
          const a=document.createElement("a");
          a.href="#fixes/"+r.id;
          a.className="btn";
          a.textContent=(r.appliedFixes?t("Доступные исправления","Available fixes","可用修复"):t("Установщик исправлений","Fix manager","修复管理器"))+" · "+applicable(r).length;
          line.append(a);
        }
        if(data.handle!=="itnitro") {
          button(line, r.recovery ? t("Отключить восстановление","Disable recovery","关闭恢复") :
            t("Разрешить восстановление через роутер","Enable router recovery","启用路由器恢复"),()=>{
              if (r.recovery || confirm(t("Администратор этого роутера сможет войти в ваш профиль по коду из LuCI. Включайте только на личном роутере, перед продажей отвяжите его. Разрешить?","An administrator of this router can access your profile using a LuCI code. Only enable this on your own router. Unlink before selling. Allow?","路由器管理员可以通过 LuCI 验证码访问你的个人资料。仅限自用设备，出售前请解绑。允许吗？")))
                update(r.recovery?"recovery-off":"recovery-on",r.id);
            });
        }
        rows.append(line);
        button(line, t("Отвязать", "Unlink", "取消关联"), () => {
          if (
            confirm(
              t(
                "Отвязать этот роутер?",
                "Unlink this router?",
                "取消关联此设备？",
              ),
            )
          )
            update("remove", r.id);
        });
      }
    } catch {
      note.textContent = t(
        "Нет связи с профилем",
        "Could not load profile",
        "无法加载个人资料",
      );
      button(rows, t("Повторить", "Retry", "重试"), () =>
        update(pending ? "claim" : "list"),
      );
    }
  }
  update(pending ? "claim" : "list");
}
