export type AgentState = "working" | "waiting" | "idle" | "offline";

export type OfficeZone = "work" | "rest" | "path" | "focus" | "idle";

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
  blocked: [number, number][];
  furniture: OfficeFurniture[];
  zones: Record<OfficeZone, [number, number][]>;
  spawnPoints: [number, number][];
  offlinePoints: [number, number][];
  patrolPoints: [number, number][];
  seatPoints: [number, number][];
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

export interface PlatformBinding {
  name: string;
  channel: string;
}

export interface BotProfileViewModel {
  id: string;
  displayName: string;
  emoji: string;
  level: number;
  model: string;
  channel: string;
  platforms: PlatformBinding[];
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

export interface OfficeAgentViewModel {
  id: string;
  displayName: string;
  state: AgentState;
  statusText: string;
  targetZone: OfficeZone;
  totalTokens: number;
  sessionCount: number;
  model: string;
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
