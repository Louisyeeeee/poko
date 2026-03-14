type TextAlign = "left" | "center" | "right";

type TextSlot = {
  x: number;
  y: number;
  width: number;
  height: number;
  align: TextAlign;
};

export const BOT_INFO_CANVAS = {
  width: 512,
  height: 384,
} as const;

export const BOT_INFO_LAYOUT = {
  background: {
    src: "/assets/ui/bot-info-green.png",
  },
  iconSprite: {
    src: "/assets/sprites/pikachu-icon.png",
    x: 330,
    y: 124,
    width: 162,
    height: 162,
    frameWidth: 64,
    frameHeight: 64,
    frameCount: 2,
    frameDurationMs: 420,
  },
  name: {
    x: 371,
    y: 65,
    width: 120,
    height: 22,
    align: "left" as TextAlign,
  },
  level: {
    x: 371,
    y: 96,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  statusLabel: {
    x: 408,
    y: 323,
    width: 40,
    height: 22,
    align: "right" as TextAlign,
  },
  statusValue: {
    x: 348,
    y: 357,
    width: 100,
    height: 22,
    align: "right" as TextAlign,
  },
  statusIcon: {
    x: 458,
    y: 296,
    width: 48,
    height: 48,
    align: "left" as TextAlign,
  },
  idLabel: {
    x: 32,
    y: 80,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  idValue: {
    x: 147,
    y: 80,
    width: 120,
    height: 22,
    align: "left" as TextAlign,
  },
  modelLabel: {
    x: 32,
    y: 112,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  modelValue: {
    x: 147,
    y: 112,
    width: 120,
    height: 22,
    align: "left" as TextAlign,
  },
  channelLabel: {
    x: 32,
    y: 143,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  channelValue: {
    x: 147,
    y: 143,
    width: 120,
    height: 22,
    align: "left" as TextAlign,
  },
  tokenLabel: {
    x: 32,
    y: 175,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  tokenValue: {
    x: 147,
    y: 175,
    width: 120,
    height: 22,
    align: "left" as TextAlign,
  },
  dutyLabel: {
    x: 32,
    y: 207,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  dutyValue: {
    x: 147,
    y: 207,
    width: 120,
    height: 22,
    align: "left" as TextAlign,
  },
  taskLabel: {
    x: 32,
    y: 288,
    width: 100,
    height: 22,
    align: "left" as TextAlign,
  },
  taskLine1: {
    x: 32,
    y: 319,
    width: 235,
    height: 22,
    align: "left" as TextAlign,
  },
  taskLine2: {
    x: 32,
    y: 354,
    width: 235,
    height: 22,
    align: "left" as TextAlign,
  },
} satisfies Record<string, TextSlot | { src: string } | { src: string; x: number; y: number; width: number; height: number; frameWidth: number; frameHeight: number; frameCount: number; frameDurationMs: number }>;

export type BotInfoTextSlot = TextSlot;
