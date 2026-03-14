import { PixelOfficeCanvas } from "@/components/PixelOfficeCanvas";

export default function PixelOfficePage() {
  return (
    <main className="standalone-page">
      <header className="standalone-header">
        <p className="hero-copy__eyebrow">Standalone View</p>
        <h1>Pixel Office</h1>
      </header>
      <PixelOfficeCanvas standalone />
    </main>
  );
}
