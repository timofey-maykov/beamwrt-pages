import {siteRoot} from "./site-path.js";

// Family-level specs only. A match is not a firmware compatibility check.
export const catalog = [
  ["Xiaomi","BE6500",7,"4 × 2.5 GbE","Qualcomm",[],"https://www.mi.com/xiaomi-routers/be-6500"],
  ["Xiaomi","AX3000T",6,"4 × 1 GbE","160 MHz",["3000T"],"https://www.mi.com/global/product/xiaomi-router-ax3000t/specs/"],
  ["Xiaomi","BE3600",7,"2.5 GbE","RD15",["RD15","BE3600 2.5G"],"https://www.mi.com/xiaomi-routers/be-3600/specs"],
  ["TP-Link","Archer AX55",6,"5 × 1 GbE","USB 3.0",["AX55"],"https://www.tp-link.com/en/home-networking/wifi-router/archer-ax55/"],
  ["Huawei","AX3",6,"2.4 / 5 GHz","160 MHz",["WiFi AX3"],"https://consumer.huawei.com/en/routers/ax3/specs/"],
  ["Huawei","AX3 Pro",6,"2.4 / 5 GHz","160 MHz",["WiFi AX3 Pro"],"https://consumer.huawei.com/en/routers/ax3-pro/specs/"],
].map(([brand,model,wifi,ports,extra,aliases,link])=>({
  brand,model,link,keys:[model,...aliases].map(name=>norm(brand+name)),
  specs:["Wi-Fi "+wifi,ports,extra].join(" · "),
  art:siteRoot+"assets/router-"+norm(model)+".svg"
}));
export function norm(v){return v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}+]/gu,"")}
export function lookup(title) {
  const [name,rev=""]=title.split(" · ");
  return catalog.find(r=>r.keys.includes(norm(name)) &&
    (r.model!=="BE3600" || !rev || norm(rev)==="rd15"));
}
export async function photoData(file){
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5242880)throw Error();
  const image=await createImageBitmap(file);
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,800/Math.max(image.width,image.height));
  canvas.width=Math.max(1,Math.round(image.width*scale));
  canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg",.81).split(",")[1];
}
