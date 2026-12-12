(function (root) {
  const WIDTH = 1000;
  const HEIGHT = 760;
  const font = '"Microsoft JhengHei", "Noto Sans TC", sans-serif';

  function draw(canvas, result, photo) {
    const translate = result.translate || ((source, values = {}) =>
      source.replace(/\{([a-z]+)\}/gi, (token, name) => values[name] ?? token));
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext("2d");
    const label = (value, x, y, size, color = "#f7f4ff", weight = 700, maxWidth = 870) => {
      ctx.fillStyle = color;
      ctx.font = `${weight} ${size}px ${font}`;
      ctx.fillText(value, x, y, maxWidth);
    };
    ctx.fillStyle = "#23173e";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#d7fa75";
    ctx.fillRect(0, 0, WIDTH, 10);
    label(result.title, 64, 90, 29, "#d7fa75");
    label(translate("{nickname}答對了 {score} 題", result), 60, 184, 61, "#fff", 800);
    label(translate("用時 {seconds} 秒", { seconds: (result.ms / 1000).toFixed(1) }), 64, 248, 33);
    ctx.fillStyle = "#3c2b59";
    ctx.fillRect(64, 292, 872, 2);
    label(translate("答對最快的一題"), 64, 354, 30);
    if (result.fastest) {
      label(translate("第 {number} 題 · {seconds} 秒", { number: result.fastest.position, seconds: (result.fastest.ms / 1000).toFixed(1) }), 64, 395, 25, "#d7fa75");
    }
    ctx.fillStyle = "#140e22";
    ctx.fillRect(64, 422, 872, 274);
    if (photo) {
      const ratio = Math.min(872 / photo.width, 274 / photo.height);
      const width = photo.width * ratio;
      const height = photo.height * ratio;
      ctx.drawImage(photo, 64 + (872 - width) / 2, 422 + (274 - height) / 2, width, height);
    } else {
      label(translate(result.fastest ? "這題沒有可顯示的圖片" : "這次沒有答對的題目"), 96, 573, 27, "#e0d5f2");
    }
  }

  const resultCard = { draw };
  if (typeof module === "object" && module.exports) module.exports = resultCard;
  else root.quizResultCard = resultCard;
})(globalThis);
