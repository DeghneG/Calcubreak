import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CalcuBreak: see how far you really need to stop",
  description:
    "A 3D braking-distance simulator. Change speed, road, and reaction time to see why stopping takes so much longer than you think.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
