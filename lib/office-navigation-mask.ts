import type { OfficeDoor, OfficeLayout, OfficeNavigation, OfficeNavigationZone } from "@/lib/types";

const MASK_PIXEL_THRESHOLD = 16;

const MASK_COLORS = {
  waiting: [0, 122, 255, 255],
  working: [33, 213, 36, 255],
  idle: [255, 204, 0, 255],
  offline: [255, 0, 0, 255],
  door: [0, 0, 0, 255],
} as const;

type PixelKind = OfficeNavigationZone | "door" | "transparent" | "unknown";

export type ImageDataLike = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
};

function pointKey(x: number, y: number): string {
  return `${x},${y}`;
}

function parsePointKey(value: string): [number, number] {
  const [x, y] = value.split(",").map(Number);
  return [x, y];
}

function detectPixelKind(r: number, g: number, b: number, a: number): PixelKind {
  if (a === 0) return "transparent";
  if (r === MASK_COLORS.waiting[0] && g === MASK_COLORS.waiting[1] && b === MASK_COLORS.waiting[2] && a === 255) {
    return "waiting";
  }
  if (r === MASK_COLORS.working[0] && g === MASK_COLORS.working[1] && b === MASK_COLORS.working[2] && a === 255) {
    return "working";
  }
  if (r === MASK_COLORS.idle[0] && g === MASK_COLORS.idle[1] && b === MASK_COLORS.idle[2] && a === 255) {
    return "idle";
  }
  if (r === MASK_COLORS.offline[0] && g === MASK_COLORS.offline[1] && b === MASK_COLORS.offline[2] && a === 255) {
    return "offline";
  }
  if (r === 0 && g === 0 && b === 0 && a === 255) return "door";
  return "unknown";
}

export function parseNavigationMask(layout: OfficeLayout, image: ImageDataLike): OfficeNavigation {
  const expectedWidth = layout.cols * layout.tileSize;
  const expectedHeight = layout.rows * layout.tileSize;
  if (image.width !== expectedWidth || image.height !== expectedHeight) {
    throw new Error(`Navigation mask size ${image.width}x${image.height} does not match layout ${expectedWidth}x${expectedHeight}.`);
  }

  const tileCounts = Array.from({ length: layout.rows * layout.cols }, () => ({
    waiting: 0,
    working: 0,
    idle: 0,
    offline: 0,
  }));
  const pixelKinds = new Array<PixelKind>(image.width * image.height).fill("transparent");

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const index = (y * image.width + x) * 4;
      const kind = detectPixelKind(
        image.data[index] ?? 0,
        image.data[index + 1] ?? 0,
        image.data[index + 2] ?? 0,
        image.data[index + 3] ?? 0,
      );
      pixelKinds[y * image.width + x] = kind;

      if (kind !== "waiting" && kind !== "working" && kind !== "idle" && kind !== "offline") continue;
      const tileX = Math.floor(x / layout.tileSize);
      const tileY = Math.floor(y / layout.tileSize);
      tileCounts[tileY * layout.cols + tileX][kind] += 1;
    }
  }

  const navigation: OfficeNavigation = {
    waitingTiles: [],
    zoneTiles: {
      working: [],
      idle: [],
      offline: [],
    },
    doors: [],
  };

  for (let tileY = 0; tileY < layout.rows; tileY += 1) {
    for (let tileX = 0; tileX < layout.cols; tileX += 1) {
      const counts = tileCounts[tileY * layout.cols + tileX];
      if (counts.waiting >= MASK_PIXEL_THRESHOLD) navigation.waitingTiles.push([tileX, tileY]);
      if (counts.working >= MASK_PIXEL_THRESHOLD) navigation.zoneTiles.working.push([tileX, tileY]);
      if (counts.idle >= MASK_PIXEL_THRESHOLD) navigation.zoneTiles.idle.push([tileX, tileY]);
      if (counts.offline >= MASK_PIXEL_THRESHOLD) navigation.zoneTiles.offline.push([tileX, tileY]);
    }
  }

  const seen = new Uint8Array(image.width * image.height);
  const neighbors: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let startY = 0; startY < image.height; startY += 1) {
    for (let startX = 0; startX < image.width; startX += 1) {
      const startIndex = startY * image.width + startX;
      if (seen[startIndex] || pixelKinds[startIndex] !== "door") continue;

      const stack: Array<[number, number]> = [[startX, startY]];
      seen[startIndex] = 1;
      let minX = startX;
      let minY = startY;
      let maxX = startX;
      let maxY = startY;
      const adjacentWaitingTiles = new Set<string>();
      const adjacentZoneTiles = {
        working: new Set<string>(),
        idle: new Set<string>(),
        offline: new Set<string>(),
      };
      const zoneTouches = {
        working: 0,
        idle: 0,
        offline: 0,
      };

      while (stack.length > 0) {
        const [x, y] = stack.pop() as [number, number];
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);

        for (const [dx, dy] of neighbors) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) continue;
          const neighborIndex = ny * image.width + nx;
          const kind = pixelKinds[neighborIndex];
          if (kind === "door") {
            if (!seen[neighborIndex]) {
              seen[neighborIndex] = 1;
              stack.push([nx, ny]);
            }
            continue;
          }

          if (kind === "waiting") {
            adjacentWaitingTiles.add(pointKey(Math.floor(nx / layout.tileSize), Math.floor(ny / layout.tileSize)));
            continue;
          }

          if (kind === "working" || kind === "idle" || kind === "offline") {
            zoneTouches[kind] += 1;
            adjacentZoneTiles[kind].add(pointKey(Math.floor(nx / layout.tileSize), Math.floor(ny / layout.tileSize)));
          }
        }
      }

      const zone = (Object.entries(zoneTouches)
        .sort((a, b) => b[1] - a[1])
        .find(([, count]) => count > 0)?.[0] ?? null) as Exclude<OfficeNavigationZone, "waiting"> | null;

      if (!zone || adjacentWaitingTiles.size === 0 || adjacentZoneTiles[zone].size === 0) continue;

      const door: OfficeDoor = {
        id: `door-${navigation.doors.length + 1}`,
        zone,
        waitingTiles: [...adjacentWaitingTiles].map(parsePointKey),
        zoneTiles: [...adjacentZoneTiles[zone]].map(parsePointKey),
        center: [
          Math.floor(((minX + maxX) / 2) / layout.tileSize),
          Math.floor(((minY + maxY) / 2) / layout.tileSize),
        ],
      };
      navigation.doors.push(door);
    }
  }

  return navigation;
}

export function applyNavigationToLayout(layout: OfficeLayout, navigation: OfficeNavigation): OfficeLayout {
  return {
    ...layout,
    zones: {
      ...layout.zones,
      waiting: navigation.waitingTiles,
      working: navigation.zoneTiles.working,
      idle: navigation.zoneTiles.idle,
      offline: navigation.zoneTiles.offline,
    },
    stateTargets: {
      ...layout.stateTargets,
      waiting: { kind: "zone", zone: "waiting" },
      working: { kind: "zone", zone: "working" },
      idle: { kind: "zone", zone: "idle" },
      offline: { kind: "zone", zone: "offline" },
    },
    offlinePoints: navigation.zoneTiles.offline,
    patrolPoints: navigation.waitingTiles,
    navigation,
  };
}
