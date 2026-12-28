// Takes every code example out of the docs, so that "yarn test:types" can check them.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
rmSync("test/types/docs-tmp", { recursive: true, force: true });
mkdirSync("test/types/docs-tmp");
const lib = '"../../../dist/index.js"';
let n = 0;
for (const f of ["../README.md", "index.md", ...readdirSync("docs/guide").map((x) => "guide/" + x)]) {
  let i = 0;
  for (const [, code] of readFileSync("docs/" + f, "utf8").matchAll(/```(?:ts|js)\s*\n([\s\S]*?)```/g)) {
    let c = code
      .replace(/\r/g, "")
      .replaceAll('"aypa"', lib)
      .replaceAll('"aypa/testing"', '"../../../dist/testing/index.js"')
      .replaceAll('"aypa/storage"', '"../../../dist/storage/index.js"')
      .replaceAll('"aypa/processes"', '"../../../dist/processes/index.js"')
      // The reader's own files. The client is declared below.
      .replace(/^import client from .*$/m, "")
      .replace('"../../utils/database.js"', '"./guide_databases_md_0.js"')
      .replaceAll('"aypa/voice"', '"../../../dist/voice/index.js"')
      .replace(/^export (?=function)/m, "")
      .replace(/^export default (?=(command|event|task)\()/m, "const _x = ")
      .replace(/^export default (?=\[)/m, "const _x = ")
      .replace(/^export default (?=\()/m, "const _x = ")
      .replace("const _x = (client) =>", "const _x = (client: C) =>")
      .replace(/^export (?=const)/m, "");
    if (/^size: /.test(c))
      c = `client.command({ name: "x", description: "d", options: { ${c} }, run(i, { size }) { const s: "small" | "xl" = size; s; } });`;
    // A whole file, which other examples import from.
    if (/^export (async )?function/m.test(c) && /^import .*(sqlite|postgres)"/m.test(c)) {
      writeFileSync(`test/types/docs-tmp/${f.replace(/\W/g, "_")}_${i++}.ts`, code);
      n++;
      continue;
    }
    const imports = (c.match(/^import .*$/gm) ?? []).join("\n");
    c = c.replace(/^import .*$/gm, "");
    const helpers = ["button", "row"].filter(
      (x) => new RegExp(`\\b${x}\\(`).test(c) && !new RegExp(`\\b${x}\\b`).test(imports),
    );
    const own = /const client\b/.test(c);
    writeFileSync(
      `test/types/docs-tmp/${f.replace(/\W/g, "_")}_${i++}.ts`,
      `${imports}\n${helpers.length ? `import { ${helpers} } from ${lib};\n` : ""}import type { Client as C, Message as M, CommandInteraction as I } from ${lib};
${/\bClient\b/.test(imports) || !/new Client/.test(c) ? "" : `import { Client } from ${lib};`}
${own ? "" : "declare const client: C;"}
declare const ${/const message\b/.test(c) ? "_m" : "message"}: M; declare const ${/\{ guild, user \} = interaction/.test(c) ? "interaction" : "interaction"}: I;
${/\btexts[.(]/.test(c) && !/const texts\b/.test(c) ? `declare const texts: import("../../../dist/index.js").Texts;` : ""}
declare const accessToken: string, addCoins: (id: string, n: number) => Promise<void>;${/function commandStats/.test(c) ? "" : "declare const commandStats: () => import('../../../dist/index.js').Plugin<Map<string, number>>;"}
declare const addTag: () => void, removeTag: () => void, cleanUp: () => void, buildReport: () => Promise<string>;
export async function example() {\n${c}\n}\n`,
    );
    n++;
  }
}
writeFileSync("test/types/docs-tmp/packages.d.ts", 'declare module "postgres";\ndeclare module "redis";\n');
console.log(n, "examples");
