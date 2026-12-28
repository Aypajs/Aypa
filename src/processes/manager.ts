import { type ChildProcess, fork } from "node:child_process";
import { EventEmitter } from "node:events";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { AypaError } from "../errors.js";
import { loginLimitError } from "../gateway/logins.js";
import { shardOf } from "../gateway/shards.js";
import { LoginQueue, RequestLimit } from "../limits.js";
import { type Envelope, type FromProcess, open, PROCESS_ID, STOP_TIMEOUT, type ToProcess } from "./messages.js";
import { noAnswer } from "./processes.js";

/** Enough connections to keep a process busy. */
const CONNECTIONS_PER_PROCESS = 4;
/** A process that ran this long is fine, in milliseconds. */
const STABLE = 60_000;
/** How often a process may crash in a row after it logged in. Discord only allows a number of logins per day. */
const MAX_CRASHES = 5;

export interface ProcessesOptions {
  /**
   * How many processes to start. "auto" starts one for every 4 connections, but not more than the
   * computer has processor cores. Default: "auto".
   */
  processes?: "auto" | number;
}

/** A process that ended without being told to. */
export interface ProcessCrash {
  /** Which process it was, counting from 0. */
  process: number;
  /** What happened. The process itself prints the full error. */
  reason: string;
  /** Seconds until it starts again. */
  restartsIn: number;
}

/** The events of a `ProcessManager`. */
export interface ProcessManagerEvents {
  /** A process ended by itself, and starts again soon. */
  crash: [crash: ProcessCrash];
  /** Starting again cannot help, so all processes were stopped. Without a listener, the program ends with this error. */
  error: [error: Error];
}

/** One process of the bot, which is replaced by a new one after a crash or an update. */
interface Slot {
  id: number;
  child: ChildProcess | undefined;
  state: "starting" | "ready" | "stopped";
  /** Resolves when the process is gone. Only set after it was told to stop. */
  stopping: PromiseWithResolvers<void> | undefined;
  /** Why it could not log in. */
  failure: string | undefined;
  readySince: number;
  /** Times in a row that it ended before it was stable. */
  attempts: number;
  /** The same, but only counts those that cost a login. */
  crashes: number;
  /** Whether this process has used up one of the bot's logins. */
  loggedIn: boolean;
  restart: NodeJS.Timeout | undefined;
  /** Wait until the process is ready. */
  waiting: { resolve(): void; reject(error: Error): void }[];
  /** Give up the places in the login queue, by connection. */
  logins: Map<number, () => void>;
  /** Questions to send once it is ready. */
  questions: Extract<ToProcess, { type: "question" }>[];
}

interface Question {
  name: string;
  asker: ChildProcess;
  /** The asker's own number for it. */
  id: number;
  answers: Map<number, unknown>;
  waitingFor: Set<number>;
  timer: NodeJS.Timeout;
}

/** Runs a bot in several processes. Made by `startProcesses()`. */
export class ProcessManager extends EventEmitter<ProcessManagerEvents> {
  readonly #file: string;
  readonly #wanted: "auto" | number;
  readonly #slots: Slot[] = [];
  /** How many connections there are in total. Known once the first process asks. */
  #total: number | undefined;
  readonly #logins = new LoginQueue();
  readonly #limit = new RequestLimit();
  #requests: ChildProcess[] = [];
  #requestTimer: NodeJS.Timeout | undefined;
  readonly #questions = new Map<number, Question>();
  #lastQuestion = 0;
  /** Set once every process has been ready. Before that, one that cannot start stops all of them. */
  #started = false;
  readonly #whenStarted = Promise.withResolvers<void>();
  #closed: Promise<void> | undefined;
  #restarting: Promise<void> | undefined;
  readonly #signal = () => void this.close().then(() => process.exit());

  /** @internal */
  constructor(file: string | URL, { processes = "auto" }: ProcessesOptions) {
    super();
    if (processes !== "auto" && !(Number.isInteger(processes) && processes > 0)) {
      throw new AypaError(`"processes" has to be "auto" or a whole number above 0, got ${processes}`);
    }
    this.#file = file instanceof URL || file.startsWith("file:") ? fileURLToPath(file) : file;
    this.#wanted = processes;
    this.#addSlots(processes === "auto" ? 1 : processes);
  }

  /** How many processes there are. */
  get count(): number {
    return this.#slots.length;
  }

