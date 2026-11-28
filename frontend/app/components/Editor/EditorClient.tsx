"use client";

import { useEffect, useState, type ComponentType } from "react";

export default function EditorClient() {
  const [Editor, setEditor] = useState<ComponentType | null>(null);

  useEffect(() => {
    let mounted = true;

    import("./CodeEditor")
      .then((module) => {
        if (mounted) {
          setEditor(() => module.default);
        }
      })
      .catch((error) => {
        console.error("Failed to load CodeSetu editor:", error);
      });

    return () => {
      mounted = false;
    };
  }, []);

  if (!Editor) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#1e1e1e] text-white">
        Loading CodeSetu editor...
      </div>
    );
  }

  return <Editor />;
}
