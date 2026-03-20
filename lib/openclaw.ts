import { execFile } from "node:child_process";
import { open, readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
  buildDemoBots,
  buildGatewayStatus,
  buildOfficeAgents,
  DEFAULT_CHARACTER,
  spriteSetForAgent,
} from "@/lib/demo-data";
import type {
  AgentState,
  BotProfileSummary,
  BotRuntimeStatusPayload,
  BotProfileViewModel,
  BotRuntimeViewModel,
  CharacterManifest,
  DashboardPayload,
  GatewayStatusViewModel,
  LiveStatusSnapshot,
  OfficeAgentViewModel,
  PlatformBinding,
} from "@/lib/types";

const ACTIVE_SESSION_WINDOW_MS = 45 * 60 * 1000;
const CRON_DUTY_CACHE_TTL_MS = 60 * 1000;
const HISTORY_TAIL_CHUNK_BYTES = 64 * 1024;
const HISTORY_TAIL_TARGET_LINES = 40;
const LIVE_STATUS_REFRESH_INTERVAL_MS = 1000;
const STATUS_TEXT: Record<AgentState, string> = {
  working: "工作中",
  waiting: "等待中",
  idle: "空闲",
  offline: "离线",
};
const LIVE_WORKING_STATES = new Set([
  "running",
  "active",
  "busy",
  "working",
  "in_progress",
  "processing",
  "thinking",
  "executing",
  "streaming",
]);
const LIVE_WAITING_STATES = new Set([
  "waiting_approval",
  "pending_approval",
  "awaiting_approval",
  "approval_pending",
  "needs_approval",
  "blocked",
  "needs_support",
  "stuck",
]);
const LIVE_IDLE_STATES = new Set([
  "idle",
  "inactive",
  "done",
  "completed",
  "complete",
  "stopped",
  "closed",
]);
const LIVE_OFFLINE_STATES = new Set([
  "error",
  "failed",
  "failure",
  "crashed",
  "panic",
  "aborted",
  "terminated",
  "cancelled",
  "canceled",
]);

type RawAgent = Record<string, unknown>;

type RawConfig = Record<string, unknown> & {
  agents?: {
    defaults?: Record<string, unknown>;
    list?: RawAgent[];
  };
  bindings?: Array<Record<string, unknown>>;
};

type RuntimeSessionRecord = {
  sessionKey: string;
  agentId: string;
  sessionId?: string;
  updatedAtMs?: number;
  lastHistoryAtMs?: number;
  sessionFile?: string;
  model?: string;
  totalTokens?: number;
  stateRaw?: string;
  active?: boolean;
};

type TaskMapEntry = {
  taskId: string;
  title: string;
  owner: string;
  status: "todo" | "in_progress" | "blocked" | "done";
  sessionKeys: string[];
};

type CronDutySnapshot = {
  available: boolean;
  scheduledIds: Set<string>;
};

type TimedCache<T> = {
  value?: T;
  expiresAt: number;
  inflight?: Promise<T>;
};

type LiveStatusListener = (snapshot: LiveStatusSnapshot) => void;

type LiveStatusStore = {
  snapshot: LiveStatusSnapshot | null;
  signature: string | null;
  version: number;
  listeners: Set<LiveStatusListener>;
  refreshPromise: Promise<LiveStatusSnapshot> | null;
  intervalHandle: ReturnType<typeof setInterval> | null;
};

const liveStatusStore: LiveStatusStore = {
  snapshot: null,
  signature: null,
  version: 0,
  listeners: new Set(),
  refreshPromise: null,
  intervalHandle: null,
};

const cronDutyCache = new Map<string, TimedCache<CronDutySnapshot>>();

function getOpenClawHomePath(): string {
  return process.env.OPENCLAW_HOME || path.join(os.homedir(), ".openclaw");
}

function getOpenClawPath(): string {
  return path.join(getOpenClawHomePath(), "openclaw.json");
}

function getTaskMapPath(): string {
  return path.join(process.cwd(), "data", "task-map.json");
}

function getCronJobsPath(): string {
  return path.join(getOpenClawHomePath(), "cron", "jobs.json");
}

async function readConfigFile(): Promise<RawConfig | null> {
  try {
    const raw = await readFile(getOpenClawPath(), "utf8");
    return JSON.parse(raw) as RawConfig;
  } catch {
    return null;
  }
}

function asArray(value: unknown): RawAgent[] {
  return Array.isArray(value) ? (value as RawAgent[]) : [];
}

