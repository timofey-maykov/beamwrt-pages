import {menuCompat} from './menu-compat.js';
import {applicable,recoveryHint} from "./fixes.js";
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
export function devicePanel(root, t, route, renderRemote, syncDevices) {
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
  const guide=document.createElement("a");
  rows.className="paired-list";
  box.append(rows);
  function button(parent, label, fn) {
    const b = document.createElement("button");
    b.className = "btn";
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    parent.append(b);
  }
  let refresh;
  async function update(action = "list", id) {
    clearTimeout(refresh);
    note.textContent = t(
      "Проверяем привязку…",
      "Checking devices…",
      "正在检查…",
    );
    rows.replaceChildren();
    guide.remove();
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
        syncDevices?.([]);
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
      syncDevices?.(data.devices);
      if (action === "claim") {
        sessionStorage.removeItem(slot);
        pending = null;
      }
      note.textContent =
        (action === "claim"
          ? t("Роутер привязан к ", "Router linked to ", "已关联至 ")
          : "") + data.handle;
      if (!data.devices.length)
        note.textContent += t(
          " · В LuCI откройте Система → Beam WRT и нажмите «Привязать к профилю»",
          " · In LuCI open System → Beam WRT and select Link to profile",
          " · 在 LuCI 系统 → Beam WRT 中关联设备",
        );
      if(data.devices.length){
        guide.className="btn router-guide";
        guide.href="/ui/remote-guide/"+t("ru","en","zh")+".html";
        guide.target="_blank";
        guide.rel="noopener noreferrer";
        guide.textContent=t("Как настроить удалённое управление","Set up remote access","远程管理设置指南")+" ↗";
        rows.before(guide);
      }
      const slots = new Map();
      let target;
      try{
        target=sessionStorage.getItem("beam-home-target");
        sessionStorage.removeItem("beam-home-target");
      }catch{}
      for (const r of data.devices) {
        const line = document.createElement("article");
        line.className = "panel paired-device";
        if(target && r.id===target){
          requestAnimationFrame(()=>{
            if(!line.isConnected)return;
            line.tabIndex=-1;
            line.focus({preventScroll:true});
            line.scrollIntoView({block:"center"});
          });
        }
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
          new Date(r.updated * 1000).toLocaleString(document.documentElement.lang || undefined);
        const head=document.createElement("div");
        head.className="paired-head";
        const identity=document.createElement("div");
        identity.append(h,p);
        head.append(identity);
        line.append(head);
        const hint=recoveryHint(r);
        if(hint){
          const help=document.createElement("a");
          help.href="#fixes/be7000-addons-fix";
          help.textContent=hint==="r9"
            ?t("По последнему отчёту стоит r9. Если установка не подтверждена, восстановите обновление через LuCI →","Last report shows r9. If installation was not confirmed, recover via LuCI →","上次报告显示 r9。如未确认安装，请通过 LuCI 修复 →")
            :t("Не получается обновить r9? Инструкция без SSH →","Trouble updating r9? Recover without SSH →","r9 更新失败？无需 SSH 即可修复 →");
          line.append(help);
        }
        if(applicable(r).length){
          const a=document.createElement("a");
          a.href="#fixes/"+r.id;
          a.className="btn";
          a.textContent=(r.appliedFixes?t("Доступные исправления","Available fixes","可用修复"):t("Установщик исправлений","Fix manager","修复管理器"))+" · "+applicable(r).length;
          line.append(a);
        }
        if(r.model==="xiaomi,be7000" && r.version==="1.6.8" && r.component && r.component!=="installed"){
          const opt=document.createElement("section");
          opt.className="paired-component";
          const msg=document.createElement("p");
          const label=t("Удалённое управление","Remote management","远程管理");
          const state={
            available:t("Не установлено","Not installed","未安装"),
            blocked:t("Проверьте пакеты и настройки в LuCI","Check packages and settings in LuCI","请在 LuCI 中检查软件包与设置"),
            queued:t("Ожидаем роутер","Waiting for router","正在等待路由器"),
            installing:t("Установка…","Installing…","安装中…"),
            offline:t("Ждём актуальные данные роутера","Waiting for a fresh report","等待路由器更新状态"),
            failed:t("Установка не подтверждена","Installation not confirmed","无法确认安装")
          }[r.component];
          msg.textContent=label+" · "+state;
          opt.append(msg);
          if(["available","failed"].includes(r.component))button(opt,t("Установить удалённое управление","Install remote management","安装远程管理"),()=>{
            if(confirm(h.textContent+"\n"+t("Установить агент и панель LuCI? Доступ останется выключенным. Включить его можно отдельно в локальной LuCI.","Install the agent and LuCI panel? Access stays off until you enable it in local LuCI.","安装代理和 LuCI 面板？远程访问将保持关闭，需在本地 LuCI 中单独开启。")))update("install-remote",r.id);
          });
          line.append(opt);
        }
        if(r.component==="installed"){
          const status=document.createElement("p");
          status.textContent=t("Пакеты удалённого управления установлены","Remote management packages installed","已安装远程管理软件包");
          line.append(status);
        }
        rows.append(line);
        if (r.until_ts * 1000 > Date.now() &&
            /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2}ts\.net$/.test(r.dns)) {
          const panel = document.createElement("div");
          panel.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-block:12px;overflow-wrap:anywhere";
          const name = document.createElement("p");
          name.style.flexBasis = "100%";
          name.textContent = "Tailscale · " + r.dns;
          panel.append(name);
          const launch = (label, href) => button(panel, label, async () => {
            if (!confirm(t("Сверьте адрес с LuCI перед входом", "Verify the address against LuCI before signing in", "登录前请与 LuCI 核对地址") + "\n" + href)) return;
            const tab = window.open("about:blank", "_blank");
            if (!tab) return;
            tab.opener = null;
            try {
              const res = await fetch("https://api.beamwrt.cc/site/devices", {
                method: "POST", credentials: "include", cache: "no-store",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "list" }), signal: AbortSignal.timeout(6000)
              });
              const fresh = (await res.json()).devices.find(x => x.id === r.id);
              if (!res.ok || fresh?.dns !== r.dns || fresh.mode !== r.mode ||
                  fresh.until_ts * 1000 <= Date.now() || !panel.isConnected) throw Error();
              tab.location.replace(href);
            } catch {
              tab.close();
              panel.textContent = t("Доступ не подтверждён", "Access unavailable", "无法确认访问权限");
            }
          });
          if (["luci", "both"].includes(r.mode))
            launch("LuCI", "https://" + r.dns + ":8443/cgi-bin/luci/");
          if (["ssh", "both"].includes(r.mode))
            launch("SSH", "https://" + r.dns + ":9443/");
          line.append(panel);
        }
        const controls = document.createElement("div");
        slots.set(r.id, controls);
        line.append(controls);
        const menu = document.createElement("button");
        menu.type="button";
        menu.className="paired-more";
        menu.textContent="•••";
        menu.setAttribute("aria-label",t("Действия","Actions","操作")+" · "+h.textContent);
        const footer=document.createElement("div");
        footer.popover="auto";
        footer.className="paired-menu";
        menu.popoverTargetElement=footer;
        head.append(menu,footer);
        menuCompat(menu,footer);
        footer.addEventListener("toggle",()=>{
          if(footer.showPopover ? !footer.matches(":popover-open") : footer.hidden)return;
          const rect=menu.getBoundingClientRect();
          footer.style.left=Math.max(8,rect.right-footer.offsetWidth)+"px";
          footer.style.top=(rect.bottom+footer.offsetHeight+12<innerHeight?rect.bottom+5:rect.top-footer.offsetHeight-5)+"px";
        });
        button(footer, t("Отвязать", "Unlink", "取消关联"), () => {
          footer.hidePopover();
          if (
            confirm(
              h.textContent+"\n"+t(
                "Отвязать этот роутер?",
                "Unlink this router?",
                "取消关联此设备？",
              ),
            )
          )
            update("remove", r.id);
        });
      }
      if (data.devices.some(r=>["queued","installing"].includes(r.component)))
        refresh=setTimeout(()=>{if(box.isConnected)update()},10000);
      if (slots.size) renderRemote?.(slots, t);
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
