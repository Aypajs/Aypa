import { existsSync, readdirSync } from "node:fs";
import { type DefaultTheme, defineConfig } from "vitepress";
import { writeForAssistants } from "./llms.js";

const API = new URL("../api/", import.meta.url);

/** The pages that TypeDoc made for one part of the package. */
function pages(module: string, folder: string, text: string): DefaultTheme.SidebarItem[] {
  const path = new URL(`${module}/${folder}/`, API);
  if (!existsSync(path)) return [];
  const names = readdirSync(path).map((file) => file.replace(/\.md$/, ""));
  // Raw types are linked from the pages that use them. Here, they would hide the rest.
  const items = names.filter((name) => !/^(Raw|Gateway)[A-Z]/.test(name) || name === "GatewayError");
  if (!items.length) return [];
  return [{ text, collapsed: module === "aypa" && folder !== "classes", items: items.map((name) => ({ text: name, link: `/api/${module}/${folder}/${name}` })) }];
}

function reference(module: string): DefaultTheme.SidebarItem {
  return {
    text: module,
    items: [
      ...pages(module, "classes", "Classes"),
      ...pages(module, "functions", "Functions"),
      ...pages(module, "interfaces", "Options and data"),
      ...pages(module, "type-aliases", "Types"),
      ...pages(module, "variables", "Lists"),
    ],
  };
}

const api = [{ text: "Overview", link: "/reference" }, ...["aypa", "aypa/voice", "aypa/processes", "aypa/storage", "aypa/testing"].map(reference)];

const guide: DefaultTheme.SidebarItem[] = [
  {
    text: "Start here",
    items: [
      { text: "Getting started", link: "/guide/getting-started" },
      { text: "Moving from Discord.js", link: "/guide/from-discord-js" },
      { text: "Moving from Eris", link: "/guide/from-eris" },
      { text: "Messages", link: "/guide/messages" },
      { text: "Message layouts", link: "/guide/layouts" },
      { text: "Polls", link: "/guide/polls" },
      { text: "Events and intents", link: "/guide/events" },
      { text: "What Aypa remembers", link: "/guide/remembering" },
      { text: "Bot status", link: "/guide/status" },
    ],
  },
  {
    text: "Interactions",
    items: [
      { text: "Slash commands", link: "/guide/commands" },
      { text: "Commands in files", link: "/guide/folders" },
      { text: "Ready-made extras", link: "/guide/extras" },
      { text: "Typed commands", link: "/guide/typed-commands" },
      { text: "Rules for commands", link: "/guide/command-rules" },
      { text: "Languages", link: "/guide/languages" },
      { text: "Replying", link: "/guide/replying" },
      { text: "Buttons and menus", link: "/guide/components" },
      { text: "Forms", link: "/guide/forms" },
      { text: "Waiting for answers", link: "/guide/waiting" },
    ],
  },
  {
    text: "Servers",
    items: [
      { text: "Members and moderation", link: "/guide/moderation" },
      { text: "Channels and roles", link: "/guide/servers" },
      { text: "Server setup", link: "/guide/server-setup" },
      { text: "Threads and forums", link: "/guide/forums" },
      { text: "AutoMod", link: "/guide/automod" },
      { text: "Voice and stage channels", link: "/guide/voice" },
      { text: "Playing audio", link: "/guide/audio" },
      { text: "Invites, emojis and events", link: "/guide/server-tools" },
      { text: "Stickers and sounds", link: "/guide/expressions" },
      { text: "Webhooks", link: "/guide/webhooks" },
    ],
  },
  {
    text: "Run your bot",
    items: [
      { text: "Reloading", link: "/guide/reloading" },
      { text: "Testing", link: "/guide/testing" },
      { text: "Tasks and reminders", link: "/guide/tasks" },
      { text: "Saving data", link: "/guide/saving" },
      { text: "Databases", link: "/guide/databases" },
      { text: "Statistics", link: "/guide/statistics" },
      { text: "Hosting", link: "/guide/hosting" },
    ],
  },
  {
    text: "Going further",
    items: [
      { text: "Selling things", link: "/guide/shop" },
      { text: "Linked roles", link: "/guide/linked-roles" },
      { text: "Plugins", link: "/guide/plugins" },
      { text: "Web mode", link: "/guide/web" },
      { text: "Large bots", link: "/guide/sharding" },
      { text: "Benchmark", link: "/guide/benchmark" },
      { text: "Errors and rate limits", link: "/guide/errors" },
      { text: "Any Discord endpoint", link: "/guide/rest" },
      { text: "Common mistakes", link: "/guide/common-mistakes" },
      { text: "Versions", link: "/guide/versions" },
      { text: "Reference", link: "/reference" },
    ],
  },
];

export default defineConfig({
  title: "Aypa",
  description: "A fast, lightweight and fully typed Discord API library for Node.js",
  lang: "en-US",
  base: "/Aypa/",
  cleanUrls: true,
  buildEnd: ({ srcDir, outDir }) => writeForAssistants(guide, srcDir, outDir),
  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: "/Aypa/mark.svg" }],
    // What Discord and others show for a link to the site.
    ["meta", { property: "og:image", content: "https://aypajs.github.io/Aypa/social.png" }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
  ],
  themeConfig: {
    logo: "/mark.svg",
    search: {
      provider: "local",
      options: {
        // Discord's own data has hundreds of pages, which would come before the guides.
        _render: (source, env, md) => (/^api\/.*\/(Raw|Gateway)[A-Z]/.test(env.relativePath) ? "" : md.render(source, env)),
      },
    },
    outline: { level: [2, 3] },
    nav: [
      { text: "Guide", link: "/guide/getting-started", activeMatch: "/guide/" },
      { text: "Reference", link: "/reference", activeMatch: "/(reference|api/)" },
      { text: "Changelog", link: "https://github.com/Aypajs/Aypa/releases" },
    ],
    sidebar: {
      "/reference": api,
      "/api/": api,
      // These pages are many, and the whole list would make each of them large.
      "/api/aypa/interfaces/Raw": [{ text: "Overview", link: "/reference" }],
      // The last one, because the first that fits is used.
      "/": guide,
    },
    socialLinks: [
      { icon: "github", link: "https://github.com/Aypajs/Aypa" },
      { icon: "npm", link: "https://www.npmjs.com/package/aypa" },
    ],
    editLink: {
      // The reference is made from the source.
      pattern: ({ filePath }) => `https://github.com/Aypajs/Aypa/${filePath.startsWith("api/") ? "tree/main/src" : `edit/main/docs/${filePath}`}`,
      text: "Edit this page",
    },
    footer: { message: "Released under the MIT License. Not affiliated with Discord." },
  },
});