function readString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function parseJsonText<T>(value: string | undefined): T | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

async function execFileCapture(
  file: string,
  args: string[],
  options: Parameters<typeof execFile>[2],
): Promise<{ stdout: string; stderr: string; error: Error | null }> {
  return new Promise((resolve) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      resolve({
        stdout: String(stdout),
        stderr: String(stderr),
        error,
      });
    });
  });
}

function quoteShellArg(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

async function execOpenClawCapture(args: string[]): Promise<{ stdout: string; stderr: string; error: Error | null }> {
  const shell = process.env.SHELL || "/bin/zsh";
  const command = `openclaw ${args.map(quoteShellArg).join(" ")}`;
  return execFileCapture(shell, ["-l", "-c", command], {
    timeout: 4000,
    maxBuffer: 4 * 1024 * 1024,
  });
}

async function readThroughCache<T>(cache: TimedCache<T>, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const now = Date.now();
  if (cache.value && cache.expiresAt > now) return cache.value;
  if (cache.inflight) return cache.inflight;

  cache.inflight = loader()
    .then((value) => {
      cache.value = value;
      cache.expiresAt = Date.now() + ttlMs;
      return value;
    })
    .finally(() => {
      cache.inflight = undefined;
    });

  return cache.inflight;
}

function readPlatforms(agent: RawAgent): PlatformBinding[] {
  const source = asArray(agent.platforms ?? agent.bindings ?? agent.channels);
  if (source.length === 0) {
    const single = readString(agent.platform as string, "");
    if (!single) return [];
    return [{ name: single, channel: single }];
  }
  return source.map((item, index) => {
    const name = readString(item.name, `Platform ${index + 1}`);
    const channel = readString(item.channel ?? item.type ?? item.id, name);
    return { name, channel };
  });
}

function readAgentList(config: RawConfig | null): RawAgent[] {
  if (!config) return [];
  if (Array.isArray(config.agents)) return config.agents;
  if (config.agents?.list && Array.isArray(config.agents.list)) return config.agents.list;
  return asArray(config.agents ?? config.bots ?? config.instances);
}

function bindingsForAgent(config: RawConfig | null, agentId: string): PlatformBinding[] {
  const bindings = Array.isArray(config?.bindings) ? config.bindings : [];
  return bindings
    .filter((binding) => readString(binding.agentId, "") === agentId)
    .map((binding) => {
      const match = (binding.match ?? {}) as Record<string, unknown>;
      const channel = readString(match.channel, "Unknown");
      const peer = (match.peer ?? {}) as Record<string, unknown>;
      const peerValue = readString(peer.id, readString(match.accountId, channel));
      return {
        name: channel,
        channel: peerValue ? `${channel}:${peerValue}` : channel,
      };
    });
}

async function countSkillsForWorkspace(workspacePath: string | null | undefined): Promise<number> {
  if (!workspacePath) return 0;
  try {
    const skillsDir = path.join(workspacePath, "skills");
    const entries = await readdir(skillsDir, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).length;
  } catch {
    return 0;
  }
}

function defaultWorkspacePath(): string {
  return path.join(getOpenClawHomePath(), "workspace");
}

async function buildBaseProfiles(config: RawConfig | null): Promise<BotProfileSummary[]> {
  if (!config) return [];
  const rawAgents = readAgentList(config);
  if (rawAgents.length === 0) return [];

  return Promise.all(
    rawAgents.map(async (agent, index) => {
      const agentId = readString(agent.id ?? agent.key, `agent-${index + 1}`);
      const platforms = bindingsForAgent(config, agentId);
      const inferredPlatforms = platforms.length > 0 ? platforms : readPlatforms(agent);
      const workspace = readString(agent.workspace, defaultWorkspacePath());
      const level = await countSkillsForWorkspace(workspace);
      return {
        id: agentId,
        displayName: readString(
          (agent.identity as { name?: string } | undefined)?.name ?? agent.name,
          `Agent ${index + 1}`,
        ),
        emoji: readString(agent.emoji, "🤖"),
        level,
        model: readString(
          agent.model ??
            (agent.llm as { model?: string } | undefined)?.model ??
            (agent.provider as { model?: string } | undefined)?.model,
          readString(
            (config.agents?.defaults?.model as { primary?: string } | undefined)?.primary ??
              (config.defaults as { model?: string } | undefined)?.model,
            "GPT 5.4",
          ),
        ),
        channel: inferredPlatforms[0]?.channel ?? "Unknown",
        platforms: inferredPlatforms,
        ...spriteSetForAgent(agentId),
      };
    }),
  );
}

function toBotProfileSummary(bot: BotProfileViewModel): BotProfileSummary {
  return {
    id: bot.id,
    displayName: bot.displayName,
    emoji: bot.emoji,
    level: bot.level,
    model: bot.model,
    channel: bot.channel,
    platforms: bot.platforms,
    overworldSprite: bot.overworldSprite,
    iconSprite: bot.iconSprite,
  };
}

function toBotRuntimeViewModel(bot: BotProfileViewModel): BotRuntimeViewModel {
  return {
    totalTokens: bot.totalTokens,
    sessionCount: bot.sessionCount,
    lastActive: bot.lastActive,
    state: bot.state,
    statusText: bot.statusText,
    activeSessions: bot.activeSessions,
    liveStateRaw: bot.liveStateRaw,
    dutyScheduled: bot.dutyScheduled,
    dutyText: bot.dutyText,
    currentTaskText: bot.currentTaskText,
    currentTaskSource: bot.currentTaskSource,
    lastSessionActivity: bot.lastSessionActivity,
  };
}

function mergeBotProfile(
  summary: BotProfileSummary,
  runtime: BotRuntimeViewModel,
): BotProfileViewModel {
  return {
    ...summary,
    ...runtime,
  };
}

function extractAgentIdFromSessionKey(sessionKey: string | undefined): string | undefined {
  const value = sessionKey?.trim();
  if (!value) return undefined;
  const match = /^agent:([^:]+):/i.exec(value);
  return match?.[1]?.trim();
}

function normalizeEpochMs(value: number): number {
  const absolute = Math.abs(value);
  if (absolute >= 1e14) return value / 1000;
  if (absolute > 0 && absolute < 1e12) return value * 1000;
  return value;
}

function parseTimestampValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return normalizeEpochMs(value);
  }
  if (typeof value === "string" && value.trim()) {
    if (/^\d+(\.\d+)?$/.test(value.trim())) {
      const numeric = Number(value.trim());
      if (Number.isFinite(numeric)) return normalizeEpochMs(numeric);
    }
    const parsed = Date.parse(value.trim());
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

function buildSessionFilePath(agentId: string | undefined, sessionId: string | undefined): string | undefined {
  if (!agentId || !sessionId) return undefined;
  return path.join(getOpenClawHomePath(), "agents", agentId, "sessions", `${sessionId}.jsonl`);
}

function readSessionState(item: Record<string, unknown>): string | undefined {
  const direct = readString(item.state ?? item.status ?? item.runState ?? item.lifecycleState, "");
  if (direct) return direct.toLowerCase();
  const acp = item.acp as Record<string, unknown> | undefined;
  const nested = readString(acp?.state, "");
  return nested ? nested.toLowerCase() : undefined;
}

function normalizeSessionRecord(
  item: Record<string, unknown>,
  fallbackAgentId?: string,
): RuntimeSessionRecord | null {
  const sessionKey = readString(item.key ?? item.sessionKey, "");
  const agentId = readString(item.agentId, extractAgentIdFromSessionKey(sessionKey) ?? fallbackAgentId ?? "");
  if (!sessionKey || !agentId) return null;

  const sessionId = readString(item.sessionId, "");
  const updatedAtMs =
    parseTimestampValue(item.updatedAt) ??
    parseTimestampValue(item.lastActivityAt) ??
    parseTimestampValue((item.acp as Record<string, unknown> | undefined)?.lastActivityAt);
  const sessionFile = readString(item.sessionFile, "") || buildSessionFilePath(agentId, sessionId);
  const totalTokens = readNumber(item.totalTokens);
  const model = readString(item.model, "");
  const stateRaw = readSessionState(item);
  const active =
    readBoolean(item.active) ??
    readBoolean(item.isActive) ??
    readBoolean((item.acp as Record<string, unknown> | undefined)?.active) ??
    readBoolean((item.acp as Record<string, unknown> | undefined)?.isActive);

  return {
    sessionKey,
    agentId,
    sessionId: sessionId || undefined,
    updatedAtMs,
    sessionFile: sessionFile || undefined,
    model: model || undefined,
    totalTokens,
    stateRaw,
    active,
  };
}

function extractSessionRecords(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
  }

  if (!parsed || typeof parsed !== "object") return [];
  const root = parsed as Record<string, unknown>;
  const nested = [root.sessions, root.items, root.records];
  for (const candidate of nested) {
    if (!Array.isArray(candidate)) continue;
    const records = candidate.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === "object"),
    );
    if (records.length > 0) return records;
  }

  return Object.entries(root).flatMap(([key, value]) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    return [{ key, ...(value as Record<string, unknown>) }];
  });
}

