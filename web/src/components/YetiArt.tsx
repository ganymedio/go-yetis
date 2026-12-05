"use client";

import { useEffect, useState } from "react";

const EXPRESSIONS = [
  "calm",
  "happy",
  "laugh",
  "wink",
  "smirk",
  "surprised",
  "excited",
  "confused",
  "worried",
  "sad",
  "sleepy",
  "angry",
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

export function yetiMarkerMarkup(): string {
  return `<img src="${faceSrc("calm")}" alt="" />`;
}
