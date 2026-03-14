import { BotInfoDex } from "@/components/BotInfoDex";

export default function BotsPage() {
  return (
    <main className="standalone-page">
      <header className="standalone-header">
        <p className="hero-copy__eyebrow">Standalone View</p>
        <h1>Bot Info Dex</h1>
      </header>
      <BotInfoDex standalone />
    </main>
  );
}
