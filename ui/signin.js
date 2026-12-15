import { passwordPanel } from "./password.js";
import {post} from "./member.js";
import { memberPanel } from "./member.js";
import { socialPanel } from "./social.js";
import { panel } from "./owner.js";
export function signIn(t) {
  if (document.querySelector("#signin")) return;
  const d = document.createElement("dialog");
  d.id = "signin";
  d.setAttribute("aria-labelledby", "signin-title");
  d.innerHTML = `<button class="dismiss" aria-label="${t("Закрыть", "Close", "关闭")}" autofocus>×</button>
 <img src="./assets/logo.svg" width="48" height="48" alt="">
 <h2 id="signin-title">${t("Войти в Beam WRT", "Sign in to Beam WRT", "登录 Beam WRT")}</h2>
 <p>${t("Один профиль для ваших тем, ответов и голосов", "Your topics, replies and votes in one profile", "在同一账户中查看话题、回复和投票")}</p>
 <div data-member></div>
 <details class="maintainer"><summary>${t("Вход для владельца сайта", "Site owner access", "网站管理员登录")}</summary><div data-owner></div></details>`;
  document.body.append(d);
  const box = d.querySelector("[data-member]");
  memberPanel(box, t, null);
  socialPanel(box, t);
  const social = box.querySelector(".login-methods");
  if (social) {
    social.querySelector("strong").remove();
    for (const b of social.querySelectorAll("[data-provider]")) {
      const ya = b.dataset.provider === "yandex";
      b.textContent =
        t("Войти через ", "Continue with ", "使用 ") + b.textContent;
      b.insertAdjacentHTML(
        "afterbegin",
        ya
          ? '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#fc3f1d"/><text x="12" y="18" fill="white" font-size="17" font-family="Arial" text-anchor="middle">Я</text></svg>'
          : '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="#4285f4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4h6a5.2 5.2 0 01-2.2 3.4v2.8h3.6c2.1-1.9 3.2-4.7 3.2-8"/><path fill="#34a853" d="M12 23c3 0 5.5-1 7.4-2.8l-3.6-2.8a6.6 6.6 0 01-10-3.4H2v2.9A11 11 0 0012 23"/><path fill="#fbbc05" d="M5.8 14a7 7 0 010-4V7.1H2a11 11 0 000 9.8z"/><path fill="#ea4335" d="M12 5.3c1.7 0 3.1.6 4.3 1.7l3.2-3A10.9 10.9 0 002 7.1L5.8 10A6.7 6.7 0 0112 5.3"/></svg>',
      );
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
  const owner = d.querySelector("[data-owner]");
  panel(owner, t, false);
  owner.querySelector("a").href =
    "https://api.beamwrt.cc/site/login?tab=" +
    encodeURIComponent(
      location.hash.startsWith("#community/")
        ? location.hash.slice(11)
        : "profile",
    );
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
  d.showModal();
}
