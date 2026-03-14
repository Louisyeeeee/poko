import type { ReactNode } from "react";

import { getScreenPlacement, SCREEN_FRAME } from "@/lib/frame";

export function ConsoleShell({
  top,
  bottom,
}: {
  top: ReactNode;
  bottom: ReactNode;
}) {
  const topScreen = getScreenPlacement("top");
  const bottomScreen = getScreenPlacement("bottom");

  return (
    <div className="console-scene">
      <div className="console-shell">
        <img src="/assets/shell.svg" alt="Game console shell" className="console-shell__image" />
        <div
          className="console-screen console-screen--top"
          style={{
            left: `${(topScreen.x / SCREEN_FRAME.shell.width) * 100}%`,
            top: `${(topScreen.y / SCREEN_FRAME.shell.height) * 100}%`,
            width: `${(topScreen.width / SCREEN_FRAME.shell.width) * 100}%`,
            height: `${(topScreen.height / SCREEN_FRAME.shell.height) * 100}%`,
            borderRadius: topScreen.radius,
          }}
        >
          {top}
        </div>
        <div
          className="console-screen console-screen--bottom"
          style={{
            left: `${(bottomScreen.x / SCREEN_FRAME.shell.width) * 100}%`,
            top: `${(bottomScreen.y / SCREEN_FRAME.shell.height) * 100}%`,
            width: `${(bottomScreen.width / SCREEN_FRAME.shell.width) * 100}%`,
            height: `${(bottomScreen.height / SCREEN_FRAME.shell.height) * 100}%`,
            borderRadius: bottomScreen.radius,
          }}
        >
          {bottom}
        </div>
      </div>
    </div>
  );
}
