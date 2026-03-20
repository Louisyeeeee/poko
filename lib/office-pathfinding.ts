import type { AgentState, OfficeLayout, OfficeNavigation, OfficeNavigationZone } from "@/lib/types";

type Tile = [number, number];
type ZoneArea = Exclude<OfficeNavigationZone, "waiting">;
type DoorLookup = {
  waiting: Map<string, string[]>;
  zones: Record<ZoneArea, Map<string, string[]>>;
};

function tileKey(tile: Tile): string {
  return `${tile[0]},${tile[1]}`;
}

function parseTileKey(value: string): Tile {
  const [x, y] = value.split(",").map(Number);
  return [x, y];
}

function nodeKey(area: OfficeNavigationZone, tile: Tile): string {
  return `${area}:${tileKey(tile)}`;
}

function parseNodeKey(value: string): { area: OfficeNavigationZone; tile: Tile } {
  const [area, coords] = value.split(":");
  return {
    area: area as OfficeNavigationZone,
    tile: parseTileKey(coords ?? "0,0"),
  };
}

function manhattan(a: Tile, b: Tile): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

function pointFromPool(index: number, pool: Tile[]): Tile {
  return pool[index % pool.length] ?? [0, 0];
}

function tileInPool(tile: Tile | null | undefined, pool: Tile[]): tile is Tile {
  if (!tile) return false;
  return pool.some(([x, y]) => x === tile[0] && y === tile[1]);
}

function areaForState(state: AgentState): OfficeNavigationZone {
  return state;
}

function areaSets(navigation: OfficeNavigation): Record<OfficeNavigationZone, Set<string>> {
  return {
    waiting: new Set(navigation.waitingTiles.map(tileKey)),
    working: new Set(navigation.zoneTiles.working.map(tileKey)),
    idle: new Set(navigation.zoneTiles.idle.map(tileKey)),
    offline: new Set(navigation.zoneTiles.offline.map(tileKey)),
  };
}

function buildDoorLookup(navigation: OfficeNavigation): DoorLookup {
  const waiting = new Map<string, string[]>();
  const zones: Record<ZoneArea, Map<string, string[]>> = {
    working: new Map(),
    idle: new Map(),
    offline: new Map(),
  };

  navigation.doors.forEach((door) => {
    door.waitingTiles.forEach((tile) => {
      const key = tileKey(tile);
      const list = waiting.get(key) ?? [];
      list.push(door.id);
      waiting.set(key, list);
    });

    door.zoneTiles.forEach((tile) => {
      const key = tileKey(tile);
      const list = zones[door.zone].get(key) ?? [];
      list.push(door.id);
      zones[door.zone].set(key, list);
    });
  });

  return {
    waiting,
    zones,
  };
}

function chooseStartArea(
  tile: Tile,
  sets: Record<OfficeNavigationZone, Set<string>>,
  preferredArea?: OfficeNavigationZone | null,
): OfficeNavigationZone {
  const key = tileKey(tile);
  if (preferredArea && sets[preferredArea].has(key)) return preferredArea;
  if (sets.working.has(key)) return "working";
  if (sets.idle.has(key)) return "idle";
  if (sets.offline.has(key)) return "offline";
  return "waiting";
}

function nearestTile(tile: Tile, tiles: Tile[]): Tile | null {
  if (tiles.length === 0) return null;
  return [...tiles].sort((a, b) => manhattan(tile, a) - manhattan(tile, b))[0] ?? null;
}

