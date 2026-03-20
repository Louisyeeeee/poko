export type AgentState = "working" | "waiting" | "idle" | "offline";

export type OfficeZone = string;

export type OfficeStateTarget =
  | {
      kind: "zone";
      zone: OfficeZone;
    }
  | {
      kind: "offlinePoints";
      fallbackZone?: OfficeZone;
    };

export type OfficeNavigationZone = AgentState;

export interface OfficeDoor {
  id: string;
  zone: Exclude<OfficeNavigationZone, "waiting">;
  waitingTiles: [number, number][];
  zoneTiles: [number, number][];
  center: [number, number];
}

export interface OfficeNavigation {
  waitingTiles: [number, number][];
  zoneTiles: Record<Exclude<OfficeNavigationZone, "waiting">, [number, number][]>;
  doors: OfficeDoor[];
}

export interface ScreenFrameConfig {
  shell: {
    width: number;
    height: number;
  };
  topScreen: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  };
  bottomScreen: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  };
}

export interface ScreenPlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface OfficeFurniture {
  type: "desk" | "server" | "sofa" | "table";
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface OfficeLayout {
  tileSize: number;
  cols: number;
  rows: number;
  backgroundImageSrc?: string;
  navigationMaskSrc?: string;
  blocked: [number, number][];
  furniture: OfficeFurniture[];
  zones: Record<string, [number, number][]>;
  stateTargets: Record<AgentState, OfficeStateTarget>;
  spawnPoints: [number, number][];
  offlinePoints: [number, number][];
  patrolPoints: [number, number][];
  seatPoints: [number, number][];
  navigation?: OfficeNavigation;
}

export interface CharacterManifest {
  id: string;
  name: string;
  spritePath: string;
  frameWidth: number;
  frameHeight: number;
  directions: {
    down: number;
    left: number;
    right: number;
    up: number;
  };
  walkFrames: [number, number, number, number];
  idleFrame: number;
  scale: number;
  anchorY: number;
}

export interface IconSpriteManifest {
  src: string;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  frameDurationMs: number;
}

export interface PlatformBinding {
  name: string;
  channel: string;
}

export interface BotProfileSummary {
  id: string;
  displayName: string;
  emoji: string;
  level: number;
  model: string;
  channel: string;
  platforms: PlatformBinding[];
  overworldSprite?: CharacterManifest;
  iconSprite?: IconSpriteManifest;
}

export interface BotRuntimeViewModel {
  totalTokens: number;
  sessionCount: number;
  lastActive: number | null;
  state: AgentState;
  statusText: string;
  activeSessions: number;
  liveStateRaw?: string;
  dutyScheduled: boolean | null;
  dutyText: string;
  currentTaskText: string;
  currentTaskSource: "task_map" | "owner_task" | "none";
  lastSessionActivity?: number | null;
}

export interface BotRuntimeStatusPayload extends BotRuntimeViewModel {
  id: string;
}

export interface BotProfileViewModel extends BotProfileSummary, BotRuntimeViewModel {}

export interface OfficeAgentViewModel {
  id: string;
  displayName: string;
  state: AgentState;
  statusText: string;
  totalTokens: number;
  sessionCount: number;
  model: string;
  overworldSprite?: CharacterManifest;
}

export interface GatewayStatusViewModel {
  healthy: boolean;
  status: "healthy" | "degraded" | "down";
  responseMs: number | null;
  checkedAt: number;
  label: string;
}

export interface DashboardPayload {
  bots: BotProfileViewModel[];
  officeAgents: OfficeAgentViewModel[];
  gateway: GatewayStatusViewModel;
  character: CharacterManifest;
}

export interface LiveStatusSnapshot {
  checkedAt: number;
  version: number;
  bots: BotRuntimeStatusPayload[];
  officeAgents: OfficeAgentViewModel[];
}
