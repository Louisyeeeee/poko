"use client";

import { useEffect, useMemo, useState } from "react";

import { BitmapText } from "@/components/BitmapText";
import { PixelSprite } from "@/components/PixelSprite";
import { wrapBitmapTextLines } from "@/lib/bitmap-font";
import { BOT_INFO_LAYOUT } from "@/lib/bot-info-layout";
import { formatTokens } from "@/lib/format";
import type { BotProfileViewModel } from "@/lib/types";

export function BotInfoDex({ standalone = false }: { standalone?: boolean }) {
  const [bots, setBots] = useState<BotProfileViewModel[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    async function load() {
      const configRes = await fetch("/api/config", { cache: "no-store" });
      const configPayload = (await configRes.json()) as { bots: BotProfileViewModel[] };
      setBots(configPayload.bots);
    }

    load();
    const refresh = window.setInterval(load, 10000);
    return () => window.clearInterval(refresh);
  }, []);

  useEffect(() => {
    if (bots.length <= 1) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % bots.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [bots.length]);

  const activeBot = useMemo(() => {
    if (bots.length === 0) return null;
    return bots[index % bots.length];
  }, [bots, index]);

  if (!activeBot) {
    return <div className="dex-loading">Waiting for bot profile...</div>;
  }

  const statusTone = `status-${activeBot.state}`;
  const statusColor =
    activeBot.state === "working"
      ? "#21D524"
      : activeBot.state === "waiting"
        ? "#007AFF"
        : activeBot.state === "idle"
          ? "#FFCC00"
          : "#FF2D55";
  const statusIconSrc =
    activeBot.state === "working"
      ? "/assets/status-icons/working.png"
      : activeBot.state === "waiting"
        ? "/assets/status-icons/waiting.png"
        : activeBot.state === "idle"
          ? "/assets/status-icons/idle.png"
          : "/assets/status-icons/offline.png";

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
      value: formatTokens(activeBot.totalTokens),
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

  return (
    <div className={`dex-root ${standalone ? "dex-root--standalone" : ""}`}>
      <div className="dex-stage">
        <div className="dex-canvas">
          <img src={BOT_INFO_LAYOUT.background.src} alt="" className="dex-bg" />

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
              src={BOT_INFO_LAYOUT.iconSprite.src}
              width={BOT_INFO_LAYOUT.iconSprite.width}
              height={BOT_INFO_LAYOUT.iconSprite.height}
              frameWidth={BOT_INFO_LAYOUT.iconSprite.frameWidth}
              frameHeight={BOT_INFO_LAYOUT.iconSprite.frameHeight}
              frameCount={BOT_INFO_LAYOUT.iconSprite.frameCount}
              frameDurationMs={BOT_INFO_LAYOUT.iconSprite.frameDurationMs}
              ariaLabel={activeBot.displayName}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
