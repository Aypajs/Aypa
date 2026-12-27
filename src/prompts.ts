import { clearScreenDown, cursorTo, emitKeypressEvents, type Key, moveCursor } from "node:readline";
import { createInterface } from "node:readline/promises";
import { styleText } from "node:util";

// The questions of the aypa program. create-aypa ships a copy of this file, so it only uses Node.js itself.

const { stdin, stdout } = process;
/** How many choices are on the screen at once. */
const VISIBLE = 10;

export interface Choice<T extends string = string> {
  name: T;
  hint?: string;
}

/** Whether there is a keyboard to answer with. */
export const canAsk = Boolean(stdin.isTTY && stdout.isTTY);

export const paint = {
  title: (text: string) => styleText(["bold", "cyan"], text),
  good: (text: string) => styleText("green", text),
  note: (text: string) => styleText("yellow", text),
  bad: (text: string) => styleText("red", text),
  command: (text: string) => styleText("cyan", text),
  quiet: (text: string) => styleText("dim", text),
};

const asking = (question: string) => `${styleText("cyan", "?")} ${styleText("bold", question)}`;
const answered = (question: string, answer: string) => `${paint.good("✔")} ${question} ${paint.command(answer)}\n`;

/**
 * Asks for a text. An empty answer is the preset. `read` checks and changes the answer, and what it throws is shown
 * before the question comes again.
 */
export async function askText<T = string>(
  question: string,
  { preset = "", read = (answer) => answer as T }: { preset?: string; read?: (answer: string) => T | Promise<T> } = {},
): Promise<T> {
  needKeyboard(question);
  for (;;) {
    const prompt = createInterface({ input: stdin, output: stdout });
    prompt.on("close", cancel);
    const typed = await prompt.question(`${asking(question)} ${preset && paint.quiet(`(${preset}) `)}`);
    prompt.off("close", cancel);
    prompt.close();
    const answer = typed.trim() || preset;
    try {
      return await read(answer);
    } catch (error) {
      console.log(paint.bad(`  ${(error as Error).message}`));
    }
  }
}

export async function askYesNo(question: string, preset: boolean): Promise<boolean> {
  return (await choose(question, [{ name: "Yes" }, { name: "No" }], preset ? "Yes" : "No")) === "Yes";
}

/** Lets someone pick one thing with the arrow keys. */
export async function choose<T extends string>(question: string, choices: readonly Choice<T>[], preset?: T): Promise<T> {
  const [name] = await pick(question, choices, { preset });
  return name!;
}

/** Lets someone pick several things with the arrow keys and the space bar. With `required`, at least one. */
export function chooseMany<T extends string>(question: string, choices: readonly Choice<T>[], { required = false } = {}): Promise<T[]> {
  return pick(question, choices, { many: true, required });
}

function pick<T extends string>(
  question: string,
  choices: readonly Choice<T>[],
  { preset, many = false, required = false }: { preset?: T | undefined; many?: boolean; required?: boolean },
): Promise<T[]> {
  needKeyboard(question);
  const chosen = new Set<T>();
  let search = "";
  let found = choices;
  let at = Math.max(0, choices.findIndex(({ name }) => name === preset));
  let height = 0;

  const erase = () => {
    moveCursor(stdout, 0, -height);
    cursorTo(stdout, 0);
    clearScreenDown(stdout);
  };
  const draw = () => {
    // A line that is too long would continue on the next one, and then erase() would leave something behind.
    const width = (stdout.columns || 80) - 1;
    const fit = (text: string, used: number) => text.slice(0, Math.max(0, width - used));
    const rows = Math.max(1, Math.min(VISIBLE, (stdout.rows || 24) - 4));
    const first = Math.max(0, Math.min(at - Math.floor(rows / 2), found.length - rows));
    const help = many ? "arrows to move, space to select, enter to confirm" : "arrows to move, enter to select";
    const lines = [`${asking(fit(question, 2))} ${paint.command(fit(search, question.length + 3))}`];
    found.slice(first, first + rows).forEach(({ name, hint = "" }, i) => {
      const here = first + i === at;
      const box = !many ? "" : chosen.has(name) ? paint.good("◉ ") : "○ ";
      const label = fit(name, 4);
      lines.push(`${here ? paint.command("›") : " "} ${box}${here ? paint.command(label) : label} ${paint.quiet(fit(hint, name.length + 6))}`);
    });
    if (!found.length) lines.push(paint.quiet(fit("  Nothing found. Press backspace to change your search.", 0)));
    const more = found.length > rows ? `${at + 1} of ${found.length}, type to search, ` : "";
    lines.push(paint.quiet(fit(`  ${more}${help}`, 0)));
    erase();
    stdout.write(lines.join("\n"));
    height = lines.length - 1;
  };

  return new Promise((done) => {
    const stop = () => {
      stdin.off("keypress", press);
      stdout.off("resize", draw);
      stdin.setRawMode(false);
      stdin.pause();
      erase();
      stdout.write("\x1b[?25h");
    };
    const press = (text: string | undefined, key: Key) => {
      const current = found[at]?.name;
      if (key.ctrl && (key.name === "c" || key.name === "d")) {
        stop();
        cancel();
      } else if (key.name === "return" || key.name === "enter") {
        if (!current && !chosen.size) return;
        if (!many || (required && !chosen.size)) chosen.add(current!);
        stop();
        const names = choices.map(({ name }) => name).filter((name) => chosen.has(name));
        stdout.write(answered(question, names.join(", ") || "none"));
        return done(names);
      } else if (key.name === "up") at = (at || found.length) - 1;
      else if (key.name === "down") at = (at + 1) % found.length;
      else if (many && key.name === "space") {
        if (current && !chosen.delete(current)) chosen.add(current);
      } else {
        if (key.name === "backspace") search = search.slice(0, -1);
        else if (key.name === "escape") search = "";
        else if (text && !key.ctrl && !key.meta && /^[\p{L}\p{N}]$/u.test(text)) search += text;
        else return;
        found = choices.filter(({ name }) => name.toLowerCase().includes(search.toLowerCase()));
        at = 0;
      }
      // There may be nothing to move in.
      at = Math.max(0, at || 0);
      draw();
    };
    emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("keypress", press);
    stdout.on("resize", draw);
    stdout.write("\x1b[?25l");
    draw();
  });
}

function needKeyboard(question: string): void {
  if (!canAsk) throw new Error(`There is nobody to answer "${question}". Give the answer in the command, see --help`);
}

/** After Ctrl+C or Ctrl+D. */
function cancel(): never {
  console.log(paint.quiet("\nCanceled"));
  process.exit(1);
}
