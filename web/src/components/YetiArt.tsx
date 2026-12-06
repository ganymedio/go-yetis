"use client";

import { useEffect, useState } from "react";

const EXPRESSIONS = [
  "laugh",
  "angry",
  "surprised",
  "wink",
  "sad",
  "sleepy",
  "excited",
  "confused",
  "worried",
  "smirk",
  "happy",
  "calm",
] as const;

function faceSrc(name: string) {
  return `/yeti-faces/${name}.png`;
}

export function BrandWord() {
  return (
    <p className="mark">
      Go <span>Yetis</span>
    </p>
  );
}

export function YetiArt({ className, cycle = false }: { className?: string; cycle?: boolean }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!cycle) return;
    for (const name of EXPRESSIONS) {
      const image = new Image();
      image.src = faceSrc(name);
    }
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % EXPRESSIONS.length);
    }, 500);
    return () => window.clearInterval(timer);
  }, [cycle]);

  const name = cycle ? EXPRESSIONS[index] : "calm";
  return <img className={className} src={faceSrc(name)} alt="Yeti" />;
}

export function expressionForIds(id: number, ids: readonly number[]): (typeof EXPRESSIONS)[number] {
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  const rank = unique.indexOf(id);
  return EXPRESSIONS[(rank < 0 ? 0 : rank) % EXPRESSIONS.length];
}

export function yetiFaceSrc(id: number, ids: readonly number[]): string {
  return faceSrc(expressionForIds(id, ids));
}

export function yetiMarkerMarkup(id: number, ids: readonly number[]): string {
  return `<img src="${yetiFaceSrc(id, ids)}" alt="" />`;
}
