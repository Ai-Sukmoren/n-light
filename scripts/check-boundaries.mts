// The public storefront may only use "@nlight/db/public" (member sign-in, a member's own records,
// collections). Staff, stock, sales, returns and reports live in "@nlight/db" and the private POS app.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..", "apps", "storefront", "src");
const bad: string[] = [];
function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) {
      const src = readFileSync(p, "utf8");
      for (const m of src.matchAll(/from\s+["'](@nlight\/db[^"']*|[^"']*packages\/db[^"']*)["']/g)) {
        if (m[1] !== "@nlight/db/public") bad.push(`${path.relative(root, p)}: imports ${m[1]}`);
      }
    }
  }
}
walk(root);
if (bad.length) {
  console.error("Storefront must import only @nlight/db/public:\n" + bad.join("\n"));
  process.exit(1);
}
console.log("boundary ok: storefront uses only @nlight/db/public");
