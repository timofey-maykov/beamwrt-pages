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
        location.reload();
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
  } else {
    const a = document.createElement("a");
    a.className = "btn";
    const route = location.hash.startsWith("#admin")
      ? location.hash.slice(1)
      : location.hash.split("/").slice(1).join("/") || "polls";
    a.href =
      "https://api.beamwrt.cc/site/login?tab=" + encodeURIComponent(route);
    a.textContent = t(
      "Войти через GitHub",
      "Sign in with GitHub",
      "通过 GitHub 登录",
    );
    info.textContent =
      state === "denied"
        ? t(
            "У этого аккаунта нет прав владельца",
            "This account is not the owner",
            "此账户不是管理员",
          )
        : state
          ? t(
              "Вход не завершён, попробуйте ещё раз",
              "Sign-in incomplete. Please try again.",
              "登录未完成，请重试",
            )
          : t("Для владельца сайта", "Site owner", "网站管理员");
    el.append(info, a);
  }
}
