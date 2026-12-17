// Resolve relative to the module directory, including GitHub Pages project paths.
(() => {
  const {
    src,
    dataset: { lang, device, route },
  } = document.currentScript;
  const url = new URL("../", src);
  url.search = location.search;
  if (lang) url.searchParams.set("lang", lang);
  if (device) url.searchParams.set("device", device);
  const hash = location.hash.slice(1);
  if (!route || route === "home") url.hash = hash;
  else if (route === "themes" && ["arrakis","nimbus","volna","bootstrap","maofan","material","footstrap","openwrt","openwrt-2020"].includes(hash))
    url.hash = "demo/" + hash;
  else if (route === "docs" && /^[a-z0-9-]+$/.test(hash))
    url.hash = "docs/" + hash;
  else url.hash = route;
  location.replace(url.href);
})();