async function loadSessionsFromCli(configuredAgentIds: ReadonlySet<string>): Promise<RuntimeSessionRecord[]> {
  const collect = (parsed: { sessions?: Array<Record<string, unknown>> }) =>
    (parsed.sessions ?? [])
      .map((item) => normalizeSessionRecord(item))
      .filter((record): record is RuntimeSessionRecord => {
        if (!record) return false;
        return configuredAgentIds.size === 0 || configuredAgentIds.has(record.agentId);
      });
  const { stdout } = await execOpenClawCapture(["sessions", "--json"]);
  const parsed = parseJsonText<{ sessions?: Array<Record<string, unknown>> }>(stdout);
  return parsed ? collect(parsed) : [];
}

async function loadSessionsFromStores(configuredAgentIds: ReadonlySet<string>): Promise<RuntimeSessionRecord[]> {
  const agentsPath = path.join(getOpenClawHomePath(), "agents");
  try {
    const entries = await readdir(agentsPath, { withFileTypes: true });
    const agentDirs = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((agentId) => configuredAgentIds.size === 0 || configuredAgentIds.has(agentId));

    const output: RuntimeSessionRecord[] = [];
    for (const agentId of agentDirs) {
      const sessionsPath = path.join(agentsPath, agentId, "sessions", "sessions.json");
      try {
        const parsed = JSON.parse(await readFile(sessionsPath, "utf8")) as unknown;
        const records = extractSessionRecords(parsed);
        for (const record of records) {
          const normalized = normalizeSessionRecord(record, agentId);
          if (normalized) output.push(normalized);
        }
      } catch {
        continue;
      }
    }
    return output;
  } catch {
    return [];
  }
}

