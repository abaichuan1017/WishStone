// Split by grapheme so that a Chinese character or joined emoji stays intact.
export function wrapText(text, fits) {
  const segmenter = globalThis.Intl?.Segmenter && new Intl.Segmenter("zh");
  const lines = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    const chars = segmenter ? Array.from(segmenter.segment(paragraph), s => s.segment) : [...paragraph];
    let line = "";
    for (const char of chars) {
      if (line && !fits(line + char)) {
        if (/[，。！？、；：”）》]/u.test(char) && [...line].length > 1) {
          const last = segmenter ? Array.from(segmenter.segment(line)).pop().segment : [...line].pop();
          lines.push(line.slice(0, -last.length));
          line = last;
        } else {
          lines.push(line);
          line = "";
        }
      }
      line += char;
    }
    lines.push(line);
  }
  return lines;
}

async function image(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export async function makeCard({venue, date, title, art, wish, reply}) {
  await document.fonts.ready;
  const lake = await image("/objects/lake.webp");
  const object = art ? await image(art.src || "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(art))) : null;
  const page = document.createElement("canvas");
  const ctx = page.getContext("2d");
  const serif = getComputedStyle(document.body).getPropertyValue("--serif");
  const ink = "#072021", gold = "#efd39c";
  function lines(content, size) {
    ctx.font = `600 ${size}px ${serif}`;
    return wrapText(content.replace(/\n{3,}/g, "\n\n"), s => ctx.measureText(s).width <= 880);
  }
  let wishLines = lines(wish, 49);
  const replyLines = lines(reply, 39);
  // Compress deliberate runs of short lines before reducing the font resolution.
  if (wishLines.length > 130) wishLines = lines(wish.replace(/[\r\n]+/g, " "), 49);
  const height = Math.max(1540, 1110 + 82 * wishLines.length + 68 * replyLines.length);
  // Keep even unusually long messages within mobile canvas limits.
  const scale = Math.min(1, 7900 / height);
  if (scale < .5) throw new Error("Card too tall");
  page.width = Math.round(1080 * scale);
  page.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1080, height);
  ctx.drawImage(lake, -636, 0, 1778, 1000);
  const fade = ctx.createLinearGradient(0, 0, 0, 1000);
  fade.addColorStop(0, "#061819c7");
  fade.addColorStop(.48, "#0618191f");
  fade.addColorStop(.72, "#072021bb");
  fade.addColorStop(1, ink);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 1080, 1001);
  ctx.strokeStyle = "#ebce9388";
  ctx.lineWidth = 2;
  ctx.strokeRect(37, 37, 1006, height - 74);
  ctx.textAlign = "center";
  function write(text, y, size, color, x = 540) {
    ctx.font = `600 ${size}px ${serif}`;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, 890);
  }
  write(venue + "   ·   " + date, 128, 33, gold);
  for (const radius of [229, 241]) {
    ctx.beginPath();
    ctx.arc(540, 435, radius, 0, 2 * Math.PI);
    ctx.stroke();
  }
  if (object) {
    const ratio = object.naturalWidth / object.naturalHeight || 1;
    const width = 360 * Math.min(1, ratio), height = 360 / Math.max(1, ratio);
    ctx.drawImage(object, 540 - width / 2, 435 - height / 2, width, height);
  } else {
    write("愿", 489, 160, gold);
  }
  write(title, 779, 63, "#fff7df");
  ctx.textAlign = "left";
  let y = 930;
  for (const line of wishLines) { write(line, y, 49, "#fff7e7", 100); y += 82; }
  ctx.fillStyle = gold;
  ctx.fillRect(100, y + 4, 86, 3);
  y += 94;
  for (const line of replyLines) { write(line, y, 39, "#d6e3d9", 100); y += 68; }
  ctx.textAlign = "center";
  write("愿 石    W I S H S T O N E", height - 100, 28, gold);
  return new Promise((resolve, reject) => page.toBlob(b => b ? resolve(b) : reject(), "image/png"));
}
