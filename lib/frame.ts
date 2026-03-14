import type { ScreenFrameConfig, ScreenPlacement } from "@/lib/types";

export const SCREEN_FRAME: ScreenFrameConfig = {
  shell: {
    width: 805,
    height: 875,
  },
  topScreen: {
    x: 29,
    y: 47,
    width: 748,
    height: 345,
    radius: 28,
  },
  bottomScreen: {
    x: 183,
    y: 492,
    width: 439,
    height: 326,
    radius: 8,
  },
};

const SCREEN_INSET = {
  top: {
    x: 16,
    y: 14,
    width: 32,
    height: 24,
    radius: 18,
  },
  bottom: {
    x: 12,
    y: 12,
    width: 24,
    height: 24,
    radius: 10,
  },
} as const;

export function getScreenPlacement(screen: keyof typeof SCREEN_INSET): ScreenPlacement {
  const source = screen === "top" ? SCREEN_FRAME.topScreen : SCREEN_FRAME.bottomScreen;
  const inset = SCREEN_INSET[screen];
  return {
    x: source.x + inset.x,
    y: source.y + inset.y,
    width: source.width - inset.width,
    height: source.height - inset.height,
    radius: inset.radius,
  };
}