function neighborNodes(
  node: string,
  navigation: OfficeNavigation,
  sets: Record<OfficeNavigationZone, Set<string>>,
  doors: DoorLookup,
): string[] {
  const { area, tile } = parseNodeKey(node);
  const output = new Set<string>();
  const candidates: Tile[] = [
    [tile[0] + 1, tile[1]],
    [tile[0] - 1, tile[1]],
    [tile[0], tile[1] + 1],
    [tile[0], tile[1] - 1],
  ];

  candidates.forEach((candidate) => {
    if (sets[area].has(tileKey(candidate))) output.add(nodeKey(area, candidate));
  });

  if (area === "waiting") {
    const doorIds = doors.waiting.get(tileKey(tile)) ?? [];
    doorIds.forEach((doorId) => {
      const door = navigation.doors.find((item) => item.id === doorId);
      if (!door) return;
      door.zoneTiles.forEach((zoneTile) => output.add(nodeKey(door.zone, zoneTile)));
    });
  } else {
    const doorIds = doors.zones[area].get(tileKey(tile)) ?? [];
    doorIds.forEach((doorId) => {
      const door = navigation.doors.find((item) => item.id === doorId);
      if (!door) return;
      door.waitingTiles.forEach((waitingTile) => output.add(nodeKey("waiting", waitingTile)));
    });
  }

  return [...output];
}

function bfsPath(
  startNode: string,
  goalNodes: Set<string>,
  navigation: OfficeNavigation,
  sets: Record<OfficeNavigationZone, Set<string>>,
  doors: DoorLookup,
): string[] | null {
  const queue = [startNode];
  const visited = new Set(queue);
  const previous = new Map<string, string | null>([[startNode, null]]);

  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (goalNodes.has(current)) {
      const path: string[] = [];
      let cursor: string | null = current;
      while (cursor) {
        path.unshift(cursor);
        cursor = previous.get(cursor) ?? null;
      }
      return path;
    }

    neighborNodes(current, navigation, sets, doors).forEach((next) => {
      if (visited.has(next)) return;
      visited.add(next);
      previous.set(next, current);
      queue.push(next);
    });
  }

  return null;
}

function collapseNodePath(path: string[]): Tile[] {
  const output: Tile[] = [];
  path.forEach((node) => {
    const tile = parseNodeKey(node).tile;
    const last = output[output.length - 1];
    if (!last || last[0] !== tile[0] || last[1] !== tile[1]) output.push(tile);
  });
  return output;
}

export function buildAgentRoute(
  layout: OfficeLayout,
  startTile: Tile,
  state: AgentState,
  index: number,
  currentArea?: OfficeNavigationZone | null,
  explicitDestination?: Tile | null,
): {
  destination: Tile;
  destinationArea: OfficeNavigationZone;
  path: Tile[];
  startArea: OfficeNavigationZone;
} {
  const navigation = layout.navigation;
  const destinationArea = areaForState(state);
  if (!navigation) {
    const pool = layout.zones[destinationArea] ?? layout.spawnPoints;
    const destination = tileInPool(explicitDestination, pool) ? explicitDestination : pointFromPool(index, pool);
    return {
      destination,
      destinationArea,
      path: [destination],
      startArea: destinationArea,
    };
  }

  const sets = areaSets(navigation);
  const doors = buildDoorLookup(navigation);
  const startArea = chooseStartArea(startTile, sets, currentArea);
  const destinationPool =
    destinationArea === "waiting" ? navigation.waitingTiles : navigation.zoneTiles[destinationArea];
  const destinationCandidates = destinationPool.length > 0 ? destinationPool : layout.spawnPoints;
  const destination = tileInPool(explicitDestination, destinationCandidates)
    ? explicitDestination
    : pointFromPool(index, destinationCandidates);

  const startKey = tileKey(startTile);
  const resolvedStartTile = sets[startArea].has(startKey) ? startTile : nearestTile(startTile, [...sets[startArea]].map(parseTileKey));
  const safeStartTile = resolvedStartTile ?? destination;
  const startNode = nodeKey(startArea, safeStartTile);
  const goalNodes = new Set([nodeKey(destinationArea, destination)]);
  const directPath = bfsPath(startNode, goalNodes, navigation, sets, doors);

  if (directPath) {
    return {
      destination,
      destinationArea,
      startArea,
      path: collapseNodePath(directPath),
    };
  }

  const waitingGoalNodes = new Set(navigation.waitingTiles.map((tile) => nodeKey("waiting", tile)));
  const waitingFallbackPath = bfsPath(startNode, waitingGoalNodes, navigation, sets, doors);

  return {
    destination,
    destinationArea,
    startArea,
    path: waitingFallbackPath ? collapseNodePath(waitingFallbackPath) : [safeStartTile],
  };
}
