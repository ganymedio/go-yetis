import type { YetiRarity } from "../spawns/types";

const FUR: Record<YetiRarity, string> = {
  OG: "#f4fbff",
  Sage: "#d7e6ff",
  Legend: "#e4d4ff",
  Mystic: "#ffe3a3",
};

export function drawYeti(
  ctx: CanvasRenderingContext2D,
  x: number,
  footY: number,
  height: number,
  rarity: YetiRarity,
) {
  const fur = FUR[rarity];
  const width = height * 0.72;
  ctx.save();
  ctx.translate(x, footY);
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 0, width * 0.34, height * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = fur;
  ctx.strokeStyle = "#141820";
  ctx.lineWidth = Math.max(4, height * 0.035);
  ctx.lineJoin = "round";

  const leg = (side: number) => {
    ctx.beginPath();
    ctx.ellipse(side * width * 0.16, -height * 0.08, width * 0.1, height * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  leg(-1);
  leg(1);

  ctx.beginPath();
  ctx.ellipse(0, -height * 0.42, width * 0.34, height * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const arm = (side: number) => {
    ctx.beginPath();
    ctx.ellipse(side * width * 0.4, -height * 0.46, width * 0.11, height * 0.16, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  arm(-1);
  arm(1);

  ctx.beginPath();
  ctx.arc(0, -height * 0.74, width * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#7eb6ff";
  ctx.beginPath();
  ctx.ellipse(0, -height * 0.7, width * 0.14, height * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#7eb6ff";
  ctx.beginPath();
  ctx.ellipse(-width * 0.42, -height * 0.4, width * 0.07, height * 0.05, 0, 0, Math.PI * 2);
  ctx.ellipse(width * 0.42, -height * 0.4, width * 0.07, height * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(-width * 0.16, -height * 0.9, width * 0.08, height * 0.06, -0.4, 0, Math.PI * 2);
  ctx.ellipse(width * 0.16, -height * 0.9, width * 0.08, height * 0.06, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1b2836";
  ctx.beginPath();
  ctx.arc(-width * 0.08, -height * 0.76, width * 0.035, 0, Math.PI * 2);
  ctx.arc(width * 0.08, -height * 0.76, width * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#1b2836";
  ctx.beginPath();
  ctx.arc(0, -height * 0.7, width * 0.06, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

export function drawYetiImage(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  x: number,
  footY: number,
  height: number,
) {
  const width = height * 0.72;
  ctx.save();
  ctx.translate(x, footY);
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 0, width * 0.34, height * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(image, -width / 2, -height, width, height);
  ctx.restore();
}
