"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { buildAgentRoute } from "@/lib/office-pathfinding";
import { applyNavigationToLayout, parseNavigationMask } from "@/lib/office-navigation-mask";
import { useLiveStatusSnapshot } from "@/lib/live-status-client";
import type {
  AgentState,
  CharacterManifest,
  GatewayStatusViewModel,
  OfficeNavigationZone,
  OfficeAgentViewModel,
  OfficeLayout,
} from "@/lib/types";

type Entity = {
  id: string;
  state: AgentState;
  x: number;
  y: number;
  route: [number, number][];
  routeKey: string;
  destinationTile: [number, number];
  destinationArea: OfficeNavigationZone;
  area: OfficeNavigationZone | null;
  direction: keyof CharacterManifest["directions"];
  frameIndex: number;
  lastFrameSwap: number;
  idleUntil: number;
  roamStep: number;
};

const ROAM_PAUSE_MIN_MS = 800;
const ROAM_PAUSE_MAX_MS = 1600;

async function loadImageElement(path: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = path;
  await image.decode();
  return image;
}

async function loadTransparentSprite(path: string): Promise<HTMLCanvasElement> {
  const image = await loadImageElement(path);

  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas context unavailable");

  context.drawImage(image, 0, 0);
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < imageData.data.length; index += 4) {
    const r = imageData.data[index];
    const g = imageData.data[index + 1];
    const b = imageData.data[index + 2];
    if (r < 20 && g < 20 && b < 20) {
      imageData.data[index + 3] = 0;
    }
  }
  context.putImageData(imageData, 0, 0);
  return canvas;
}

function imageDataForImage(image: HTMLImageElement): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas context unavailable");
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
}

