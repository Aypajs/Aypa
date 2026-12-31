import { build } from "rolldown";

/** Imports a file of Aypa that bots cannot reach, such as "gateway/inflater". */
export async function internal(name) {
  const { output } = await build({ input: `src/${name}.ts`, platform: "node", write: false });
  return import(`data:text/javascript,${encodeURIComponent(output[0].code)}`);
}
