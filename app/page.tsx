import { BotInfoDex } from "@/components/BotInfoDex";
import { PixelOfficeCanvas } from "@/components/PixelOfficeCanvas";

export default function HomePage() {
  return (
    <main className="page-root">
      <section className="dashboard-stack">
        <div className="dashboard-screen dashboard-screen--top">
          <PixelOfficeCanvas />
        </div>
        <div className="dashboard-screen dashboard-screen--bottom">
          <BotInfoDex />
        </div>
      </section>
    </main>
  );
}