function mergeRuntimeSessions(
  primary: RuntimeSessionRecord[],
  secondary: RuntimeSessionRecord[],
): RuntimeSessionRecord[] {
  const merged = new Map<string, RuntimeSessionRecord>();

  const mergeOne = (record: RuntimeSessionRecord) => {
    const current = merged.get(record.sessionKey);
    if (!current) {
      merged.set(record.sessionKey, record);
      return;
    }
    merged.set(record.sessionKey, {
      ...current,
      ...record,
      sessionKey: record.sessionKey,
      agentId: record.agentId || current.agentId,
      sessionFile: record.sessionFile ?? current.sessionFile,
      updatedAtMs: Math.max(current.updatedAtMs ?? 0, record.updatedAtMs ?? 0) || undefined,
      lastHistoryAtMs: Math.max(current.lastHistoryAtMs ?? 0, record.lastHistoryAtMs ?? 0) || undefined,
      totalTokens: record.totalTokens ?? current.totalTokens,
      model: record.model ?? current.model,
      stateRaw: record.stateRaw ?? current.stateRaw,
      active: record.active ?? current.active,
    });
  };

  secondary.forEach(mergeOne);
  primary.forEach(mergeOne);
  return [...merged.values()];
}

function countLineFeeds(buffer: Uint8Array): number {
  let count = 0;
  for (const byte of buffer) {
    if (byte === 0x0a) count += 1;
  }
  return count;
}

async function readRecentHistoryChunk(sessionFile: string, targetLineCount: number): Promise<string> {
  const handle = await open(sessionFile, "r");
  try {
    const { size } = await handle.stat();
    if (size <= 0) return "";

    let position = size;
    let newlineCount = 0;
    const chunks: Buffer[] = [];

    while (position > 0 && newlineCount < targetLineCount) {
      const bytesToRead = Math.min(HISTORY_TAIL_CHUNK_BYTES, position);
      position -= bytesToRead;
      const buffer = Buffer.allocUnsafe(bytesToRead);
      const { bytesRead } = await handle.read(buffer, 0, bytesToRead, position);
      if (bytesRead <= 0) break;

      const chunk = bytesRead === bytesToRead ? buffer : buffer.subarray(0, bytesRead);
      chunks.push(chunk);
      newlineCount += countLineFeeds(chunk);
    }

    const raw = Buffer.concat(chunks.reverse()).toString("utf8");
    if (position <= 0) return raw;
    const firstLineBreak = raw.indexOf("\n");
    return firstLineBreak >= 0 ? raw.slice(firstLineBreak + 1) : raw;
  } finally {
    await handle.close();
  }
}

