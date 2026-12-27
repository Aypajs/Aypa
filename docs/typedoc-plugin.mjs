// Fits the generated reference to Aypa: leaves out constructors that only Aypa uses, and fails when anything public has no description.
import { Comment, Converter, ReflectionKind as Kind } from "typedoc";

/** Classes that people create themselves. */
const CREATED = new Set(["Client", "Rest", "Webhook", "AypaError", "UserError", "CooldownError", "TestBot"]);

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
      // The name of these says it all: SelectOptions are for select().
      if (!documented(owner) && !owner.name.endsWith("Options")) missing.push(owner);
      for (const member of owner.children ?? []) {
        if (!member.kindOf(Kind.Constructor) && !documented(member) && !SELF_EXPLAINING.test(owner.name)) missing.push(member);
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
