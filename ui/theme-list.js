export const themes = [
  ["Arrakis", "arrakis", "overview.jpg"],
  ["Nimbus", "nimbus", "nimbus-dark.webp"],
  ["Volna", "volna"],
  ["MaoFan", "maofan"],
  ["Bootstrap", "bootstrap"],
  ["Material", "material"],
  ["Footstrap", "footstrap"],
  ["OpenWrt", "openwrt"],
  ["OpenWrt 2020", "openwrt-2020"],
].map(([name, id, src]) => ({
  name,
  id,
  src: src || "luci-" + id + ".jpg",
  pkg: "luci-theme-" + id,
}));
