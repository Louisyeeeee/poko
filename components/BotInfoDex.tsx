"use client";

import { useEffect, useMemo, useState } from "react";

import { BitmapText } from "@/components/BitmapText";
import { PixelSprite } from "@/components/PixelSprite";
import { wrapBitmapTextLines } from "@/lib/bitmap-font";
import { BOT_INFO_LAYOUT } from "@/lib/bot-info-layout";
import { DEFAULT_ICON_SPRITE } from "@/lib/demo-data";
import { formatTokens } from "@/lib/format";
import { useLiveStatusSnapshot } from "@/lib/live-status-client";
import type { BotProfileSummary, BotProfileViewModel, BotRuntimeStatusPayload, BotRuntimeViewModel } from "@/lib/types";

const FALLBACK_RUNTIME: BotRuntimeViewModel = {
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

const AGENT_BUTTON_CLOSE = "/assets/ui/close.png";
const AGENT_BUTTON_OPEN = "/assets/ui/open.png";
const AGENT_BUTTON_WIDTH = 32;
const AGENT_BUTTON_CLOSE_HEIGHT = 32;
const AGENT_BUTTON_OPEN_HEIGHT = 50;
const AGENT_BUTTON_HEIGHT = AGENT_BUTTON_OPEN_HEIGHT;
const AGENT_BUTTON_START_X = 460;
const AGENT_BUTTON_CLOSE_TOP = 16;
const AGENT_BUTTON_BASELINE_Y = AGENT_BUTTON_CLOSE_TOP + AGENT_BUTTON_CLOSE_HEIGHT;
const AGENT_BUTTON_Y = AGENT_BUTTON_BASELINE_Y - AGENT_BUTTON_HEIGHT;
const AGENT_BUTTON_STEP = 33;

function mergeBotProfile(
  profile: BotProfileSummary,
  runtime?: BotRuntimeStatusPayload,
): BotProfileViewModel {
  return {
    ...profile,
    ...(runtime ?? FALLBACK_RUNTIME),
  };
}

function formatIdDisplay(value: string) {
  if (!value) return "--";
  if (/^[\u4e00-\u9fff]+$/.test(value)) return value;
  if (value.includes("-")) return value.split("-")[0] ?? value;
  if (value.includes("_")) return value.split("_")[0] ?? value;
  return value;
}

function formatModelDisplay(value: string) {
  if (!value) return "--";
  if (value.includes("/")) return value.split("/").at(-1) ?? value;
  return value.replaceAll(" ", "");
}

function formatChannelDisplay(value: string) {
  if (!value) return "--";
  return value.includes(":") ? value.split(":")[0] ?? value : value;
}

export function BotInfoDex({ standalone = false }: { standalone?: boolean }) {
  const [profiles, setProfiles] = useState<BotProfileSummary[]>([]);
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const liveSnapshot = useLiveStatusSnapshot();

  useEffect(() => {
    let cancelled = false;

    async function loadProfiles() {
      const response = await fetch("/api/bot-profiles", { cache: "no-store" });
      const payload = (await response.json()) as { bots: BotProfileSummary[] };
      if (cancelled) return;
      setProfiles(payload.bots);
    }

    loadProfiles().catch(() => {
      // Keep the existing profile list if a refresh fails.
    });

    const refresh = window.setInterval(() => {
      loadProfiles().catch(() => {
        // Profile metadata is stable enough to keep using the last value on failure.
      });
    }, 30000);

    return () => {
      cancelled = true;
      window.clearInterval(refresh);
    };
  }, []);

  useEffect(() => {
    if (profiles.length === 0) {
      setSelectedBotId(null);
      return;
    }

    setSelectedBotId((current) => {
      if (current && profiles.some((profile) => profile.id === current)) {
        return current;
      }
      return profiles[0]?.id ?? null;
    });
  }, [profiles]);

  const activeProfile = useMemo(() => {
    if (profiles.length === 0) return null;
    return profiles.find((profile) => profile.id === selectedBotId) ?? profiles[0] ?? null;
  }, [profiles, selectedBotId]);

  const runtimeById = useMemo(
    () =>
      Object.fromEntries((liveSnapshot?.bots ?? []).map((bot) => [bot.id, bot])),
    [liveSnapshot],
  );

  const activeRuntime = useMemo(
    () => (activeProfile ? runtimeById[activeProfile.id] : undefined),
    [activeProfile, runtimeById],
  );

  const activeBot = useMemo(
    () => (activeProfile ? mergeBotProfile(activeProfile, activeRuntime) : null),
    [activeProfile, activeRuntime],
  );

  if (!activeBot) {
    return <div className="dex-loading">Waiting for bot profile...</div>;
  }

  const runtimeReady = Boolean(activeRuntime);
  const statusTone = runtimeReady ? `status-${activeBot.state}` : "";
  const statusColor =
    !runtimeReady
      ? "#6e7f96"
      : activeBot.state === "working"
        ? "#21D524"
        : activeBot.state === "waiting"
          ? "#007AFF"
          : activeBot.state === "idle"
            ? "#FFCC00"
            : "#FF2D55";
  const statusIconSrc = !runtimeReady
    ? null
    : activeBot.state === "working"
      ? "/assets/status-icons/working.png"
      : activeBot.state === "waiting"
        ? "/assets/status-icons/waiting.png"
        : activeBot.state === "idle"
          ? "/assets/status-icons/idle.png"
          : "/assets/status-icons/offline.png";

  const fields = [
    {
      key: "id",
      label: "ID",
      value: formatIdDisplay(activeBot.id),
      labelSlot: BOT_INFO_LAYOUT.idLabel,
      valueSlot: BOT_INFO_LAYOUT.idValue,
      labelColor: "#eef5ff",
      valueColor: "#112136",
    },
    {
      key: "model",
      label: "模型",
      value: formatModelDisplay(activeBot.model),
      labelSlot: BOT_INFO_LAYOUT.modelLabel,
      valueSlot: BOT_INFO_LAYOUT.modelValue,
      labelColor: "#eef5ff",
      valueColor: "#112136",
    },
    {
      key: "channel",
      label: "频道",
      value: formatChannelDisplay(activeBot.channel),
      labelSlot: BOT_INFO_LAYOUT.channelLabel,
      valueSlot: BOT_INFO_LAYOUT.channelValue,
      labelColor: "#eef5ff",
      valueColor: "#112136",
    },
    {
      key: "token",
      label: "Token",
      value: runtimeReady ? formatTokens(activeBot.totalTokens) : "--",
      labelSlot: BOT_INFO_LAYOUT.tokenLabel,
      valueSlot: BOT_INFO_LAYOUT.tokenValue,
      labelColor: "#eef5ff",
      valueColor: "#112136",
    },
    {
      key: "duty",
      label: "值勤",
      value: activeBot.dutyText,
      labelSlot: BOT_INFO_LAYOUT.dutyLabel,
      valueSlot: BOT_INFO_LAYOUT.dutyValue,
      labelColor: "#eef5ff",
      valueColor: "#112136",
    },
  ] as const;

  const taskLines = wrapBitmapTextLines(activeBot.currentTaskText, BOT_INFO_LAYOUT.taskLine1.width, 2, {
    ellipsis: true,
  });
  const [taskLine1 = "", taskLine2 = ""] = taskLines;
  const activeIconSprite = activeBot.iconSprite ?? DEFAULT_ICON_SPRITE;

  return (
    <div className={`dex-root ${standalone ? "dex-root--standalone" : ""}`}>
      <div className="dex-stage">
        <div className="dex-canvas">
          <img src={BOT_INFO_LAYOUT.background.src} alt="" className="dex-bg" />

          <div className="dex-agent-tabs" role="group" aria-label="Agent selector">
            {profiles.map((profile, index) => {
              const isSelected = profile.id === activeBot.id;
              const buttonImageHeight = isSelected ? AGENT_BUTTON_OPEN_HEIGHT : AGENT_BUTTON_CLOSE_HEIGHT;
              return (
                <button
                  key={profile.id}
                  type="button"
                  className="dex-agent-tab"
                  style={{
                    left: AGENT_BUTTON_START_X - index * AGENT_BUTTON_STEP,
                    top: AGENT_BUTTON_Y,
                    width: AGENT_BUTTON_WIDTH,
                    height: AGENT_BUTTON_HEIGHT,
                  }}
                  aria-label={`切换到 ${profile.displayName}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedBotId(profile.id)}
                >
                  <img
                    src={isSelected ? AGENT_BUTTON_OPEN : AGENT_BUTTON_CLOSE}
                    alt=""
                    className="dex-agent-tab__image"
                    width={AGENT_BUTTON_WIDTH}
                    height={buttonImageHeight}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          <div
            className="dex-field"
            style={{
              left: BOT_INFO_LAYOUT.name.x,
              top: BOT_INFO_LAYOUT.name.y,
              width: BOT_INFO_LAYOUT.name.width,
              height: BOT_INFO_LAYOUT.name.height,
            }}
          >
            <BitmapText
              text={activeBot.displayName}
              width={BOT_INFO_LAYOUT.name.width}
              height={BOT_INFO_LAYOUT.name.height}
              color="#202a39"
              align={BOT_INFO_LAYOUT.name.align}
            />
          </div>
          <div
            className="dex-field"
            style={{
              left: BOT_INFO_LAYOUT.level.x,
              top: BOT_INFO_LAYOUT.level.y,
              width: BOT_INFO_LAYOUT.level.width,
              height: BOT_INFO_LAYOUT.level.height,
            }}
          >
            <BitmapText
              text={`${activeBot.level}`}
              width={BOT_INFO_LAYOUT.level.width}
              height={BOT_INFO_LAYOUT.level.height}
              color="#202a39"
              align={BOT_INFO_LAYOUT.level.align}
            />
          </div>

          <div
            className="dex-field"
            style={{
              left: BOT_INFO_LAYOUT.statusLabel.x,
              top: BOT_INFO_LAYOUT.statusLabel.y,
              width: BOT_INFO_LAYOUT.statusLabel.width,
              height: BOT_INFO_LAYOUT.statusLabel.height,
            }}
          >
            <BitmapText
              text="状态"
              width={BOT_INFO_LAYOUT.statusLabel.width}
              height={BOT_INFO_LAYOUT.statusLabel.height}
              color="#202a39"
              align={BOT_INFO_LAYOUT.statusLabel.align}
            />
          </div>
          <div
            className={`dex-field ${statusTone}`}
            style={{
              left: BOT_INFO_LAYOUT.statusValue.x,
              top: BOT_INFO_LAYOUT.statusValue.y,
              width: BOT_INFO_LAYOUT.statusValue.width,
              height: BOT_INFO_LAYOUT.statusValue.height,
            }}
          >
            <BitmapText
              text={activeBot.statusText}
              width={BOT_INFO_LAYOUT.statusValue.width}
              height={BOT_INFO_LAYOUT.statusValue.height}
              color={statusColor}
              align={BOT_INFO_LAYOUT.statusValue.align}
            />
          </div>
          {statusIconSrc ? (
            <img
              src={statusIconSrc}
              alt={`${activeBot.statusText} icon`}
              className="dex-status-icon"
              style={{
                left: BOT_INFO_LAYOUT.statusIcon.x,
                top: BOT_INFO_LAYOUT.statusIcon.y,
                width: BOT_INFO_LAYOUT.statusIcon.width,
                height: BOT_INFO_LAYOUT.statusIcon.height,
              }}
            />
          ) : null}

          <div
            className="dex-field"
            style={{
              left: BOT_INFO_LAYOUT.taskLabel.x,
              top: BOT_INFO_LAYOUT.taskLabel.y,
              width: BOT_INFO_LAYOUT.taskLabel.width,
              height: BOT_INFO_LAYOUT.taskLabel.height,
            }}
          >
            <BitmapText
              text="正在处理："
              width={BOT_INFO_LAYOUT.taskLabel.width}
              height={BOT_INFO_LAYOUT.taskLabel.height}
              color="#202a39"
              align={BOT_INFO_LAYOUT.taskLabel.align}
            />
          </div>
          <div
            className="dex-field"
            style={{
              left: BOT_INFO_LAYOUT.taskLine1.x,
              top: BOT_INFO_LAYOUT.taskLine1.y,
              width: BOT_INFO_LAYOUT.taskLine1.width,
              height: BOT_INFO_LAYOUT.taskLine1.height,
            }}
          >
            <BitmapText
              text={taskLine1}
              width={BOT_INFO_LAYOUT.taskLine1.width}
              height={BOT_INFO_LAYOUT.taskLine1.height}
              color="#202a39"
              align={BOT_INFO_LAYOUT.taskLine1.align}
            />
          </div>
          <div
            className="dex-field"
            style={{
              left: BOT_INFO_LAYOUT.taskLine2.x,
              top: BOT_INFO_LAYOUT.taskLine2.y,
              width: BOT_INFO_LAYOUT.taskLine2.width,
              height: BOT_INFO_LAYOUT.taskLine2.height,
            }}
          >
            <BitmapText
              text={taskLine2}
              width={BOT_INFO_LAYOUT.taskLine2.width}
              height={BOT_INFO_LAYOUT.taskLine2.height}
              color="#202a39"
              align={BOT_INFO_LAYOUT.taskLine2.align}
            />
          </div>

          {fields.map((field) => (
            <div key={field.key}>
              <div
                className="dex-field"
                style={{
                  left: field.labelSlot.x,
                  top: field.labelSlot.y,
                  width: field.labelSlot.width,
                  height: field.labelSlot.height,
                }}
              >
                <BitmapText
                  text={field.label}
                  width={field.labelSlot.width}
                  height={field.labelSlot.height}
                  color={field.labelColor}
                  align={field.labelSlot.align}
                />
              </div>
              <div
                className="dex-field"
                style={{
                  left: field.valueSlot.x,
                  top: field.valueSlot.y,
                  width: field.valueSlot.width,
                  height: field.valueSlot.height,
                }}
              >
                <BitmapText
                  text={field.value}
                  width={field.valueSlot.width}
                  height={field.valueSlot.height}
                  color={field.valueColor}
                  align={field.valueSlot.align}
                />
              </div>
            </div>
          ))}

          <div
            className="dex-icon-sprite"
            style={{
              left: BOT_INFO_LAYOUT.iconSprite.x,
              top: BOT_INFO_LAYOUT.iconSprite.y,
              width: BOT_INFO_LAYOUT.iconSprite.width,
              height: BOT_INFO_LAYOUT.iconSprite.height,
            }}
          >
            <PixelSprite
              src={activeIconSprite.src}
              width={BOT_INFO_LAYOUT.iconSprite.width}
              height={BOT_INFO_LAYOUT.iconSprite.height}
              frameWidth={activeIconSprite.frameWidth}
              frameHeight={activeIconSprite.frameHeight}
              frameCount={activeIconSprite.frameCount}
              frameDurationMs={activeIconSprite.frameDurationMs}
              ariaLabel={activeBot.displayName}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
