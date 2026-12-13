// Sharing a cut: the summary as Slack text, and a 1200x630 card drawn on a canvas with the page's own fonts.
import type { Analysis } from "../../lib/analysis.ts";

export interface ShareInput {
  lot: [string, string];
  analysis: Analysis;
  sample: boolean;
  url: string;
}

const VERDICT_WORD = { confirmed: "confirmed", partly: "partly confirmed", disputed: "disputed" } as const;

/** Slack's markup: *bold*, _italic_, > quote. */
export function slackText({ lot, analysis: a, url }: ShareInput): string {
  const lines = [
    `*${lot[0]}, ${lot[1]}*: reported ${a.claimed}, reads ${a.redness}% red inside.`,
    `*Sharpest hidden risk:* ${a.headline.title}`,
    a.headline.quote ? `> Hidden in "${a.headline.quote}"` : "> Not in the report at all",
    `*Honest version:* ${a.honest}`,
  ];
  if (a.revised) lines.push(`_${a.revised.model} disputed the first reading ("${a.revised.from}"), so Claude read it again._`);
  if (a.check) lines.push(`_Second reading by ${a.check.model}: ${VERDICT_WORD[a.check.verdict]}. ${a.check.note}_`);
  lines.push(`Cut open with Red Inside: ${url}`);
  return lines.join("\n");
}

const W = 1200;
const H = 630;
const C = {
  ground: "#123b1f", rind: "#1d4f27", rindLight: "#2c6a34", pith: "#eef3d8", flesh: "#e2363f", fleshDeep: "#b8202f",
  fleshText: "#fff4ea", seed: "#1a1210", manila: "#e9d49b", ink: "#1f1b12", inkSoft: "#4a4130",
  green: "#23803a", red: "#c41e2a", amber: "#b5701a",
};
const DISPLAY = '"Big Shoulders Display", "Arial Narrow", sans-serif';
const STENCIL = '"Big Shoulders Stencil Display", "Big Shoulders Display", sans-serif';
const TYPE = '"Courier Prime", "Courier New", monospace';

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Largest size from `max` down at which `text` wraps into at most `maxLines` lines. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, width: number, max: number, min: number, maxLines: number) {
  for (let px = max; px >= min; px -= 2) {
    ctx.font = font(px);
    const lines = wrap(ctx, text, width);
    if (lines.length <= maxLines) return { px, lines };
  }
  ctx.font = font(min);
  const lines = wrap(ctx, text, width).slice(0, maxLines);
  lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "...";
  return { px: min, lines };
}

function stamp(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, colour: string, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.font = `800 ${px}px ${STENCIL}`;
  const w = ctx.measureText(text).width + px * 0.8;
  const h = px * 1.3;
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = Math.max(3, px / 10);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, px * 0.05);
  ctx.restore();
}

export async function drawCard({ lot, analysis: a, sample, url }: ShareInput): Promise<HTMLCanvasElement> {
  await Promise.all([
    document.fonts.load(`800 80px ${DISPLAY}`),
    document.fonts.load(`800 30px ${STENCIL}`),
    document.fonts.load(`400 20px ${TYPE}`),
    document.fonts.load(`700 20px ${TYPE}`),
  ]).catch(() => undefined);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // The cut: rind above a slanted line, red flesh below, a strip of pith along the edge.
  const cutL = 200;
  const cutR = 150;
  ctx.fillStyle = C.flesh;
  ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.3, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(120,10,20,0.35)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.seed;
  for (let i = 0; i < 9; i++) {
    const x = 860 + ((i * 97) % 300);
    const y = 250 + ((i * 61) % 170);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.5 + i);
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 12, 0, 0, Math.PI * 2);
    ctx.globalAlpha = 0.75;
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, cutR + 14);
  ctx.lineTo(0, cutL + 14);
  ctx.closePath();
  ctx.fillStyle = C.pith;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, cutR);
  ctx.lineTo(0, cutL);
  ctx.closePath();
  ctx.fillStyle = C.rind;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = C.rindLight;
  ctx.lineWidth = 26;
  for (let x = -200; x < W + 200; x += 110) {
    ctx.beginPath();
    ctx.moveTo(x, -10);
    ctx.bezierCurveTo(x + 40, 60, x - 30, 130, x + 20, 230);
    ctx.stroke();
  }
  ctx.restore();

  // On the rind: whose report it is, and the grade they gave it.
  ctx.fillStyle = C.pith;
  ctx.font = `700 24px ${TYPE}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(lot[0] + (sample ? "  (sample)" : ""), 56, 70);
  ctx.font = `400 22px ${TYPE}`;
  ctx.fillText(lot[1], 56, 102);
  stamp(ctx, `Reported ${a.claimed}`, 900, 76, 34, a.claimed === "green" ? "#7fc25a" : a.claimed === "amber" ? "#e6a04a" : "#ff6b6b", -0.06);

  // Inside: the risk, large, and where it hid.
  const risk = fit(ctx, a.headline.title, (px) => `800 ${px}px ${DISPLAY}`, 780, 96, 50, 2);
  ctx.fillStyle = C.fleshText;
  ctx.font = `800 ${risk.px}px ${DISPLAY}`;
  let y = 214 + risk.px * 0.85;
  for (const line of risk.lines) {
    ctx.fillText(line.toUpperCase(), 56, y);
    y += risk.px * 0.92;
  }
  ctx.font = `400 19px ${TYPE}`;
  const hid = a.headline.quote ? `Hidden in "${a.headline.quote}"` : "Not in the report at all";
  const hidLines = wrap(ctx, hid, 800).slice(0, 1);
  y += 40 - risk.px * 0.92;
  for (const line of hidLines) ctx.fillText(line.length < hid.length ? line.replace(/\s*\S*$/, a.headline.quote ? "...\"" : "...") : line, 56, y);
  stamp(ctx, `${a.redness}% red inside`, 1022, 296, 38, C.fleshText, 0.07);

  // The tag: the honest sentence to send instead.
  const tagTop = 438;
  ctx.fillStyle = C.manila;
  ctx.beginPath();
  ctx.moveTo(0, tagTop);
  ctx.lineTo(W, tagTop);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = C.inkSoft;
  ctx.font = `800 20px ${STENCIL}`;
  ctx.fillText("HONEST VERSION", 56, tagTop + 36);
  const honest = fit(ctx, a.honest, (px) => `700 ${px}px ${TYPE}`, 1088, 24, 16, 3);
  ctx.fillStyle = C.ink;
  ctx.font = `700 ${honest.px}px ${TYPE}`;
  y = tagTop + 36 + honest.px * 1.45;
  for (const line of honest.lines) {
    ctx.fillText(line, 56, y);
    y += honest.px * 1.38;
  }
  ctx.font = `400 17px ${TYPE}`;
  ctx.fillStyle = C.inkSoft;
  const foot = a.check ? `${a.revised ? "Sent back once, then checked" : "Checked"} by ${a.check.model}: ${VERDICT_WORD[a.check.verdict]}` : "";
  if (foot) ctx.fillText(foot, 56, H - 20);
  ctx.textAlign = "right";
  ctx.fillText(url.replace(/^https?:\/\//, ""), W - 56, H - 20);
  return canvas;
}

export async function shareCard(input: ShareInput, filename: string): Promise<"shared" | "saved"> {
  const canvas = await drawCard(input);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("no image");
  const file = new File([blob], filename, { type: "image/png" });
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Red Inside", text: input.analysis.headline.title });
      return "shared";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "shared";
    }
  }
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 4000);
  return "saved";
}