async function readLatestHistoryTimestamp(sessionFile: string | undefined): Promise<number | undefined> {
  if (!sessionFile) return undefined;
  try {
    const raw = await readRecentHistoryChunk(sessionFile, HISTORY_TAIL_TARGET_LINES);
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      try {
        const parsed = JSON.parse(lines[index] ?? "") as Record<string, unknown>;
        const timestamp =
          parseTimestampValue(parsed.timestamp) ??
          parseTimestampValue((parsed.message as Record<string, unknown> | undefined)?.timestamp);
        if (timestamp) return timestamp;
      } catch {
        continue;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function loadRuntimeSessions(configuredAgentIds: string[]): Promise<RuntimeSessionRecord[]> {
  const configuredSet = new Set(configuredAgentIds);
  const [cliSessions, storeSessions] = await Promise.all([
    loadSessionsFromCli(configuredSet),
    loadSessionsFromStores(configuredSet),
  ]);
  const merged = mergeRuntimeSessions(cliSessions, storeSessions);

  return Promise.all(
    merged.map(async (record) => ({
      ...record,
      lastHistoryAtMs:
        record.lastHistoryAtMs ??
        (record.updatedAtMs ? undefined : await readLatestHistoryTimestamp(record.sessionFile)),
    })),
  );
}

function isRuntimeSessionLive(record: RuntimeSessionRecord, now: number): boolean {
  if (typeof record.active === "boolean") return record.active;
  if (record.stateRaw) {
    if (LIVE_WAITING_STATES.has(record.stateRaw)) return true;
    if (LIVE_WORKING_STATES.has(record.stateRaw)) return true;
    if (LIVE_IDLE_STATES.has(record.stateRaw) || LIVE_OFFLINE_STATES.has(record.stateRaw)) return false;
  }
  const lastActivityAt = record.updatedAtMs ?? record.lastHistoryAtMs;
  if (!lastActivityAt) return false;
  return now - lastActivityAt <= ACTIVE_SESSION_WINDOW_MS;
}

function summarizeSessionState(records: RuntimeSessionRecord[], now: number): AgentState {
  const explicitStates = records.map((record) => record.stateRaw).filter((value): value is string => Boolean(value));
  if (explicitStates.some((state) => LIVE_WAITING_STATES.has(state))) return "waiting";
  if (
    explicitStates.some((state) => LIVE_WORKING_STATES.has(state)) ||
    records.some((record) => !record.stateRaw && isRuntimeSessionLive(record, now))
  ) {
    return "working";
  }
  if (explicitStates.some((state) => LIVE_OFFLINE_STATES.has(state))) return "offline";
  if (records.length > 0) return "idle";
  return "offline";
}

async function readTaskMap(): Promise<TaskMapEntry[]> {
  try {
    const raw = await readFile(getTaskMapPath(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { tasks?: unknown[] } | null)?.tasks)
        ? (parsed as { tasks: unknown[] }).tasks
        : [];
    return list.flatMap((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const record = item as Record<string, unknown>;
      const taskId = readString(record.taskId, "");
      const title = readString(record.title, "");
      const owner = readString(record.owner, "");
      const status = readString(record.status, "todo") as TaskMapEntry["status"];
      const sessionKeys = Array.isArray(record.sessionKeys)
        ? record.sessionKeys.flatMap((value) => (typeof value === "string" && value.trim() ? [value.trim()] : []))
        : [];
      if (!taskId || !title || !owner) return [];
      return [{
        taskId,
        title,
        owner,
        status: ["todo", "in_progress", "blocked", "done"].includes(status) ? status : "todo",
        sessionKeys,
      }];
    });
  } catch {
    return [];
  }
}

function extractCronJobs(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
  }
  if (!parsed || typeof parsed !== "object") return [];

  const root = parsed as Record<string, unknown>;
  const nested = [root.jobs, root.items, root.records];
  for (const candidate of nested) {
    if (!Array.isArray(candidate)) continue;
    const jobs = candidate.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === "object"),
    );
    if (jobs.length > 0) return jobs;
  }
  return [];
}

function resolveCronAgentId(job: Record<string, unknown>): string | undefined {
  const candidates = [
    readString(job.sessionTarget, ""),
    readString(job.ownerAgentId, ""),
    readString(job.agentId, ""),
    readString(job.owner, ""),
  ];
  return candidates.find((value) => value.length > 0);
}

