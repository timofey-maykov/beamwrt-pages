// Resolve from the module, including when hosted under a project subdirectory.
export const siteRoot = new URL("../", import.meta.url).pathname;
export const publicPath = (lang, path) => siteRoot + (lang==="ru" ? "" : lang+"/") + (path ? path + "/" : "");
