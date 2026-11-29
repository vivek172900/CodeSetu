import "./globals.css";
import { Suspense } from "react";
import type { Metadata } from "next";
import { NavigationFeedbackProvider } from "./components/NavigationFeedback";

export const metadata: Metadata = {
  title: {
    default: "codeSetu — Code together",
    template: "%s | codeSetu",
  },
  description:
    "Pair program with friends, collaborate in real time, and practice technical interviews in one shared coding workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <Suspense fallback={null}>
          <NavigationFeedbackProvider>{children}</NavigationFeedbackProvider>
        </Suspense>
      </body>
    </html>
  );
}