async function loadCronDuty(agentIds: string[]): Promise<CronDutySnapshot> {
  const canonicalAgentIds = new Map(agentIds.map((agentId) => [agentId.trim().toLowerCase(), agentId] as const));
  const cacheKey = [...canonicalAgentIds.keys()].sort().join("|");
  const summarize = (parsed: unknown): CronDutySnapshot => {
    const scheduledIds = new Set<string>();

    for (const job of extractCronJobs(parsed)) {
      if (readBoolean(job.enabled) !== true) continue;
      const resolvedAgentId = resolveCronAgentId(job);
      if (!resolvedAgentId) continue;
      const canonicalAgentId = canonicalAgentIds.get(resolvedAgentId.trim().toLowerCase());
      if (canonicalAgentId) scheduledIds.add(canonicalAgentId);
    }

    return {
      available: true,
      scheduledIds,
    };
  };

  const cache = cronDutyCache.get(cacheKey) ?? {
    expiresAt: 0,
  };
  cronDutyCache.set(cacheKey, cache);

  return readThroughCache(cache, CRON_DUTY_CACHE_TTL_MS, async () => {
    const { stdout } = await execOpenClawCapture(["cron", "list", "--json"]);
    const parsedFromCli = parseJsonText(stdout);
    if (parsedFromCli) return summarize(parsedFromCli);

    try {
      const raw = await readFile(getCronJobsPath(), "utf8");
      const parsedFromFile = parseJsonText(raw);
      if (parsedFromFile) return summarize(parsedFromFile);
    } catch {
      // Fall through to unknown duty state.
    }

    return {
      available: false,
      scheduledIds: new Set<string>(),
    };
  });
}

function resolveCurrentTask(
  agentId: string,
  state: AgentState,
  records: RuntimeSessionRecord[],
  tasks: TaskMapEntry[],
  now: number,
): Pick<BotProfileViewModel, "currentTaskText" | "currentTaskSource"> {
  if (state !== "working" && state !== "waiting") {
    return {
      currentTaskText: "当前无实时任务",
      currentTaskSource: "none",
    };
  }

  const activeSessionKeys = records
    .filter((record) => isRuntimeSessionLive(record, now))
    .map((record) => record.sessionKey);
  const normalizedAgentId = agentId.trim().toLowerCase();
  const visibleTasks = tasks.filter((task) => task.status !== "done");
  const sessionMatched = visibleTasks.find((task) =>
    task.sessionKeys.some((sessionKey) => activeSessionKeys.includes(sessionKey)),
  );
  if (sessionMatched) {
    return {
      currentTaskText: sessionMatched.title,
      currentTaskSource: "task_map",
    };
  }

  const ownerTasks = visibleTasks.filter((task) => task.owner.trim().toLowerCase() === normalizedAgentId);
  if (activeSessionKeys.length > 0 && ownerTasks.length === 1) {
    return {
      currentTaskText: ownerTasks[0]?.title ?? "当前无实时任务",
      currentTaskSource: "owner_task",
    };
  }

  return {
    currentTaskText: "当前无实时任务",
    currentTaskSource: "none",
  };
}

function demoProfileSummaries(): BotProfileSummary[] {
  return buildDemoBots().map(toBotProfileSummary);
}

function demoRuntimeStatuses(): BotRuntimeViewModel[] {
  return buildDemoBots().map(toBotRuntimeViewModel);
}

function buildFallbackRuntimeStatus(): BotRuntimeViewModel {
  return {
    totalTokens: 0,
    sessionCount: 0,
    lastActive: null,
    state: "idle",
    statusText: "--",
    activeSessions: 0,
    liveStateRaw: undefined,
    dutyScheduled: null,
    dutyText: "--",
    currentTaskText: "当前无实时任务",
    currentTaskSource: "none",
    lastSessionActivity: null,
  };
}

