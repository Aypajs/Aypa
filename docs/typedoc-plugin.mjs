// Fits the generated reference to Aypa: describes names that explain themselves, leaves out constructors
// that only Aypa uses, and fails when anything public has no description.
import { Comment, Converter, ReflectionKind as Kind } from "typedoc";

/** Classes that people create themselves. */
const CREATED = new Set(["Client", "Rest", "Webhook", "AypaError", "UserError", "CooldownError", "TestBot"]);

/** What a class or its options are about, where the name does not say it in plain words. */
const NOUNS = {
  guild: "server",
  appemoji: "emoji",
  automodrule: "rule",
  scheduledevent: "event",
  webhookmessage: "message",
  auditlogentry: "entry",
  guildpreview: "server",
  purchase: "purchase",
};

/** Names that mean the same everywhere. "%" stands for what the class is about. */
const NAMES = {
  id: "The ID of the %.",
  name: "The name of the %.",
  description: "The description of the %.",
  title: "The title of the %.",
  topic: "The topic of the %.",
  label: "The text on the %.",
  url: "The link to the %.",
  type: "What kind of % it is.",
  delete: "Deletes the %.",
  edit: "Changes the %. Only what you name changes.",
  guildId: "The ID of the server.",
  channelId: "The ID of the channel.",
  threadId: "The ID of the thread.",
  messageId: "The ID of the message.",
  userId: "The ID of the user.",
  creatorId: "The ID of the user who made it.",
  productId: "The ID of the product.",
  productIds: "The IDs of the products.",
  customId: "The ID that you gave it.",
  user: "The user it is about.",
  author: "Who sent it.",
  createdAt: "When it was made.",
  startsAt: "When it starts.",
  endsAt: "When it ends.",
  reason: "The reason that was given.",
  enabled: "Whether it is turned on.",
  disabled: "Whether it is grayed out and cannot be used.",
  animated: "Whether it moves.",
  mentionable: "Whether everyone can mention it.",
  position: "Where it is in the list. Starts at 0.",
  nsfw: "Whether it is only for adults.",
  content: "The text.",
  embeds: "The embeds, which are boxes with a title, fields and pictures.",
  components: "The rows of buttons and menus.",
  attachments: "The files.",
  files: "The files.",
  placeholder: "The gray text that shows while nothing is filled in.",
  allowedMentions: "Who gets notified by mentions in the text.",
  minLength: "The fewest characters.",
  maxLength: "The most characters.",
  min: "The lowest number.",
  max: "The highest number.",
  options: "What can be picked.",
  nameTranslations: 'The name in other languages, such as `{ de: "…" }`.',
  descriptionTranslations: 'The description in other languages, such as `{ de: "…" }`.',
  autocomplete: "Suggests values while someone types.",
  run: "What happens when someone uses it.",
  data: "The content of the file.",
};

/** Objects whose names are Discord's own, or repeat what the property says. */
const SELF_EXPLAINING = /^(Intents|Permissions|AuditLogActions)$/;

export function load(app) {
  app.converter.on(Converter.EVENT_RESOLVE_BEGIN, ({ project }) => {
    for (const reflection of project.getReflectionsByKind(Kind.Constructor)) {
      if (!CREATED.has(reflection.parent.name)) project.removeReflection(reflection);
    }
  });

  app.converter.on(Converter.EVENT_RESOLVE_END, ({ project }) => {
    const missing = [];
    for (const owner of project.getReflectionsByKind(Kind.Class | Kind.Interface | Kind.TypeAlias | Kind.Function | Kind.Variable)) {
      const raw = /^(Raw|Gateway)[A-Z]/.test(owner.name) && !/^Gateway(Error|Closed)/.test(owner.name);
      if (raw) {
        if (!documented(owner)) describe(owner, "Data exactly as [Discord](https://docs.discord.com/developers/reference) sends or takes it.");
        continue;
      }
      if (!documented(owner)) {
        const [, subject] = /^(\w+)Options$/.exec(owner.name) ?? [];
        if (subject && owner.kindOf(Kind.Interface | Kind.TypeAlias)) describe(owner, `The options for ${words(subject)}.`);
        else missing.push(owner);
      }
      for (const member of owner.children ?? []) {
        if (member.flags.isInherited || member.kindOf(Kind.Constructor) || documented(member) || SELF_EXPLAINING.test(owner.name)) continue;
        const text = Object.hasOwn(NAMES, member.name) && NAMES[member.name].replace("%", nounOf(owner.name));
        if (text) describe(member, text);
        else missing.push(member);
      }
    }
    if (missing.length) app.logger.error(`${missing.length} public names need a description in src:\n${missing.map((one) => one.getFullName()).join("\n")}`);
  });
}

/** Methods and accessors have their descriptions on their signatures. */
function targets(reflection) {
  const signatures = reflection.signatures ?? [reflection.getSignature, reflection.setSignature].filter(Boolean);
  return signatures.length ? signatures : [reflection];
}

function documented(reflection) {
  return [reflection, ...targets(reflection)].some(({ comment }) => comment?.hasVisibleComponent());
}

function describe(reflection, text) {
  for (const target of targets(reflection)) target.comment = new Comment([{ kind: "text", text }]);
}

function nounOf(name) {
  const subject = name.replace(/^(Create|Edit|Deleted|Removed|Fetch|Test)(?=[A-Z])/, "").replace(/(Options|Interaction)$/, "") || name;
  return NOUNS[subject.toLowerCase()] ?? words(subject);
}

function words(name) {
  return name.replace(/(?<=[a-z])(?=[A-Z])/g, " ").toLowerCase();
}