  /** @internal */
  async start(): Promise<void> {
    process.on("SIGINT", this.#signal);
    process.on("SIGTERM", this.#signal);
    try {
      const [first] = this.#slots;
      // The first one finds out what the others need, which start in #plan().
      this.#spawn(first!);
      await this.#ready(first!);
      // One that was ready may crash while others still log in, which can take minutes.
      while (this.#slots.some(({ state }) => state === "starting")) await Promise.all(this.#slots.map((slot) => this.#ready(slot)));
      this.#started = true;
      this.#whenStarted.resolve();
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  /**
   * Restarts the processes one after another, for example after an update. The others keep running in
   * the meantime. Stops at the first one that does not start anymore.
   */
  restart(): Promise<void> {
    if (this.#closed) return Promise.reject(new AypaError("The processes were stopped"));
    this.#restarting ??= this.#restartAll().finally(() => (this.#restarting = undefined));
    return this.#restarting;
  }

  /** Stops all processes. Resolves when they have ended. */
  close(): Promise<void> {
    this.#closed ??= this.#closeAll();
    return this.#closed;
  }

  async #restartAll(): Promise<void> {
    // The bot may ask for it while some processes still log in for the first time.
    await this.#whenStarted.promise;
    for (const slot of this.#slots) {
      // Questions wait for the new process.
      await this.#stop(slot, "starting");
      if (this.#closed) throw new AypaError("The processes were stopped");
      slot.attempts = slot.crashes = 0;
      this.#spawn(slot);
      await this.#ready(slot);
    }
  }

  async #closeAll(): Promise<void> {
    process.off("SIGINT", this.#signal);
    process.off("SIGTERM", this.#signal);
    await Promise.all(this.#slots.map((slot) => this.#stop(slot, "stopped")));
    // They may still send something while they clean up.
    clearTimeout(this.#requestTimer);
  }

  #addSlots(count: number): void {
    while (this.#slots.length < count) {
      this.#slots.push({
        id: this.#slots.length,
        child: undefined,
        state: "stopped",
        stopping: undefined,
        failure: undefined,
        readySince: 0,
        attempts: 0,
        crashes: 0,
        loggedIn: false,
        restart: undefined,
        waiting: [],
        logins: new Map(),
        questions: [],
      });
    }
  }

  #ready(slot: Slot): Promise<void> {
    if (slot.state !== "starting") return Promise.resolve();
    return new Promise((resolve, reject) => slot.waiting.push({ resolve, reject }));
  }

  #spawn(slot: Slot): void {
    slot.state = "starting";
    slot.failure = undefined;
    slot.loggedIn = false;
    const child = fork(this.#file, { env: { ...process.env, [PROCESS_ID]: String(slot.id) }, serialization: "advanced" });
    slot.child = child;
    child.on("message", (message) => {
      const received = open<FromProcess>(message);
      if (received && slot.child === child) this.#receive(slot, child, received);
    });
    let ended = false;
    const end = (reason: string, wanted: boolean) => {
      if (ended) return;
      ended = true;
      this.#ended(slot, child, reason, wanted);
    };
    child.once("exit", (code, signal) => {
      const finish = () => end(signal ? `it was ended by ${signal}` : `it ended with code ${code}`, code === 0);
      // Its last messages may still be on their way.
      if (child.connected) child.once("disconnect", finish);
      else finish();
    });
    // Without a process, there is no "exit".
    child.on("error", (error) => {
      if (child.pid === undefined) end(error.message, false);
    });
  }

  /** Asks a process to end, and makes it if it does not. */
  async #stop(slot: Slot, next: "starting" | "stopped"): Promise<void> {
    clearTimeout(slot.restart);
    const { child } = slot;
    slot.state = next;
    if (!child) {
      this.#refuse(slot, new AypaError(`Process ${slot.id} was stopped`));
      return;
    }
    slot.stopping ??= Promise.withResolvers();
    send(child, { type: "stop" });
    const timer = setTimeout(() => child.kill("SIGKILL"), STOP_TIMEOUT);
    await slot.stopping.promise;
    clearTimeout(timer);
  }

  #ended(slot: Slot, child: ChildProcess, reason: string, wanted: boolean): void {
    slot.child = undefined;
    for (const leave of slot.logins.values()) leave();
    slot.logins.clear();
    this.#requests = this.#requests.filter((one) => one !== child);
    this.#forget(child);

    const { state, stopping } = slot;
    const why = slot.failure ?? reason;
    // Without a failure, the bot closed itself, which is not a crash. If it was still starting, start() reports it.
    const crashed = !stopping && (this.#started || state === "ready") && !(wanted && !slot.failure);
    if (!stopping) slot.state = crashed ? "starting" : "stopped";
    this.#lose(slot);
    this.#refuse(slot, new AypaError(`Process ${slot.id} stopped: ${why}`));
    slot.stopping = undefined;
    stopping?.resolve();
    if (!crashed || this.#closed) return;

    if (state === "ready" && performance.now() - slot.readySince > STABLE) slot.attempts = slot.crashes = 0;
    slot.attempts++;
    if (slot.loggedIn) slot.crashes++;
    if (slot.crashes > MAX_CRASHES) {
      this.#fail(new AypaError(`Process ${slot.id} crashed ${slot.crashes} times in a row. The last time, ${why}`));
      return;
    }
    const restartsIn = Math.min(2 ** (slot.attempts - 1), 60);
    slot.restart = setTimeout(() => this.#spawn(slot), restartsIn * 1000);
    this.emit("crash", { process: slot.id, reason: why, restartsIn });
  }

  /** Stops everything, because the bot cannot go on. */
  #fail(error: AypaError): void {
    if (this.#closed) return;
    const started = this.#started;
    // Until then, start() reports it, and nobody can listen yet.
    for (const slot of this.#slots) this.#refuse(slot, error);
    void this.close().then(() => started && this.emit("error", error));
  }

  #refuse(slot: Slot, error: Error): void {
    for (const { reject } of slot.waiting.splice(0)) reject(error);
  }

  #receive(slot: Slot, child: ChildProcess, message: FromProcess): void {
    switch (message.type) {
      case "plan":
        this.#plan(slot, child, message);
        break;
      case "ready":
        if (slot.state !== "starting" || slot.stopping) break;
        slot.state = "ready";
        slot.readySince = performance.now();
        for (const { resolve } of slot.waiting.splice(0)) resolve();
        for (const question of slot.questions.splice(0)) send(child, question);
        break;
      case "failed":
        if (slot.stopping) break;
        slot.failure = message.message;
        if (message.final && (this.#started || slot.state === "ready")) this.#fail(new AypaError(message.message));
        // The bot may have caught the error, and would then wait forever.
        else send(child, { type: "stop" });
        this.#refuse(slot, new AypaError(message.message));
        break;
      case "login":
        slot.logins.get(message.shard)?.();
        slot.logins.set(
          message.shard,
          this.#logins.add(message.shard, () => {
            slot.logins.delete(message.shard);
            slot.loggedIn = true;
            send(child, { type: "login", shard: message.shard });
          }),
        );
        break;
      case "leaveQueue":
        slot.logins.get(message.shard)?.();
        slot.logins.delete(message.shard);
        break;
      case "request":
        this.#requests.push(child);
        this.#allowRequests();
        break;
      case "blocked":
        this.#limit.block(message.ms);
        for (const { child: other } of this.#slots) if (other) send(other, message);
        // They wait by themselves now, or give up if it takes too long.
        for (const waiting of this.#requests.splice(0)) send(waiting, { type: "request" });
        break;
      case "ask":
        this.#ask(child, message);
        break;
      case "answer":
      case "noAnswer":
        this.#answered(slot.id, message);
        break;
      case "restart":
        // Whatever goes wrong is also a crash, which is reported.
        this.restart().catch(() => {});
        break;
    }
  }

  /** Divides the connections, once Discord has said how many the bot needs. */
  #plan(slot: Slot, child: ChildProcess, plan: Extract<FromProcess, { type: "plan" }>): void {
    if (this.#total === undefined) {
      const base = Math.max(1, plan.shards === "auto" ? plan.recommended : plan.shards);
      const auto = Math.min(availableParallelism(), Math.ceil(base / CONNECTIONS_PER_PROCESS));
      const count = this.#wanted === "auto" ? auto : this.#wanted;
      let error: AypaError | undefined;
      if (plan.shards !== "auto" && count > base) {
        error = new AypaError(`${count} processes need at least ${count} connections, but the \`shards\` option is ${base}`);
      }
      // Discord only accepts multiples of its own number for very large bots.
      const total = base * Math.ceil(count / base);
      if (!error && plan.remaining < total) error = loginLimitError(plan.resetAfter);
      if (error) {
        slot.failure = error.message;
        this.#refuse(slot, error);
        return;
      }
      this.#total = total;
      this.#logins.concurrency = Math.max(1, plan.concurrency);
      this.#addSlots(count);
      for (const other of this.#slots) {
        if (other === slot) continue;
        // start() waits for these a little later.
        this.#spawn(other);
        this.#ready(other).catch((reason: Error) => this.#refuse(slot, reason));
      }
    }
    send(child, { type: "connections", total: this.#total, count: this.#slots.length, ids: this.#connections(slot, this.#total) });
  }

  #connections({ id }: Slot, total: number): number[] {
    const from = Math.floor((id * total) / this.#slots.length);
    const to = Math.floor(((id + 1) * total) / this.#slots.length);
    return Array.from({ length: to - from }, (_, i) => from + i);
  }

  #allowRequests(): void {
    clearTimeout(this.#requestTimer);
    while (this.#requests.length) {
      const wait = this.#limit.wait(performance.now());
      if (wait > 0) {
        this.#requestTimer = setTimeout(() => this.#allowRequests(), Math.ceil(wait));
        return;
      }
      this.#limit.take();
      send(this.#requests.shift()!, { type: "request" });
    }
  }

  #ask(asker: ChildProcess, { id, name, data, guildId, seconds }: Extract<FromProcess, { type: "ask" }>): void {
    const total = this.#total;
    if (total === undefined) {
      send(asker, { type: "noAnswers", id, message: "Connect the bot before it asks its processes" });
      return;
    }
    const slots =
      guildId === undefined ? this.#slots : this.#slots.filter((slot) => this.#connections(slot, total).includes(shardOf(guildId, total)));
    const key = ++this.#lastQuestion;
    const waitingFor = new Set(slots.map((slot) => slot.id));
    const timer = setTimeout(() => this.#giveUp(key, Math.min(...waitingFor), `it took longer than ${seconds} seconds`), seconds * 1000);
    this.#questions.set(key, { name, asker, id, answers: new Map(), waitingFor, timer });
    for (const slot of slots) {
      const question = { type: "question", id: key, name, data } as const;
      if (slot.state === "ready") send(slot.child!, question);
      else if (slot.state === "starting") slot.questions.push(question);
      else this.#giveUp(key, slot.id, "it was stopped");
    }
  }

  #answered(from: number, message: Extract<FromProcess, { type: "answer" | "noAnswer" }>): void {
    const question = this.#questions.get(message.id);
    if (!question) return;
    if (message.type === "noAnswer") {
      this.#giveUp(message.id, from, message.message);
      return;
    }
    question.answers.set(from, message.value);
    question.waitingFor.delete(from);
    if (question.waitingFor.size) return;
    this.#drop(message.id, question);
    const values = [...question.answers].sort(([a], [b]) => a - b).map(([, value]) => value);
    send(question.asker, { type: "answers", id: question.id, values });
  }

  #giveUp(key: number, process: number, reason: string): void {
    const question = this.#questions.get(key);
    if (!question) return;
    this.#drop(key, question);
    send(question.asker, { type: "noAnswers", id: question.id, message: noAnswer(question.name, process, reason) });
  }

  #drop(key: number, question: Question): void {
    clearTimeout(question.timer);
    this.#questions.delete(key);
    for (const slot of this.#slots) slot.questions = slot.questions.filter(({ id }) => id !== key);
  }

  /** Nobody waits for the answers to these anymore. */
  #forget(asker: ChildProcess): void {
    for (const [key, question] of this.#questions) if (question.asker === asker) this.#drop(key, question);
  }

  /** Gives up on questions that a process got but can no longer answer. Those that were not sent wait for the next one. */
  #lose(slot: Slot): void {
    const unsent = new Set(slot.state === "starting" ? slot.questions.map(({ id }) => id) : []);
    for (const [key, { waitingFor }] of this.#questions) {
      if (waitingFor.has(slot.id) && !unsent.has(key)) this.#giveUp(key, slot.id, "it stopped before it could");
    }
  }
}

function send(child: ChildProcess, message: ToProcess): void {
  // It may end at any moment, which "exit" tells.
  if (child.connected) child.send({ aypa: message } satisfies Envelope<ToProcess>, () => {});
}
