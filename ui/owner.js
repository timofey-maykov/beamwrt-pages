import {sessionChanged} from "./social.js";
export function panel(el, t, admin) {
  el.replaceChildren();
  const query = new URL(location.href);
  const state = query.searchParams.get("login");
  if (state) {
    query.searchParams.delete("login");
    history.replaceState(history.state, "", query);
  }
  try {
    localStorage.removeItem("beam-community-owner-v1");
  } catch {}
  const info = document.createElement("span");
  info.setAttribute("role", "alert");
  if (admin) {
    info.textContent =
      "@itnitro · " + t("Владелец сайта", "Site owner", "网站管理员");
    const profile = document.createElement("a");
    profile.href = "#community/profile";
    profile.className = "btn";
    profile.textContent = t("Мой профиль", "My profile", "个人资料");
    el.append(profile);
    const out = document.createElement("button");
    out.className = "btn";
    out.textContent = t("Выйти", "Sign out", "退出");
    out.onclick = async () => {
      out.disabled = true;
      try {
        const r = await fetch("https://api.beamwrt.cc/site/login/logout", {
          method: "POST",
          body: "{}",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) throw Error();
        sessionChanged();
      } catch {
        out.disabled = false;
        info.textContent = t(
          "Не удалось выйти, повторите",
          "Could not sign out. Retry.",
          "退出失败，请重试",
        );
      }
    };
    if (!location.hash.startsWith("#admin")) {
      const link = document.createElement("a");
      link.href = "#admin";
      link.className = "btn primary";
      link.textContent = t(
        "Управление сайтом",
        "Site administration",
        "网站管理",
      );
      el.append(link);
    }
    el.append(info, out);
  } else if (state) {
    info.textContent = t("Вход не выполнен", "Sign-in failed", "登录失败");
    el.append(info);
  }
}
