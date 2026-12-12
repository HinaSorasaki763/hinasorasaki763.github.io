"use strict";

const { demo, markers, grade, summarize, createLayout, orderedQuestion } = window.quizData;
const defaultQuizTitle = "圖片問答";
const homeCopy = window.QUIZ_HOME_COPY;
const app = document.querySelector("#app");
const route = new URL(location.href);
const playUrl = new URL("./", document.currentScript.src);
const dedicatedEditor = document.body.hasAttribute("data-editor");
const localEditor = window.QUIZ_LOCAL_EDITOR === true;
const preview = route.searchParams.has("preview");
const backend = (window.QUIZ_API_ORIGIN || (/^https?:$/.test(location.protocol) &&
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) ? location.origin : "")).replace(/\/$/, "");
const draftKey = "picture-quiz-draft";
let quiz = demo;
let connected = false;
let draft;
let game;
let timer;
let transitionTimer;
let view = "";
let editorKey = "";
const english = window.QUIZ_ENGLISH;
const languageButton = document.querySelector("#language-switch");
const languageKey = "picture-quiz-language";
let language = "zh";
let finished;

function t(source, values = {}) {
  const translated = language === "en" && english ? (english.copy[source] ?? source) : source;
  return translated.replace(/\{([a-z]+)\}/gi, (token, name) => values[name] ?? token);
}

const h = (source, values) => esc(t(source, values));
const optionLabel = source => language === "en" && english ? (english.names[source] ?? source) : source;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function put(key, data) {
  localStorage.setItem(key, JSON.stringify(data));
}

function safeImage(value) {
  if (value === "./fox.jpg" || /^data:image\/(webp|png|jpeg);base64,[a-z0-9+/=]+$/i.test(value)) return value;
  try { return new URL(value).protocol === "https:" ? value : ""; }
  catch { return ""; }
}

function picture(value, className, alt) {
  const source = safeImage(value);
  const image = source === "./fox.jpg" ? new URL(source, playUrl).href : source;
  return image ? `<img class="${className}" src="${esc(image)}" alt="${esc(alt)}">` : "";
}

async function api(path, data, key) {
  const options = data === undefined ? {} : {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "X-Quiz-Key": key } : {}),
      ...(localEditor ? { "X-Quiz-Local": "1" } : {}),
    },
    body: JSON.stringify(data),
  };
  const response = await fetch(backend + "/api" + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(t(result.error || "暫時無法連線。"));
  return result;
}

const scoresKey = () => "picture-quiz-scores:" + quiz.id;
const quizPath = () => "/quiz/" + encodeURIComponent(quiz.id);
const questionCount = (definition = quiz) => definition.questionCount ?? definition.questions.length;
const questionTitle = (item, index) => item.prompt ? t(item.prompt) : t("第 {number} 題", { number: index + 1 });