function sameTile(a: [number, number], b: [number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

function clampTile(layout: OfficeLayout, x: number, y: number): [number, number] {
  return [
    Math.max(0, Math.min(layout.cols - 1, Math.floor(x))),
    Math.max(0, Math.min(layout.rows - 1, Math.floor(y))),
  ];
}

function tilesForArea(layout: OfficeLayout, area: OfficeNavigationZone): [number, number][] {
  if (layout.navigation) {
    return area === "waiting" ? layout.navigation.waitingTiles : layout.navigation.zoneTiles[area];
  }
  return layout.zones[area] ?? [];
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function seededUnit(seed: number): number {
  const value = Math.sin(seed || 1) * 10000;
  return value - Math.floor(value);
}

function roamPauseDuration(entity: Entity, index: number): number {
  const range = ROAM_PAUSE_MAX_MS - ROAM_PAUSE_MIN_MS;
  const seed = hashString(`${entity.id}:${index}:${entity.roamStep}`);
  return ROAM_PAUSE_MIN_MS + Math.round(seededUnit(seed) * range);
}

function chooseRoamDestination(layout: OfficeLayout, entity: Entity, index: number): [number, number] {
  const pool = tilesForArea(layout, entity.destinationArea);
  const currentTile = clampTile(layout, entity.x, entity.y);
  if (pool.length === 0) return currentTile;

  const candidates = pool.filter((tile) => !sameTile(tile, currentTile));
  const selectionPool = candidates.length > 0 ? candidates : pool;
  const seed = hashString(`${entity.id}:${index}:${entity.roamStep}`);
  return selectionPool[seed % selectionPool.length] ?? currentTile;
}

export function PixelOfficeCanvas({
  standalone = false,
}: {
  standalone?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spriteMapRef = useRef<Record<string, HTMLCanvasElement | null>>({});
  const [layout, setLayout] = useState<OfficeLayout | null>(null);
  const [gateway, setGateway] = useState<GatewayStatusViewModel | null>(null);
  const [defaultCharacter, setDefaultCharacter] = useState<CharacterManifest | null>(null);
  const [backgroundImage, setBackgroundImage] = useState<HTMLImageElement | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const entitiesRef = useRef<Record<string, Entity>>({});
  const liveSnapshot = useLiveStatusSnapshot();
  const agents = liveSnapshot?.officeAgents ?? [];

  useEffect(() => {
    let cancelled = false;

    async function loadStaticScene() {
      const [layoutRes, configRes] = await Promise.all([
        fetch("/api/pixel-office/layout", { cache: "no-store" }),
        fetch("/api/config", { cache: "no-store" }),
      ]);
      const layoutPayload = (await layoutRes.json()) as OfficeLayout;
      const configPayload = (await configRes.json()) as { character?: CharacterManifest };
      let resolvedLayout = layoutPayload;
      if (layoutPayload.navigationMaskSrc) {
        const maskImage = await loadImageElement(layoutPayload.navigationMaskSrc);
        resolvedLayout = applyNavigationToLayout(layoutPayload, parseNavigationMask(layoutPayload, imageDataForImage(maskImage)));
      }
      if (cancelled) return;
      setLayout(resolvedLayout);
      setDefaultCharacter(configPayload.character ?? {
        id: "pikachu-demo",
        name: "Demo Pikachu",
        spritePath: "/assets/sprites/pikachu-overworld.png",
        frameWidth: 64,
        frameHeight: 64,
        directions: { down: 0, left: 1, right: 2, up: 3 },
        walkFrames: [0, 1, 2, 1],
        idleFrame: 0,
        scale: 0.42,
        anchorY: 0.9,
      });
    }

    loadStaticScene().catch(() => {
      // Keep the last known layout and character if the static fetch fails.
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!layout?.backgroundImageSrc) {
      setBackgroundImage(null);
      return;
    }

    let cancelled = false;
    loadImageElement(layout.backgroundImageSrc)
      .then((image) => {
        if (!cancelled) setBackgroundImage(image);
      })
      .catch(() => {
        if (!cancelled) setBackgroundImage(null);
      });

    return () => {
      cancelled = true;
    };
  }, [layout?.backgroundImageSrc]);

  useEffect(() => {
    let cancelled = false;

    async function loadGateway() {
      const gatewayRes = await fetch("/api/gateway-health", { cache: "no-store" });
      const gatewayPayload = (await gatewayRes.json()) as GatewayStatusViewModel;
      if (cancelled) return;
      setGateway(gatewayPayload);
    }

    loadGateway().catch(() => {
      // Keep the last gateway value if the refresh fails.
    });

    const gatewayTimer = window.setInterval(() => {
      loadGateway().catch(() => {
        // Gateway status can recover on the next refresh.
      });
    }, 9000);

    return () => {
      cancelled = true;
      window.clearInterval(gatewayTimer);
    };
  }, []);

  useEffect(() => {
    if (!defaultCharacter) return;

    let cancelled = false;
    const manifestsByPath = new Map<string, CharacterManifest>();
    manifestsByPath.set(defaultCharacter.spritePath, defaultCharacter);
    agents.forEach((agent) => {
      const manifest = agent.overworldSprite ?? defaultCharacter;
      manifestsByPath.set(manifest.spritePath, manifest);
    });

    Promise.all(
      [...manifestsByPath.keys()].map(async (spritePath) => {
        try {
          const sprite = await loadTransparentSprite(spritePath);
          if (!cancelled) spriteMapRef.current[spritePath] = sprite;
        } catch {
          if (!cancelled) spriteMapRef.current[spritePath] = null;
        }
      }),
    ).catch(() => {
      // Individual sprite failures are handled per-path above.
    });

    return () => {
      cancelled = true;
    };
  }, [agents, defaultCharacter]);

  const highlightedAgent = useMemo(
    () => agents.find((agent) => agent.id === hoveredId) ?? null,
    [agents, hoveredId],
  );

  useEffect(() => {
    if (!layout || !defaultCharacter) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let frameHandle = 0;
    const dpr = window.devicePixelRatio || 1;
    const bounds = canvas.getBoundingClientRect();
    canvas.width = bounds.width * dpr;
    canvas.height = bounds.height * dpr;
    context.scale(dpr, dpr);
    context.imageSmoothingEnabled = false;

    const tileSize = Math.min(bounds.width / layout.cols, bounds.height / layout.rows);
    const mapWidth = tileSize * layout.cols;
    const mapHeight = tileSize * layout.rows;
    const mapOffsetX = (bounds.width - mapWidth) / 2;
    const mapOffsetY = (bounds.height - mapHeight) / 2;
    const characterForAgent = (agent: OfficeAgentViewModel) => agent.overworldSprite ?? defaultCharacter;

    const setEntityRoute = (
      entity: Entity,
      route: ReturnType<typeof buildAgentRoute>,
      state: AgentState,
      now: number,
      index: number,
    ) => {
      entity.state = state;
      entity.route = route.path.slice(1);
      entity.routeKey = `${state}:${route.destination[0]},${route.destination[1]}`;
      entity.destinationTile = route.destination;
      entity.destinationArea = route.destinationArea;
      entity.area = route.startArea;
      if (entity.route.length === 0) {
        entity.idleUntil = now + roamPauseDuration(entity, index);
      }
    };

    const ensureEntity = (agent: OfficeAgentViewModel, index: number, now: number) => {
      const character = characterForAgent(agent);
      const computeRoute = (
        x: number,
        y: number,
        area: OfficeNavigationZone | null,
        explicitDestination?: [number, number] | null,
      ) =>
        buildAgentRoute(
          layout,
          clampTile(layout, x, y),
          agent.state,
          index,
          area,
          explicitDestination,
        );

      if (!entitiesRef.current[agent.id]) {
        const spawn = layout.spawnPoints[index % layout.spawnPoints.length] ?? [1, 1];
        const route = computeRoute(spawn[0] + 0.5, spawn[1] + 0.5, null);
        entitiesRef.current[agent.id] = {
          id: agent.id,
          state: agent.state,
          x: spawn[0] + 0.5,
          y: spawn[1] + 0.5,
          route: [],
          routeKey: "",
          destinationTile: route.destination,
          destinationArea: route.destinationArea,
          area: route.startArea,
          direction: "down",
          frameIndex: character.idleFrame,
          lastFrameSwap: performance.now(),
          idleUntil: 0,
          roamStep: 0,
        };
        setEntityRoute(entitiesRef.current[agent.id], route, agent.state, now, index);
      } else {
        const entity = entitiesRef.current[agent.id];
        if (entity.state !== agent.state) {
          const route = computeRoute(entity.x, entity.y, entity.area);
          entity.roamStep = 0;
          entity.idleUntil = 0;
          setEntityRoute(entity, route, agent.state, now, index);
        } else if (entity.route.length === 0) {
          if (entity.area !== agent.state) {
            const route = computeRoute(entity.x, entity.y, entity.area);
            entity.idleUntil = 0;
            setEntityRoute(entity, route, agent.state, now, index);
          } else if (now >= entity.idleUntil) {
            entity.roamStep += 1;
            const route = computeRoute(entity.x, entity.y, entity.area, chooseRoamDestination(layout, entity, index));
            setEntityRoute(entity, route, agent.state, now, index);
          }
        }
      }
      return entitiesRef.current[agent.id];
    };

    const loop = (now: number) => {
      context.clearRect(0, 0, bounds.width, bounds.height);
      context.fillStyle = standalone ? "#0c1630" : "#09111f";
      context.fillRect(0, 0, bounds.width, bounds.height);

      if (backgroundImage) {
        context.drawImage(backgroundImage, mapOffsetX, mapOffsetY, mapWidth, mapHeight);
      } else {
        context.fillStyle = "#10233c";
        context.fillRect(mapOffsetX, mapOffsetY, mapWidth, mapHeight);
      }

      context.fillStyle = "rgba(4, 8, 16, 0.12)";
      context.fillRect(mapOffsetX, mapOffsetY, mapWidth, mapHeight);

      if (gateway) {
        context.fillStyle =
          gateway.status === "healthy" ? "#57f287" : gateway.status === "degraded" ? "#fbbf24" : "#f87171";
        context.beginPath();
        context.arc(mapOffsetX + mapWidth - 20, mapOffsetY + 20, 7, 0, Math.PI * 2);
        context.fill();
      }

      agents.forEach((agent, index) => {
        const character = characterForAgent(agent);
        const entity = ensureEntity(agent, index, now);
        const nextWaypoint = entity.route[0] ?? entity.destinationTile;
        const targetX = nextWaypoint[0] + 0.5;
        const targetY = nextWaypoint[1] + 0.5;
        const dx = targetX - entity.x;
        const dy = targetY - entity.y;
        const distance = Math.hypot(dx, dy);
        const moving = distance > 0.06;

        if (moving) {
          const speed = agent.state === "working" ? 0.019 : 0.011;
          entity.x += (dx / distance) * speed;
          entity.y += (dy / distance) * speed;
          entity.direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
          if (now - entity.lastFrameSwap > 140) {
            entity.frameIndex = (entity.frameIndex + 1) % character.walkFrames.length;
            entity.lastFrameSwap = now;
          }
        } else {
          entity.x = targetX;
          entity.y = targetY;
          if (entity.route.length > 0) {
            entity.route.shift();
            if (entity.route.length === 0) {
              entity.area = entity.destinationArea;
              entity.idleUntil = now + roamPauseDuration(entity, index);
            }
          }
          entity.frameIndex = character.idleFrame;
        }

        const screenX = mapOffsetX + entity.x * tileSize - tileSize * 0.56;
        const screenY = mapOffsetY + entity.y * tileSize - tileSize * 0.75;
        const sprite = spriteMapRef.current[character.spritePath];
        if (sprite) {
          const sx = character.walkFrames[entity.frameIndex] * character.frameWidth;
          const sy = character.directions[entity.direction] * character.frameHeight;
          const drawW = character.frameWidth * character.scale;
          const drawH = character.frameHeight * character.scale;
          context.drawImage(sprite, sx, sy, character.frameWidth, character.frameHeight, screenX, screenY, drawW, drawH);
        } else {
          context.fillStyle = "#ffe36d";
          context.beginPath();
          context.arc(screenX + tileSize * 0.4, screenY + tileSize * 0.55, tileSize * 0.32, 0, Math.PI * 2);
          context.fill();
        }

        context.fillStyle = "rgba(5, 10, 20, 0.65)";
        context.fillRect(screenX - 4, screenY - 11, 48, 11);
        context.fillStyle = "#f8fafc";
        context.font = `20px "Fusion Pixel", Monaco, monospace`;
        context.fillText(agent.displayName, screenX, screenY - 2);
      });

      frameHandle = window.requestAnimationFrame(loop);
    };

    frameHandle = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(frameHandle);
  }, [agents, backgroundImage, defaultCharacter, gateway, layout, standalone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layout) return;
    const currentCanvas = canvas;
    const currentLayout = layout;
    const clearHover = () => setHoveredId(null);
    function onMove(event: MouseEvent) {
      const rect = currentCanvas.getBoundingClientRect();
      const tileSize = Math.min(rect.width / currentLayout.cols, rect.height / currentLayout.rows);
      const mapWidth = tileSize * currentLayout.cols;
      const mapHeight = tileSize * currentLayout.rows;
      const mapOffsetX = (rect.width - mapWidth) / 2;
      const mapOffsetY = (rect.height - mapHeight) / 2;
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = agents.find((agent) => {
        const entity = entitiesRef.current[agent.id];
        if (!entity) return false;
        const centerX = mapOffsetX + entity.x * tileSize;
        const centerY = mapOffsetY + entity.y * tileSize;
        return Math.abs(x - centerX) < tileSize * 0.8 && Math.abs(y - centerY) < tileSize * 0.9;
      });
      setHoveredId(hit?.id ?? null);
    }

    currentCanvas.addEventListener("mousemove", onMove);
    currentCanvas.addEventListener("mouseleave", clearHover);
    return () => {
      currentCanvas.removeEventListener("mousemove", onMove);
      currentCanvas.removeEventListener("mouseleave", clearHover);
    };
  }, [agents, layout]);

  return (
    <div className={`office-shell ${standalone ? "office-shell--standalone" : ""}`}>
      <canvas ref={canvasRef} className="office-canvas" />
      {highlightedAgent && (
        <div className="office-tooltip">
          <div className="office-tooltip__name">{highlightedAgent.displayName}</div>
          <div>{highlightedAgent.statusText}</div>
          <div>{highlightedAgent.model}</div>
          <div>{highlightedAgent.sessionCount} sessions</div>
        </div>
      )}
    </div>
  );
}
