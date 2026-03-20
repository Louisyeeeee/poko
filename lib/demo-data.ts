import type {
  AgentState,
  BotProfileViewModel,
  CharacterManifest,
  GatewayStatusViewModel,
  IconSpriteManifest,
  OfficeAgentViewModel,
} from "@/lib/types";

const MODELS = ["GPT 5.4", "o3-pro", "GPT 4.1", "gpt-4o-mini"];
const CHANNELS = ["Discord", "Feishu", "Telegram", "Slack"];
const STATUS_TEXT: Record<AgentState, string> = {
  working: "工作中",
  waiting: "等待中",
  idle: "空闲",
  offline: "离线",
};

export const DEFAULT_CHARACTER: CharacterManifest = {
  id: "pikachu-demo",
  name: "Demo Pikachu",
  spritePath: "/assets/sprites/pikachu-overworld.png",
  frameWidth: 64,
  frameHeight: 64,
  directions: {
    down: 0,
    left: 1,
    right: 2,
    up: 3,
  },
  walkFrames: [0, 1, 2, 1],
  idleFrame: 0,
  scale: 0.42,
  anchorY: 0.9,
};

export const DEFAULT_ICON_SPRITE: IconSpriteManifest = {
  src: "/assets/sprites/pikachu-icon.png",
  frameWidth: 64,
  frameHeight: 64,
  frameCount: 2,
  frameDurationMs: 420,
};

const CHARMANDER_CHARACTER: CharacterManifest = {
  ...DEFAULT_CHARACTER,
  id: "charmander-overworld",
  name: "Charmander",
  spritePath: "/assets/sprites/CHARMANDER-overworld.png",
};

const EISCUE_CHARACTER: CharacterManifest = {
  ...DEFAULT_CHARACTER,
  id: "eiscue-overworld",
  name: "Eiscue",
  spritePath: "/assets/sprites/EISCUE-overworld.png",
};

const CHARMANDER_ICON_SPRITE: IconSpriteManifest = {
  ...DEFAULT_ICON_SPRITE,
  src: "/assets/sprites/CHARMANDER -icon.png",
};

const EISCUE_ICON_SPRITE: IconSpriteManifest = {
  ...DEFAULT_ICON_SPRITE,
  src: "/assets/sprites/EISCUE-icon.png",
};

export function spriteSetForAgent(agentId: string): {
  overworldSprite: CharacterManifest;
  iconSprite: IconSpriteManifest;
} {
  switch (agentId) {
    case "fireplace-business":
      return {
        overworldSprite: CHARMANDER_CHARACTER,
        iconSprite: CHARMANDER_ICON_SPRITE,
      };
    case "amazon-business":
      return {
        overworldSprite: EISCUE_CHARACTER,
        iconSprite: EISCUE_ICON_SPRITE,
      };
    default:
      return {
        overworldSprite: DEFAULT_CHARACTER,
        iconSprite: DEFAULT_ICON_SPRITE,
      };
  }
}

function seeded(index: number, salt: number): number {
  return Math.abs(Math.sin(index * 100.13 + salt * 91.7));
}

function stateFor(index: number): AgentState {
  const mod = Math.floor((Date.now() / 8000 + index * 1.7) % 7);
  if (mod === 0) return "offline";
  if (mod === 1 || mod === 2) return "idle";
  if (mod === 3 || mod === 4) return "waiting";
  return "working";
}

export function buildDemoBots(count = 4): BotProfileViewModel[] {
  return Array.from({ length: count }, (_, index) => {
    const state = stateFor(index);
    const totalTokens = 350000 + Math.round(seeded(index, 4) * 9200000);
    const sessionCount = 1 + Math.floor(seeded(index, 7) * 7);
    const channel = CHANNELS[index % CHANNELS.length];
    return {
      id: `agent-${index + 1}`,
      displayName: ["Main", "Builder", "Watcher", "Ops"][index] ?? `Agent ${index + 1}`,
      emoji: ["⚡", "🛠", "👀", "🛰"][index] ?? "🤖",
      level: 0,
      model: MODELS[index % MODELS.length],
      channel,
      platforms: [{ name: channel, channel }],
      totalTokens,
      sessionCount,
      lastActive: Date.now() - Math.round(seeded(index, 9) * 1000 * 60 * 90),
      state,
      statusText: STATUS_TEXT[state],
      activeSessions: state === "working" ? 1 : 0,
      liveStateRaw: state,
      dutyScheduled: null,
      dutyText: "--",
      currentTaskText: "当前无实时任务",
      currentTaskSource: "none",
      lastSessionActivity: Date.now() - Math.round(seeded(index, 10) * 1000 * 60 * 45),
      ...spriteSetForAgent(`agent-${index + 1}`),
    };
  });
}

export function buildOfficeAgents(bots: BotProfileViewModel[]): OfficeAgentViewModel[] {
  return bots.map((bot) => ({
    id: bot.id,
    displayName: bot.displayName,
    state: bot.state,
    statusText: bot.statusText,
    totalTokens: bot.totalTokens,
    sessionCount: bot.sessionCount,
    model: bot.model,
    overworldSprite: bot.overworldSprite,
  }));
}

export function buildGatewayStatus(): GatewayStatusViewModel {
  const cycle = Math.floor(Date.now() / 12000) % 8;
  const status = cycle === 0 ? "down" : cycle < 3 ? "degraded" : "healthy";
  return {
    healthy: status === "healthy",
    status,
    responseMs: status === "down" ? null : status === "degraded" ? 1280 : 212,
    checkedAt: Date.now(),
    label: status === "healthy" ? "Gateway stable" : status === "degraded" ? "Gateway warming" : "Gateway offline",
  };
}