function show(next, html) {
  clearInterval(timer);
  clearTimeout(transitionTimer);
  view = next;
  app.dataset.view = next;
  if (languageButton) languageButton.hidden = !english || next === "play" || next === "finish";
  app.innerHTML = html;
  document.querySelectorAll("[data-go]").forEach(button => {
    if (button.dataset.go === next) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  app.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function home(message = "") {
  const image = !connected && quiz.questions.find(question => question.image)?.image;
  const title = homeCopy.title || quiz.title;
  show("home", `<section class="hero${image ? "" : " hero-compact"}">
    <div class="hero-copy">
      ${title === defaultQuizTitle ? "" : `<p class="eyebrow">${h("圖片問答")}</p>`}
      <h1>${h(title)}</h1>
      ${homeCopy.description ? `<p class="home-description">${esc(homeCopy.description)}</p>` : ""}
      <p>${h("{count} 題 · 每題 {seconds} 秒", { count: questionCount(), seconds: quiz.seconds })}</p>
      <form id="join" class="join">
        <label>${h(homeCopy.nicknameLabel)}<input name="nickname" placeholder="${h(homeCopy.nicknamePlaceholder)}" maxlength="24" autocomplete="off" required></label>
        <button class="primary" type="submit">${h(homeCopy.startButton)}</button>
        <small>${h(connected ? homeCopy.leaderboardNote : "本機預覽。成績只存在這個瀏覽器。")}</small>
        <p class="error status" role="status">${esc(message)}</p>
      </form>
    </div>
    ${image ? `<div class="hero-media">${picture(image, "", t("挑戰圖片"))}</div>` : ""}
  </section>${image === "./fox.jpg" ? `<p class="credit">${h("照片來源")} <a href="https://www.nps.gov/yell/learn/nature/red-fox.htm">NPS / Neal Herbert</a></p>` : ""}`);
  const form = document.querySelector("#join");
  form.onsubmit = async event => {
    event.preventDefault();
    const nickname = form.elements.nickname.value.trim();
    if (!nickname) {
      form.querySelector(".status").textContent = t("請輸入暱稱。");
      return;
    }
    form.querySelector("button").disabled = true;
    try {
      const layout = connected ? null : createLayout(quiz);
      const started = connected ? await api(quizPath() + "/start", { nickname }) : { question: orderedQuestion(quiz, layout, 0) };
      if (!form.isConnected) return;
      game = { nickname, ticket: started.ticket, item: started.question, index: 0, answers: [], start: performance.now(), layout, fastest: null };
      question();
    } catch (error) {
      form.querySelector(".status").textContent = error.message;
      form.querySelector("button").disabled = false;
    }
  };
}

function question() {
  const position = game.index;
  const item = game.item;
  show("play", `<section class="play-screen">
    <div class="meter">
      <strong class="question-count"><span>${h("題目")}</span> ${position + 1} / ${questionCount()}</strong>
      <div class="clock" aria-label="${h("剩餘秒數")}"><span>${quiz.seconds}</span></div>
    </div>
    <h2 class="question">${esc(questionTitle(item, position))}</h2>
    ${picture(item.image, "question-image", t("請觀察題目圖片"))}
    <div class="answers">${item.options.map((answer, index) =>
      `<button class="answer a${index}" data-answer="${index}"><span class="answer-mark">${markers[index]}</span><span class="answer-label">${esc(optionLabel(answer))}</span><span class="answer-symbol" aria-hidden="true"></span></button>`).join("")}</div>
    <div class="feedback"><strong id="feedback" role="status"></strong><button id="retry-answer" class="secondary" hidden>${h("重試判分")}</button></div>
  </section>`);
  const duration = quiz.seconds * 1000;
  const started = performance.now();
  const limit = started + duration;
  const screen = app.firstElementChild;
  const clock = app.querySelector(".clock");
  const clockNumber = clock.firstElementChild;
  const buttons = [...app.querySelectorAll("[data-answer]")];
  const feedback = app.querySelector("#feedback");
  const retry = app.querySelector("#retry-answer");
  let locked = false;

  function continueGame(next) {
    if (!next) finish();
    else {
      game.index++;
      game.item = next;
      question();
    }
  }

  function reveal(answer, correct, next) {
    if (!screen.isConnected) return;
    screen.classList.add("revealed");
    buttons.forEach((button, index) => {
      const right = index === correct;
      const wrong = index === answer && !right;
      button.classList.toggle("correct-answer", right);
      button.classList.toggle("incorrect-answer", wrong);
      button.querySelector(".answer-symbol").textContent = right ? "✓" : wrong ? "×" : "";
    });
    const right = answer === correct;
    feedback.className = right ? "right" : "wrong";
    feedback.textContent = t(answer === null ? "時間到" : right ? "答對了！" : "答錯了");
    transitionTimer = setTimeout(() => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        continueGame(next);
        return;
      }
      screen.classList.add("leaving");
      transitionTimer = setTimeout(() => continueGame(next), 180);
    }, 680);
  }

  async function check(answer, elapsed) {
    retry.hidden = true;
    feedback.className = "";
    if (!connected) {
      const order = game.layout[position];
      game.answers[order.question] = answer === null ? null : order.options[answer];
      if (answer === item.correct && (!game.fastest || elapsed < game.fastest.ms)) {
        game.fastest = { position: position + 1, ms: elapsed, image: item.image };
      }
      game.ms = Math.round(started + elapsed - game.start);
      reveal(answer, item.correct, orderedQuestion(quiz, game.layout, position + 1));
      return;
    }
    feedback.textContent = t("判分中");
    try {
      const result = await api(quizPath() + "/answer", { ticket: game.ticket, position, answer, elapsed });
      reveal(result.answer, result.correct, result.next);
    } catch {
      if (!screen.isConnected) return;
      feedback.className = "wrong";
      feedback.textContent = t("暫時無法判分");
      retry.hidden = false;
      retry.onclick = () => check(answer, elapsed);
    }
  }

  function lock(answer) {
    if (locked) return;
    locked = true;
    clearInterval(timer);
    clock.classList.add("stopped");
    buttons.forEach((button, index) => {
      button.disabled = true;
      if (answer === index) button.classList.add("chosen");
    });
    check(answer, Math.min(duration, Math.round(performance.now() - started)));
  }
  buttons.forEach((button, index) => {
    button.onclick = () => lock(performance.now() < limit ? index : null);
  });
  timer = setInterval(() => {
    const remaining = Math.max(0, limit - performance.now());
    const seconds = Math.ceil(remaining / 1000);
    clock.style.setProperty("--remaining", (remaining / duration * 100) + "%");
    if (clockNumber.textContent !== String(seconds)) clockNumber.textContent = seconds;
    clock.classList.toggle("urgent", seconds <= 5);
    if (!seconds) lock(null);
  }, 50);
}

async function finish() {
  const activeGame = game;
  show("finish", `<section class="card"><h2>${h("正在結算成績")}</h2><p role="status">${h("稍候片刻")}</p></section>`);
  const pending = app.firstElementChild;
  try {
    let result;
    if (connected) {
      result = await api(quizPath() + "/submit", { ticket: game.ticket });
    } else {
      const ms = game.ms;
      const score = grade(quiz, game.answers);
      const rows = read(scoresKey(), []);
      rows.push({ nickname: game.nickname, answers: game.answers, score, ms });
      try { put(scoresKey(), rows); }
      catch { pending.dataset.noStorage = "true"; }
      result = { score, ms, fastest: game.fastest };
    }
    if (!pending.isConnected || game !== activeGame) return;
    finished = { ...result, nickname: game.nickname, noStorage: pending.dataset.noStorage };
    showResult();
    if (result.score > 0) confetti();
  } catch (error) {
    if (!pending.isConnected) return;
    show("finish", `<section class="card"><h2>${h("暫時無法提交")}</h2><p class="error">${esc(error.message)}</p><button id="retry" class="primary">${h("重新提交")}</button></section>`);
    app.querySelector("#retry").onclick = finish;
  }
}

function showResult() {
  const result = finished;
  const hasTime = Number.isFinite(result.ms);
  const summary = t("{nickname}答對了 {score} 題", result);
  const time = hasTime ? t("用時 {seconds} 秒", { seconds: (result.ms / 1000).toFixed(1) }) : "";
  show("result", `<section class="card result">
    <p class="eyebrow">${h("挑戰完成 · {nickname}", result)}</p>
    <h1>${h("你的成績")}</h1><div class="score-big">${result.score} / ${questionCount()}</div>
    ${hasTime ? `<canvas id="result-image" class="result-image" role="img" aria-label="${esc(summary + ". " + time)}"></canvas>` : ""}
    ${result.noStorage ? `<p class="error">${h("瀏覽器未能儲存這筆成績。")}</p>` : ""}
    <div class="actions"><button class="primary" id="see-scores">${h("查看排行榜")}</button><button class="secondary" id="replay">${h("再玩一次")}</button>${hasTime ? `<button class="secondary" id="download-result" disabled>${h("下載成績圖片")}</button>` : ""}</div>
  </section>`);
  app.querySelector("#see-scores").onclick = scores;
  app.querySelector("#replay").onclick = () => home();
  const canvas = app.querySelector("#result-image");
  if (canvas) renderResultCard(canvas, { ...result, title: t(homeCopy.title || quiz.title), translate: t });
}

async function renderResultCard(canvas, result) {
  const button = app.querySelector("#download-result");
  const { draw } = window.quizResultCard;
  const source = safeImage(result.fastest?.image);
  const photo = new Image();
  photo.crossOrigin = "anonymous";
  draw(canvas, result);
  if (source) {
    photo.src = new URL(source, playUrl).href;
    try {
      await photo.decode();
      draw(canvas, result, photo);
    } catch {}
  }
  button.disabled = false;
  button.onclick = () => canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "quiz-result.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}

function reportMarkup(report, definition = quiz, hostView = false) {
  const count = report.count;
  return `<section class="card"><h2>${h("排行榜")}</h2><p>${h("{count} 次完成", { count })} · ${h(connected || hostView ? "共同成績" : "本機成績")} · ${h("答對題數優先，同分按用時排序")}</p>
    ${count ? `<ol class="leaders">${report.leaders.map((entry, index) =>
      `<li><span>${index + 1}</span><span>${esc(entry.nickname)}</span><span class="leader-score">${entry.score}/${questionCount(definition)}${Number.isFinite(entry.ms) ? ` <small>${h("{seconds} 秒", { seconds: (entry.ms / 1000).toFixed(1) })}</small>` : ""}</span></li>`).join("")}</ol>` : `<p>${h("目前還沒有完成紀錄。")}</p>`}
  </section>${hostView && count ? `<section class="card"><h2>各題作答分布</h2>${definition.questions.map((item, i) =>
    `<details><summary>${esc(item.prompt ? `${i + 1}. ${item.prompt}` : questionTitle(item, i))}</summary><ul class="bars">${[...item.options, "未作答"].map((label, j) =>
      `<li><span>${esc(label)}</span><div class="bar a${j}" aria-hidden="true"><span style="width:${100 * report.distribution[i][j] / count}%"></span></div><span>${report.distribution[i][j]}</span></li>`).join("")}</ul></details>`).join("")}</section>` : ""}`;
}

async function scores() {
  show("scores", `<section class="card"><h2>${h("正在讀取排行榜")}</h2></section>`);
  const pending = app.firstElementChild;
  try {
    const report = connected ? await api(quizPath() + "/scores") : summarize(quiz, read(scoresKey(), []));
    if (!pending.isConnected) return;
    show("scores", reportMarkup(report) + `<button class="secondary" id="refresh-scores">${h("重新整理排行榜")}</button>`);
    app.querySelector("#refresh-scores").onclick = scores;
  } catch (error) {
    if (!pending.isConnected) return;
    show("scores", `<section class="card"><h2>${h("排行榜")}</h2><p class="error">${esc(error.message)}</p><button id="refresh-scores">${h("重試")}</button></section>`);
    app.querySelector("#refresh-scores").onclick = scores;
  }
}

function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const effects = document.querySelector("#effects");
  effects.replaceChildren(...Array.from({ length: 35 }, (_, i) => {
    const piece = document.createElement("span");
    piece.className = "spark a" + i % 4;
    piece.style.left = Math.random() * 100 + "%";
    piece.style.setProperty("--time", (0.7 + Math.random()) + "s");
    piece.style.setProperty("--drift", (Math.random() * 160 - 80) + "px");
    return piece;
  }));
  setTimeout(() => effects.replaceChildren(), 1900);
}

function blankQuestion() {
  return { prompt: "", image: "", options: ["", "", "", ""], correct: 0 };
}

function editor(message = "", initial = null) {
  draft ??= read(draftKey, initial?.current || { title: defaultQuizTitle, seconds: 20, questions: [blankQuestion()] });
  show("edit", `<section><h1>出題工作台</h1><form id="editor">
    <div class="card">
      <label>每題秒數<input name="seconds" type="number" min="5" max="120" required value="${esc(draft.seconds)}"></label>
    </div>
    <div id="questions">${draft.questions.map((item, index) => `<section class="card" data-question="${index}">
      <div class="editor-card-head"><h2>第 ${index + 1} 題</h2><button type="button" class="secondary" data-delete="${index}" ${draft.questions.length === 1 ? "disabled" : ""}>移除</button></div>
      <label>題目文字（選填）<input name="prompt" maxlength="180" value="${esc(item.prompt)}"></label>
      <div class="editor-grid">
        <label>圖片網址<input name="image" maxlength="500" value="${item.image?.startsWith("data:") ? "" : esc(item.image)}" placeholder="https://…"></label>
        <label>上傳圖片<input type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
      </div>
      <button type="button" class="secondary paste-area">點這裡後按 Ctrl+V 貼上截圖</button>
      <div class="editor-card-head" data-picture>${picture(item.image, "editor-image", "已選取的題目圖片")}${item.image ? '<button type="button" class="secondary" data-clear-image>移除圖片</button>' : ""}</div>
      <div class="option-fields">${item.options.map((option, i) => `<label>選項 ${markers[i]}<input name="option" maxlength="90" value="${esc(option)}" required></label>`).join("")}</div>
      <label>正確答案<select name="correct">${markers.map((letter, i) =>
        `<option value="${i}" ${i === item.correct ? "selected" : ""}>${letter}</option>`).join("")}</select></label>
    </section>`).join("")}</div>
    <div class="actions">
      <button type="button" id="add" class="secondary" ${draft.questions.length >= 20 ? "disabled" : ""}>新增題目</button>
      <button type="submit" class="secondary" value="save" formnovalidate>儲存草稿</button>
      <button type="submit" class="secondary" value="preview">儲存並預覽</button>
      <button type="button" id="load-demo" class="secondary">載入示範</button>
    </div>
    <p id="draft-status" class="status" role="status"></p>
    ${backend ? `<div class="card publisher"><h2>更新問答</h2>
      <div class="actions"><button type="submit" class="primary" value="share">儲存到固定網址</button>
      <button type="button" class="secondary" id="load-current">載入目前上線題目</button></div>
      <p>玩家網址 <a href="${esc(playUrl.href)}">${esc(playUrl.href)}</a></p></div>` : ""}
    <p class="status" role="status">${esc(message)}</p>
  </form>${backend ? '<section class="card"><h2>長期成績</h2><button type="button" class="secondary" id="refresh-history">重新整理成績</button><div id="history" aria-live="polite"></div></section>' : ""}</section>`);
  const form = app.querySelector("#editor");
  const draftStatus = form.querySelector("#draft-status");
  const status = form.querySelector(".status:last-child");
  const cards = [...form.querySelectorAll("[data-question]")];
  const history = app.querySelector("#history");
  const getKey = () => editorKey.trim();
  const historyDate = new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium", timeStyle: "short" });
  function renderHistory(summary) {
    if (!history?.isConnected) return;
    history.innerHTML = `<p>累積完成 ${summary.total} 次</p>` + summary.versions.map(item => {
      const date = item.createdAt ? historyDate.format(item.createdAt) : "既有紀錄";
      const current = summary.current?.id === item.id ? " · 目前版本" : "";
      const accuracy = item.completed ? ` · 平均答對率 ${Math.round(item.average / item.questions * 100)}%` : "";
      return `<details data-version="${esc(item.id)}"><summary>${esc(item.title)} · ${date}${current} · ${item.completed} 次${accuracy}</summary><div></div></details>`;
    }).join("");
    history.querySelectorAll("[data-version]").forEach(item => {
      item.addEventListener("toggle", async () => {
        const content = item.querySelector("div");
        if (!item.open || content.textContent) return;
        content.textContent = "讀取中";
        try {
          const { quiz: definition, report } = await api("/editor/report", { id: item.dataset.version }, getKey());
          content.innerHTML = reportMarkup(report, definition, true);
        } catch (error) {
          content.textContent = error.message;
        }
      });
    });
  }
  async function loadHistory() {
    if (!history) return;
    try {
      renderHistory(await api("/editor", {}, getKey()));
    } catch (error) {
      history.textContent = error.message;
    }
  }
  app.querySelector("#refresh-history")?.addEventListener("click", loadHistory);
  if (initial) renderHistory(initial);
  else if (localEditor) loadHistory();
  let uploads = 0;
  const collect = () => {
    draft.title = defaultQuizTitle;
    draft.seconds = Number(form.elements.seconds.value);
    cards.forEach((card, index) => {
      const item = draft.questions[index];
      item.prompt = card.querySelector('[name="prompt"]').value.trim();
      const url = card.querySelector('[name="image"]').value.trim();
      if (url || !item.image.startsWith("data:")) item.image = url;
      item.options = [...card.querySelectorAll('[name="option"]')].map(input => input.value.trim());
      item.correct = Number(card.querySelector("select").value);
    });
  };
  const refreshEditor = change => {
    if (uploads) { status.textContent = "圖片處理中，請稍候。"; return; }
    collect();
    change();
    editor();
  };
  form.querySelector("#add").onclick = () => refreshEditor(() => draft.questions.push(blankQuestion()));
  form.querySelector("#load-current")?.addEventListener("click", async () => {
    try {
      if (uploads) throw new Error("圖片處理中，請稍候。");
      const summary = await api("/editor", {}, getKey());
      if (!form.isConnected) return;
      if (!summary.current) throw new Error("目前還沒有儲存到固定網址的題目。");
      collect();
      if (draft.questions.some(item => item.prompt || item.image || item.options.some(Boolean)) &&
          !confirm("要用目前上線的題目取代編輯中的內容嗎？")) return;
      draft = summary.current;
      editor("已載入目前上線的題目。", summary);
    } catch (error) {
      status.classList.add("error");
      status.textContent = error.message;
    }
  });
  form.querySelector("#load-demo").onclick = () => {
    if (uploads) return;
    collect();
    if (draft.questions.some(item => item.prompt || item.image || item.options.some(Boolean)) &&
        !confirm("要用示範題目取代目前正在編輯的內容嗎？")) return;
    draft = structuredClone(demo);
    editor("已載入示範題目。");
  };
  cards.forEach((card, index) => {
    card.querySelector("[data-delete]").onclick = () => refreshEditor(() => draft.questions.splice(index, 1));
    const holder = card.querySelector("[data-picture]");
    const clear = () => refreshEditor(() => { draft.questions[index].image = ""; });
    card.querySelector("[data-clear-image]")?.addEventListener("click", clear);
    const fileInput = card.querySelector('[name="file"]');
    async function useImage(file) {
      if (!file) return;
      uploads++;
      try {
        if (file.size > 12 * 1024 * 1024) throw new Error("每張原始圖片須小於 12 MB。");
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        const ratio = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        draft.questions[index].image = canvas.toDataURL("image/webp", 0.7);
        card.querySelector('[name="image"]').value = "";
        holder.innerHTML = picture(draft.questions[index].image, "editor-image", "已選取的題目圖片") +
          '<button type="button" class="secondary" data-clear-image>移除圖片</button>';
        holder.querySelector("[data-clear-image]").onclick = clear;
        status.classList.remove("error");
        status.textContent = "圖片已加入草稿。";
      } catch (error) {
        status.classList.add("error");
        status.textContent = error.message;
      } finally {
        uploads--;
      }
    }
    fileInput.onchange = () => useImage(fileInput.files[0]);
    card.addEventListener("paste", event => {
      const image = Array.from(event.clipboardData?.items || [])
        .find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
      if (!image) return;
      event.preventDefault();
      useImage(image);
    });
  });
  form.onsubmit = async event => {
    event.preventDefault();
    const button = event.submitter;
    const feedback = button.value === "save" ? draftStatus : status;
    try {
      if (uploads) throw new Error("圖片處理中，請稍候。");
      collect();
      if (button.value !== "save") {
        if (draft.questions.some(item => (!item.prompt && !item.image) || item.options.some(option => !option))) {
          throw new Error("每題需有圖片或題目文字，並填寫四個選項。");
        }
        if (draft.questions.some(item => item.image && !safeImage(item.image))) {
          throw new Error("請使用 HTTPS 圖片網址、上傳圖片或貼上截圖。");
        }
      }
      const previous = read(draftKey, null);
      const unchanged = previous && previous.title === draft.title && previous.seconds === draft.seconds &&
        JSON.stringify(previous.questions) === JSON.stringify(draft.questions);
      draft.id = unchanged ? previous.id : "local-" + Date.now().toString(36);
      try { put(draftKey, draft); }
      catch (error) { if (button.value !== "share") throw error; }
      feedback.classList.remove("error");
      feedback.textContent = "草稿已儲存。";
      if (button.value === "preview") {
        const url = new URL(playUrl);
        url.search = "?preview=1";
        location.href = url.href;
      }
      if (button.value === "share") {
        const key = getKey();
        if (!localEditor && !key) throw new Error("請輸入主持人金鑰。");
        button.disabled = true;
        await api("/quiz/save", draft, key);
        status.textContent = "問答已更新，玩家網址維持不變。";
        await loadHistory();
      }
    } catch (error) {
      feedback.classList.add("error");
      feedback.textContent = error.name === "QuotaExceededError" ? "瀏覽器儲存空間不足，請減少圖片大小或數量。" : error.message;
    } finally {
      button.disabled = false;
    }
  };
}

document.querySelector("nav").onclick = event => {
  const page = event.target.closest("[data-go]")?.dataset.go;
  if (!page || page === view || view === "unavailable") return;
  if (["play", "finish"].includes(view) && !confirm(t("離開會中斷這次挑戰，確定離開？"))) return;
  if (page === "home") home();
  if (page === "scores") scores();
  if (page === "edit") location.href = new URL("edit/", playUrl).href;
};

function editorLogin(message = "") {
  show("login", `<section class="card"><h1>主持人登入</h1>
    <form><label>主持人金鑰<input type="password" name="key" required autocomplete="current-password"></label>
      <button type="submit" class="primary">開啟出題工作台</button><p class="status error" role="status">${esc(message)}</p>
    </form></section>`);
  const form = app.querySelector("form");
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    const key = form.elements.key.value.trim();
    button.disabled = true;
    try {
      const summary = await api("/editor", {}, key);
      editorKey = key;
      editor("", summary);
    } catch (error) {
      form.querySelector(".status").textContent = error.message;
      button.disabled = false;
    }
  };
}

