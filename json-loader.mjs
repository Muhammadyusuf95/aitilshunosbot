// Faqat testlar uchun: wrangler (esbuild) JSON'ni atributsiz import qiladi, Node esa atribut talab qiladi.
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function load(url, ctx, next) {
  if (url.endsWith(".json")) {
    return { format: "json", shortCircuit: true, source: readFileSync(fileURLToPath(url), "utf8") };
  }
  return next(url, ctx);
}
export async function resolve(spec, ctx, next) {
  if (spec.endsWith(".json")) return next(spec, { ...ctx, importAttributes: { type: "json" } });
  return next(spec, ctx);
}
`));