async function buildBotRuntimeStatuses(baseProfiles: BotProfileSummary[]): Promise<BotRuntimeViewModel[]> {
  const [runtimeSessions, taskMap, cronDuty] = await Promise.all([
    loadRuntimeSessions(baseProfiles.map((profile) => profile.id)),
    readTaskMap(),
    loadCronDuty(baseProfiles.map((profile) => profile.id)),
  ]);

  const sessionsByAgent = new Map<string, RuntimeSessionRecord[]>();
  for (const record of runtimeSessions) {
    const bucket = sessionsByAgent.get(record.agentId) ?? [];
    bucket.push(record);
    sessionsByAgent.set(record.agentId, bucket);
  }

  const now = Date.now();
  return baseProfiles.map((profile) => {
    const records = sessionsByAgent.get(profile.id) ?? [];
    const state = summarizeSessionState(records, now);
    const activeSessions = records.filter((record) => isRuntimeSessionLive(record, now)).length;
    const liveStateRaw =
      records.find((record) => record.stateRaw && LIVE_WAITING_STATES.has(record.stateRaw))?.stateRaw ??
      records.find((record) => record.stateRaw && LIVE_WORKING_STATES.has(record.stateRaw))?.stateRaw ??
      records.find((record) => record.stateRaw)?.stateRaw;
    const lastSessionActivity = records.reduce((latest, record) => {
      const candidate = record.updatedAtMs ?? record.lastHistoryAtMs ?? 0;
      return Math.max(latest, candidate);
    }, 0);
    const totalTokens = records.reduce((sum, record) => sum + (record.totalTokens ?? 0), 0);
    const currentTask = resolveCurrentTask(profile.id, state, records, taskMap, now);
    const dutyScheduled = cronDuty.available ? cronDuty.scheduledIds.has(profile.id) : null;
    const dutyText = cronDuty.available ? (dutyScheduled ? "已排班" : "未排班") : "--";

    return {
      totalTokens,
      sessionCount: records.length,
      lastActive: lastSessionActivity || null,
      state,
      statusText: STATUS_TEXT[state],
      activeSessions,
      liveStateRaw,
      dutyScheduled,
      dutyText,
      currentTaskText: currentTask.currentTaskText,
      currentTaskSource: currentTask.currentTaskSource,
      lastSessionActivity: lastSessionActivity || null,
    };
  });
}

async function buildLiveBots(config: RawConfig | null): Promise<BotProfileViewModel[]> {
  const baseProfiles = await getBotProfileSummaries(config);
  if (!config || readAgentList(config).length === 0) {
    const demoStatuses = demoRuntimeStatuses();
    return baseProfiles.map((profile, index) =>
      mergeBotProfile(profile, demoStatuses[index] ?? buildFallbackRuntimeStatus()),
    );
  }

  const runtimeStatuses = await buildBotRuntimeStatuses(baseProfiles);
  return baseProfiles.map((profile, index) =>
    mergeBotProfile(profile, runtimeStatuses[index] ?? buildFallbackRuntimeStatus()),
  );
}

function toLiveStatusBots(bots: BotProfileViewModel[]): BotRuntimeStatusPayload[] {
  return bots.map((bot) => ({
    id: bot.id,
    ...toBotRuntimeViewModel(bot),
  }));
}

function snapshotSignature(
  bots: BotRuntimeStatusPayload[],
  officeAgents: OfficeAgentViewModel[],
): string {
  return JSON.stringify({ bots, officeAgents });
}

function broadcastLiveStatus(snapshot: LiveStatusSnapshot) {
  liveStatusStore.listeners.forEach((listener) => listener(snapshot));
}

async function computeLiveStatusSnapshot(): Promise<LiveStatusSnapshot> {
  const config = await readConfigFile();
  const bots = await buildLiveBots(config);
  const officeAgents = buildOfficeAgents(bots);
  const runtimeBots = toLiveStatusBots(bots);
  const checkedAt = Date.now();
  const signature = snapshotSignature(runtimeBots, officeAgents);

  if (liveStatusStore.signature === signature && liveStatusStore.snapshot) {
    const nextSnapshot = {
      ...liveStatusStore.snapshot,
      checkedAt,
    };
    liveStatusStore.snapshot = nextSnapshot;
    return nextSnapshot;
  }

  const nextSnapshot: LiveStatusSnapshot = {
    checkedAt,
    version: liveStatusStore.version + 1,
    bots: runtimeBots,
    officeAgents,
  };

  liveStatusStore.signature = signature;
  liveStatusStore.version = nextSnapshot.version;
  liveStatusStore.snapshot = nextSnapshot;
  broadcastLiveStatus(nextSnapshot);
  return nextSnapshot;
}

async function refreshLiveStatusSnapshot(): Promise<LiveStatusSnapshot> {
  if (liveStatusStore.refreshPromise) return liveStatusStore.refreshPromise;

  liveStatusStore.refreshPromise = computeLiveStatusSnapshot().finally(() => {
    liveStatusStore.refreshPromise = null;
  });

  return liveStatusStore.refreshPromise;
}

