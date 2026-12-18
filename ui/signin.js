import {openInbox} from "./inbox.js";
import { siteRoot } from "./site-path.js";
import { passwordPanel } from "./password.js";
import {post} from "./member.js";
import { memberPanel } from "./member.js";
import { socialPanel } from "./social.js";
export function signIn(t) {
  if (document.querySelector("#signin")) return;
  const d = document.createElement("dialog");
  d.id = "signin";
  d.setAttribute("aria-labelledby", "signin-title");
  d.innerHTML = `<button class="dismiss" aria-label="${t("Закрыть", "Close", "关闭")}" autofocus>×</button>
 <img src="${siteRoot}assets/logo.svg" width="48" height="48" alt="">
 <h2 id="signin-title">${t("Войти в Beam WRT", "Sign in to Beam WRT", "登录 Beam WRT")}</h2>
 <p>${t("Один профиль для ваших тем, ответов и голосов", "Your topics, replies and votes in one profile", "在同一账户中查看话题、回复和投票")}</p>
 <div data-member></div>`;
  document.body.append(d);
  const box = d.querySelector("[data-member]");
  memberPanel(box, t, null);
  socialPanel(box, t);
  const social = box.querySelector(".login-methods");
  if (social) {
    social.querySelector("strong").remove();
    const ya = social.querySelector('[data-provider="yandex"]');
    if (ya) {
      ya.textContent = t("Войти через Яндекс ID", "Continue with Yandex ID", "使用 Yandex ID 登录");
      ya.insertAdjacentHTML("afterbegin",'<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#fc3f1d"/><text x="12" y="18" fill="white" font-size="17" font-family="Arial" text-anchor="middle">Я</text></svg>');
    }
    const privacy = social.querySelector("a");
    privacy.target = "_blank";
    privacy.rel = "noopener";
    d.append(privacy);
    const sep = document.createElement("div");
    sep.className = "separator";
    sep.textContent = t("или", "or", "或");
    social.after(sep);
  }
  const register = box.querySelector("[data-register]");
  register.textContent = t(
    "Создать профиль с ключом",
    "Register with a passkey",
    "使用通行密钥注册",
  );
  const form = box.querySelector("form");
  form.id = "key-signup";
  register.setAttribute("aria-controls", form.id);
  register.setAttribute("aria-expanded", "false");
  register.addEventListener("click", () => {
    register.setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) form.scrollIntoView({ block: "nearest" });
  });
  d.querySelector(".dismiss").onclick = () => d.close();
  d.onclick = (e) => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        d.close();
    }
  };
  d.addEventListener("close", () => d.remove(), { once: true });
  passwordPanel(box,t,post);
  box.prepend(box.querySelector(".password-box"));
  const helpdesk=document.createElement("button");
  helpdesk.className="ib-entry";helpdesk.type="button";
  helpdesk.textContent=t("Не получается войти? Написать в поддержку","Can't sign in? Contact support","无法登录？联系支持");
  helpdesk.onclick=()=>{d.close();openInbox(t)};
  box.append(helpdesk);
  d.showModal();
}
