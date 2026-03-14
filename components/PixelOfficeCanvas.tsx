"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type {
  CharacterManifest,
  GatewayStatusViewModel,
  OfficeAgentViewModel,
  OfficeLayout,
  OfficeZone,
} from "@/lib/types";

type Entity = {
  id: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  direction: keyof CharacterManifest["directions"];
  frameIndex: number;
  lastFrameSwap: number;
};

const FURNITURE_COLORS = {
  desk: "#335c81",
  server: "#30445f",
  sofa: "#6e7c65",
  table: "#7f6148",
} as const;

function zonePool(layout: OfficeLayout, zone: OfficeZone, offlinePoints: [number, number][]): [number, number][] {
  if (zone === "idle" && offlinePoints.length > 0) return layout.zones.idle;
  return layout.zones[zone] ?? layout.patrolPoints;
}

function pickTarget(layout: OfficeLayout, index: number, stateZone: OfficeZone, officeAgents: OfficeAgentViewModel[]): [number, number] {
  if (officeAgents[index]?.state === "offline") {
    return layout.offlinePoints[index % layout.offlinePoints.length] ?? layout.spawnPoints[0];
  }
  const pool = zonePool(layout, stateZone, layout.offlinePoints);
  return pool[index % pool.length] ?? layout.spawnPoints[index % layout.spawnPoints.length];
}

async function loadTransparentSprite(path: string): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = path;
  await image.decode();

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

export function PixelOfficeCanvas({
  standalone = false,
}: {
  standalone?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spriteRef = useRef<HTMLCanvasElement | null>(null);
  const [layout, setLayout] = useState<OfficeLayout | null>(null);
  const [agents, setAgents] = useState<OfficeAgentViewModel[]>([]);
  const [gateway, setGateway] = useState<GatewayStatusViewModel | null>(null);
  const [character, setCharacter] = useState<CharacterManifest | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const entitiesRef = useRef<Record<string, Entity>>({});

  useEffect(() => {
    async function load() {
      const [layoutRes, activityRes, gatewayRes, configRes] = await Promise.all([
        fetch("/api/pixel-office/layout", { cache: "no-store" }),
        fetch("/api/agent-activity", { cache: "no-store" }),
        fetch("/api/gateway-health", { cache: "no-store" }),
        fetch("/api/config", { cache: "no-store" }),
      ]);
      const layoutPayload = (await layoutRes.json()) as OfficeLayout;
      const activityPayload = (await activityRes.json()) as { agents: OfficeAgentViewModel[] };
      const gatewayPayload = (await gatewayRes.json()) as GatewayStatusViewModel;
      const configPayload = (await configRes.json()) as { character?: CharacterManifest };
      setLayout(layoutPayload);
      setAgents(activityPayload.agents);
      setGateway(gatewayPayload);
      setCharacter(configPayload.character ?? {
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

    load();
    const activityTimer = window.setInterval(load, 9000);
    return () => window.clearInterval(activityTimer);
  }, []);

  useEffect(() => {
    if (!character) return;
    loadTransparentSprite(character.spritePath)
      .then((sprite) => {
        spriteRef.current = sprite;
      })
      .catch(() => {
        spriteRef.current = null;
      });
  }, [character]);

  const highlightedAgent = useMemo(
    () => agents.find((agent) => agent.id === hoveredId) ?? null,
    [agents, hoveredId],
  );

  useEffect(() => {
    if (!layout || !character) return;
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

    const tileSize = Math.min(bounds.width / layout.cols, bounds.height / layout.rows);

    const ensureEntity = (agent: OfficeAgentViewModel, index: number) => {
      const target = pickTarget(layout, index, agent.targetZone, agents);
      if (!entitiesRef.current[agent.id]) {
        const spawn = layout.spawnPoints[index % layout.spawnPoints.length] ?? [1, 1];
        entitiesRef.current[agent.id] = {
          id: agent.id,
          x: spawn[0] + 0.5,
          y: spawn[1] + 0.5,
          targetX: target[0] + 0.5,
          targetY: target[1] + 0.5,
          direction: "down",
          frameIndex: character.idleFrame,
          lastFrameSwap: performance.now(),
        };
      } else {
        entitiesRef.current[agent.id].targetX = target[0] + 0.5;
        entitiesRef.current[agent.id].targetY = target[1] + 0.5;
      }
      return entitiesRef.current[agent.id];
    };

    const loop = (now: number) => {
      context.clearRect(0, 0, bounds.width, bounds.height);
      context.fillStyle = standalone ? "#0c1630" : "#09111f";
      context.fillRect(0, 0, bounds.width, bounds.height);

      for (let row = 0; row < layout.rows; row += 1) {
        for (let col = 0; col < layout.cols; col += 1) {
          const x = col * tileSize;
          const y = row * tileSize;
          context.fillStyle = (row + col) % 2 === 0 ? "#18365e" : "#1c4576";
          context.fillRect(x, y, tileSize, tileSize);
          context.strokeStyle = "rgba(255,255,255,0.05)";
          context.strokeRect(x, y, tileSize, tileSize);
        }
      }

      layout.furniture.forEach((item) => {
        context.fillStyle = FURNITURE_COLORS[item.type];
        context.fillRect(item.x * tileSize, item.y * tileSize, item.w * tileSize, item.h * tileSize);
        context.fillStyle = "rgba(255,255,255,0.10)";
        context.fillRect(item.x * tileSize, item.y * tileSize, item.w * tileSize, tileSize * 0.28);
        context.fillStyle = "rgba(4, 10, 24, 0.95)";
        context.font = `20px "Fusion Pixel", Monaco, monospace`;
        context.fillText(item.label, item.x * tileSize + 6, item.y * tileSize + tileSize * 0.65);
      });

      if (gateway) {
        context.fillStyle =
          gateway.status === "healthy" ? "#57f287" : gateway.status === "degraded" ? "#fbbf24" : "#f87171";
        context.beginPath();
        context.arc(bounds.width - 22, 22, 8, 0, Math.PI * 2);
        context.fill();
      }

      agents.forEach((agent, index) => {
        const entity = ensureEntity(agent, index);
        const dx = entity.targetX - entity.x;
        const dy = entity.targetY - entity.y;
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
          entity.frameIndex = character.idleFrame;
        }

        const screenX = entity.x * tileSize - tileSize * 0.56;
        const screenY = entity.y * tileSize - tileSize * 0.75;
        if (spriteRef.current) {
          const sx = character.walkFrames[entity.frameIndex] * character.frameWidth;
          const sy = character.directions[entity.direction] * character.frameHeight;
          const drawW = character.frameWidth * character.scale;
          const drawH = character.frameHeight * character.scale;
          context.drawImage(spriteRef.current, sx, sy, character.frameWidth, character.frameHeight, screenX, screenY, drawW, drawH);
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
  }, [agents, character, gateway, layout, standalone]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layout) return;
    const currentCanvas = canvas;
    const currentLayout = layout;
    const clearHover = () => setHoveredId(null);
    function onMove(event: MouseEvent) {
      const rect = currentCanvas.getBoundingClientRect();
      const tileSize = Math.min(rect.width / currentLayout.cols, rect.height / currentLayout.rows);
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = agents.find((agent) => {
        const entity = entitiesRef.current[agent.id];
        if (!entity) return false;
        const centerX = entity.x * tileSize;
        const centerY = entity.y * tileSize;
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