function updateLanguage() {
  document.documentElement.lang = language === "en" ? "en" : "zh-Hant";
  document.title = t(homeCopy.siteName);
  document.querySelector("#site-name").textContent = document.title;
  document.querySelector("nav").setAttribute("aria-label", t("主要導覽"));
  document.querySelector('[data-go="home"]').textContent = t("挑戰");
  document.querySelector('[data-go="scores"]').textContent = t("排行榜");
  languageButton.textContent = language === "en" ? "繁中" : "English";
  languageButton.lang = language === "en" ? "zh-Hant" : "en";
}

async function init() {
  if (homeCopy && languageButton) {
    const requested = route.searchParams.get("lang") || read(languageKey, "zh");
    language = english && requested === "en" ? "en" : "zh";
    updateLanguage();
    languageButton.onclick = () => {
      const nickname = app.querySelector('[name="nickname"]')?.value;
      language = language === "en" ? "zh" : "en";
      try { put(languageKey, language); } catch {}
      route.searchParams.set("lang", language);
      history.replaceState(null, "", route);
      updateLanguage();
      if (view === "scores") scores();
      else if (view === "result") showResult();
      else if (view === "unavailable") location.reload();
      else {
        home();
        if (nickname) app.querySelector('[name="nickname"]').value = nickname;
      }
    };
  }
  if (backend && !localEditor) document.querySelector('[data-go="edit"]')?.remove();
  if (dedicatedEditor) {
    if (localEditor) {
      try { editor("", await api("/editor", {})); }
      catch (error) { editor(error.message); }
    } else if (backend) editorLogin();
    else editor();
    return;
  } else if (preview) {
    quiz = read(draftKey, demo);
  } else if (backend) {
    try {
      quiz = await api("/quiz/current");
      connected = true;
    } catch (error) {
      show("unavailable", `<section class="card"><h2>${h("無法開啟問答")}</h2><p class="error">${esc(error.message)}</p><a href="${esc(route.href)}">${h("重新載入")}</a></section>`);
      return;
    }
  }
  home();
}

init();
