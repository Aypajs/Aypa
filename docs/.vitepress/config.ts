import { defineConfig } from "vitepress";

export default defineConfig({
  title: "Aypa",
  description: "A fast, lightweight and fully typed Discord API library for Node.js",
  lang: "en-US",
  base: "/Aypa/",
  cleanUrls: true,
  head: [["link", { rel: "icon", type: "image/svg+xml", href: "/Aypa/mark.svg" }]],
  themeConfig: {
    logo: "/mark.svg",
    search: { provider: "local" },
    outline: { level: [2, 3] },
    nav: [
      { text: "Guide", link: "/guide/getting-started", activeMatch: "/guide/" },
      { text: "Reference", link: "/reference" },
      { text: "Changelog", link: "https://github.com/Aypajs/Aypa/releases" },
    ],
    sidebar: [
      {
        text: "Start here",
        items: [
          { text: "Getting started", link: "/guide/getting-started" },
          { text: "Moving from Discord.js", link: "/guide/from-discord-js" },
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
          { text: "Rules for commands", link: "/guide/command-rules" },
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
        text: "Going further",
        items: [
          { text: "Selling things", link: "/guide/shop" },
          { text: "Linked roles", link: "/guide/linked-roles" },
          { text: "Plugins", link: "/guide/plugins" },
          { text: "Web mode", link: "/guide/web" },
          { text: "Large bots", link: "/guide/sharding" },
          { text: "Errors and rate limits", link: "/guide/errors" },
          { text: "Any Discord endpoint", link: "/guide/rest" },
          { text: "Versions", link: "/guide/versions" },
          { text: "Reference", link: "/reference" },
        ],
      },
    ],
    socialLinks: [
      { icon: "github", link: "https://github.com/Aypajs/Aypa" },
      { icon: "npm", link: "https://www.npmjs.com/package/aypa" },
    ],
    editLink: { pattern: "https://github.com/Aypajs/Aypa/edit/main/docs/:path", text: "Edit this page" },
    footer: { message: "Released under the MIT License. Not affiliated with Discord." },
  },
});