function ensureLiveStatusLoop() {
  if (liveStatusStore.intervalHandle) return;
  void refreshLiveStatusSnapshot();
  liveStatusStore.intervalHandle = setInterval(() => {
    void refreshLiveStatusSnapshot();
  }, LIVE_STATUS_REFRESH_INTERVAL_MS);
}

function stopLiveStatusLoopIfIdle() {
  if (liveStatusStore.listeners.size > 0 || !liveStatusStore.intervalHandle) return;
  clearInterval(liveStatusStore.intervalHandle);
  liveStatusStore.intervalHandle = null;
}

export function subscribeToLiveStatus(listener: LiveStatusListener): () => void {
  liveStatusStore.listeners.add(listener);
  ensureLiveStatusLoop();

  return () => {
    liveStatusStore.listeners.delete(listener);
    stopLiveStatusLoopIfIdle();
  };
}

export async function getLiveStatusSnapshot(): Promise<LiveStatusSnapshot> {
  const latestSnapshot = liveStatusStore.snapshot;
  const isFresh =
    latestSnapshot && Date.now() - latestSnapshot.checkedAt <= LIVE_STATUS_REFRESH_INTERVAL_MS;
  if (isFresh) return latestSnapshot;
  return refreshLiveStatusSnapshot();
}

async function normalizeLiveBots(config: RawConfig | null): Promise<BotProfileViewModel[]> {
  return buildLiveBots(config);
}

function normalizeGateway(config: Record<string, unknown> | null): GatewayStatusViewModel {
  if (!config) return buildGatewayStatus();
  const gateway = (config.gateway ?? {}) as { host?: string; port?: number; token?: string };
  const base = buildGatewayStatus();
  if (!gateway.host && !gateway.port) return base;
  return {
    ...base,
    label: gateway.host ? `Gateway ${gateway.host}:${gateway.port ?? 18789}` : `Gateway :${gateway.port ?? 18789}`,
  };
}

export async function getDashboardPayload(): Promise<DashboardPayload> {
  const config = await readConfigFile();
  const bots = await normalizeLiveBots(config);
  const officeAgents = buildOfficeAgents(bots);
  const gateway = normalizeGateway(config);
  const character: CharacterManifest = DEFAULT_CHARACTER;
  return {
    bots,
    officeAgents,
    gateway,
    character,
  };
}

export async function getBotProfileSummaries(config?: RawConfig | null): Promise<BotProfileSummary[]> {
  const resolvedConfig = config === undefined ? await readConfigFile() : config;
  const baseProfiles = await buildBaseProfiles(resolvedConfig);
  return baseProfiles.length > 0 ? baseProfiles : demoProfileSummaries();
}

export async function getBotRuntimeStatuses(
  config?: RawConfig | null,
  baseProfiles?: BotProfileSummary[],
): Promise<BotRuntimeStatusPayload[]> {
  if (config === undefined && baseProfiles === undefined) {
    return (await getLiveStatusSnapshot()).bots;
  }

  const resolvedConfig = config === undefined ? await readConfigFile() : config;
  const profiles = baseProfiles ?? (await getBotProfileSummaries(resolvedConfig));
  if (profiles.length === 0) return [];
  if (!resolvedConfig || readAgentList(resolvedConfig).length === 0) {
    const demoStatuses = demoRuntimeStatuses();
    return profiles.map((profile, index) => ({
      id: profile.id,
      ...(demoStatuses[index] ?? buildFallbackRuntimeStatus()),
    }));
  }

  const runtimeStatuses = await buildBotRuntimeStatuses(profiles);
  return profiles.map((profile, index) => ({
    id: profile.id,
    ...(runtimeStatuses[index] ?? buildFallbackRuntimeStatus()),
  }));
}

export async function getBotProfiles(): Promise<BotProfileViewModel[]> {
  const config = await readConfigFile();
  return normalizeLiveBots(config);
}

export async function getOfficeAgents(): Promise<OfficeAgentViewModel[]> {
  return (await getLiveStatusSnapshot()).officeAgents;
}

export async function getGateway(): Promise<GatewayStatusViewModel> {
  const config = await readConfigFile();
  return normalizeGateway(config);
}

export async function getCharacterManifest(): Promise<CharacterManifest> {
  return DEFAULT_CHARACTER;
}
