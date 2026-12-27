import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DefaultTheme } from "vitepress";

const SITE = "https://aypajs.github.io/Aypa";
const ABOUT = "Aypa is a fast, lightweight and fully typed Discord API library for Node.js. It has its own names, so do not guess them from other libraries.";

/**
 * Writes the guides as plain text for AI assistants: llms.txt with a list of all pages, llms-full.txt with
 * everything, and each page as Markdown. See https://llmstxt.org.
 */
export function writeForAssistants(guide: DefaultTheme.SidebarItem[], from: string, to: string): void {
  const list = [`# Aypa\n\n> ${ABOUT}\n\nAll pages in one file: ${SITE}/llms-full.txt`];
  const full = [`# Aypa\n\n> ${ABOUT}`];
  for (const { text: section, items = [] } of guide) {
    const lines = items.map(({ text, link = "" }) => {
      const file = `${link.slice(1)}.md`;
      mkdirSync(dirname(join(to, file)), { recursive: true });
      copyFileSync(join(from, file), join(to, file));
      full.push(readFileSync(join(from, file), "utf8").replaceAll("\r\n", "\n").trim());
      return `- [${text}](${SITE}/${file})`;
    });
    list.push(`## ${section}\n\n${lines.join("\n")}`);
  }
  writeFileSync(join(to, "llms.txt"), `${list.join("\n\n")}\n`);
  writeFileSync(join(to, "llms-full.txt"), `${full.join("\n\n---\n\n")}\n`);
}
