import type { RunLanguage } from "./runCode";

export type MonacoLanguage =
  | RunLanguage
  | "typescript"
  | "html"
  | "css"
  | "json"
  | "markdown"
  | "plaintext";

const monacoLanguages: Record<string, MonacoLanguage> = {
  c: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  css: "css",
  h: "c",
  hpp: "cpp",
  html: "html",
  htm: "html",
  java: "java",
  js: "javascript",
  jsx: "javascript",
  json: "json",
  md: "markdown",
  py: "python",
  ts: "typescript",
  tsx: "typescript",
};

const runLanguages: Record<string, RunLanguage> = {
  c: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  java: "java",
  js: "javascript",
  py: "python",
};

function getExtension(fileName: string) {
  const fileNameOnly = fileName.split(/[\\/]/).pop() ?? "";
  const separator = fileNameOnly.lastIndexOf(".");
  return separator < 0 ? "" : fileNameOnly.slice(separator + 1).toLowerCase();
}

export function detectLanguage(fileName: string): MonacoLanguage {
  return monacoLanguages[getExtension(fileName)] ?? "javascript";
}

export function detectRunLanguage(fileName: string): RunLanguage | null {
  return runLanguages[getExtension(fileName)] ?? null;
}
