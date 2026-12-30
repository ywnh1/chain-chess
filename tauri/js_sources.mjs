// 前端模块源码读取：index.html 里按顺序加载的 js/*.js 拼回一份文本，
// 让检查脚本继续用原来的整份源码切片/正则，不用关心模块边界。
import { readFileSync } from "fs";
import { dirname, resolve } from "path";

export function scriptFilesFromHtml(htmlPath) {
  const html = readFileSync(htmlPath, "utf8");
  const out = [];
  for (const m of html.matchAll(/<script\s+src="([^"]+)"[^>]*><\/script>/g)) {
    const src = m[1].split("?")[0];
    if (/^js\//.test(src)) out.push(resolve(dirname(htmlPath), src));
  }
  return out;
}

export function readAppSource(htmlPath) {
  const files = scriptFilesFromHtml(htmlPath);
  if (!files.length) throw new Error("index.html 里没有 js/ 脚本: " + htmlPath);
  return files.map((f) => readFileSync(f, "utf8")).join("\n");
}
