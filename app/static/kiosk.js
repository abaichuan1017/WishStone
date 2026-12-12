import {renderArt, renderTags} from "./art.js";
import {HoldRecorder} from "./recorder.js";
import {api, post, writeAndVerify} from "./nfc.js";

const $ = id => document.getElementById(id);
let venues, venue, session, current = 0, preview = 0;
let nfc, design, writing, timer, recordingStarted, idleHint;
let busy = false, canRecord = false;
const locked = () => Boolean(session?.nfc_bindings?.length);

function message(text, error = false) {
  const box = $("textEntry").open ? $("textError") : $("status");
  box.textContent = text;
  box.hidden = !text;
  box.classList.toggle("error", error);
}

function updateControls() {
  const holding = recorder.phase !== "idle";
  const pending = busy || holding || !venue;
  $("recordBtn").disabled = busy || !canRecord || !venue;
  $("wishInput").readOnly = busy;
  for (const id of ["typeBtn", "submitBtn", "venueSelect", "resetBtn", "nfcBtn",
    "writeNfcBtn", "copyNfcBtn", "registerBtn", "designBtn"]) {
    $(id).disabled = pending;
  }
  $("prev").disabled = $("next").disabled = pending || locked();
  $("choose").disabled = pending || locked();
  for (const button of document.querySelectorAll("[data-open], .souvenir-card")) {
    button.disabled = busy || holding;
  }
}

async function run(work) {
  if (busy || recorder.phase !== "idle" || !venue) return;
  busy = true;
  updateControls();
  message("");
  try {
    await work();
  } catch (error) {
    if ($("handoff").open) $("actionStatus").textContent = error.message;
    else message(error.message, true);
  } finally {
    busy = false;
    updateControls();
  }
}

function openDialog(dialog) {
  document.querySelector("dialog[open]")?.close();
  if (dialog === $("textEntry")) $("textError").textContent = "";
  dialog.showModal();
  if (dialog === $("movie")) {
    const video = dialog.querySelector("video");
    $("videoStatus").textContent = "";
    video.onerror = () => { $("videoStatus").textContent = "短片无法加载，请检查演示视频文件。"; };
    if (!video.src) video.src = "/wishstone.mp4";
    video.play().catch(() => {}); // Native controls remain available if autoplay is blocked.
  }
}
for (const button of document.querySelectorAll("[data-open]")) {
  button.addEventListener("click", () => openDialog($(button.dataset.open)));
}
for (const dialog of document.querySelectorAll("dialog")) {
  const close = document.createElement("button");
  close.className = "round close";
  close.setAttribute("aria-label", "关闭");
  close.innerHTML = '<svg aria-hidden="true"><use href="#close"/></svg>';
  close.onclick = () => { if (!busy || writing) dialog.close(); };
  dialog.append(close);
  dialog.addEventListener("click", e => {
    if (e.target === dialog && (!busy || writing)) {
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
    }
  });
  dialog.addEventListener("cancel", event => {
    if (busy && !writing) event.preventDefault();
  });
}
$("movie").addEventListener("close", () => $("movie").querySelector("video").pause());
$("handoff").addEventListener("close", () => writing?.abort());

function renderExhibit(index) {
  current = index;
  const item = venue.souvenirs[index];
  renderArt($("heroArt"), item);
  $("selectedName").textContent = item.name;
  $("selectedReason").textContent = session ? session.selected_souvenir.reason : item.subtitle;
  $("prev").hidden = $("next").hidden = venue.souvenirs.length < 2 || locked();
  [...$("souvenirGrid").children].forEach((button, i) => {
    button.classList.toggle("chosen", !!session && current === i);
  });
}

function renderGallery() {
  $("souvenirGrid").replaceChildren(...venue.souvenirs.map((item, index) => {
    const card = document.createElement("button");
    card.className = "souvenir-card";
    card.innerHTML = `
      <span class="number"></span><span class="object" aria-hidden="true"></span>
      <span class="card-caption"><span><strong></strong><small></small></span>
      <svg aria-hidden="true"><use href="#arrow"/></svg></span>`;
    const art = card.querySelector(".object");
    art.id = "collection-" + index;
    renderArt(art, item);
    card.querySelector(".number").textContent = String(index + 1).padStart(2, "0");
    card.querySelector("strong").textContent = item.name;
    card.querySelector("small").textContent = item.subtitle;
    card.onclick = () => {
      preview = index;
      renderArt($("pieceArt"), item);
      renderTags($("pieceTags"), item.intents);
      $("pieceTitle").textContent = item.name;
      $("pieceText").textContent = item.description;
      $("pieceMaterial").textContent = "参考材质 · " + item.material;
      $("choose").textContent = locked() ? "已绑定，无法更换" : !session ? "回到展厅许愿" : current === index ? "查看我的心愿" : "选这一件";
      openDialog($("piece"));
    };
    return card;
  }));
}

function changePiece(index) {
  if (!session) return renderExhibit(index);
  if (locked() || current === index) return;
  run(async () => {
    const data = await post(`/api/sessions/${session.slug}/souvenir`, {souvenir_sku: venue.souvenirs[index].sku});
    renderSession(data.session);
  });
}
$("prev").onclick = () => changePiece((current + venue.souvenirs.length - 1) % venue.souvenirs.length);
$("next").onclick = () => changePiece((current + 1) % venue.souvenirs.length);
$("choose").onclick = () => {
  $("piece").close();
  changePiece(preview);
  $("experience").scrollIntoView();
  $(session ? "result" : "intro").focus({preventScroll: true});
};

function clearHandoff() {
  nfc = design = null;
  $("nfcPanel").hidden = $("designPanel").hidden = true;
  $("nfcUrl").value = $("nfcUid").value = "";
  $("actionStatus").textContent = $("designPrompt").textContent = "";
  $("nfcPanel").querySelector("details").open = false;
}

function reset() {
  recorder.cancel();
  writing?.abort();
  session = null;
  clearHandoff();
  $("experience").classList.remove("has-wish");
  $("result").hidden = true;
  $("intro").hidden = false;
  $("wishInput").value = $("recognizedWish").textContent = $("replyText").textContent = "";
  $("blessingLink").removeAttribute("href");
  $("intentTags").replaceChildren();
  $("charCount").textContent = "0 / 1000";
  message("");
  renderExhibit(0);
  updateControls();
}

function renderVenue() {
  venue = venues.find(v => v.id === $("venueSelect").value);
  $("venueTheme").textContent = venue.theme;
  $("example").hidden = !venue.example;
  $("venueDescription").textContent = venue.description;
  renderGallery();
  reset();
}

function renderSession(data) {
  clearHandoff();
  session = data;
  $("intro").hidden = true;
  $("result").hidden = false;
  $("experience").classList.add("has-wish");
  $("recognizedWish").textContent = session.asr.text;
  $("replyText").textContent = session.ai_reply_text;
  $("blessingLink").href = session.blessing_page_url;
  renderTags($("intentTags"), session.intent.labels.map(item => item.label));
  $("classificationHint").textContent = locked() ? "款式已绑定" : venue.souvenirs.length < 2 ? "" :
    session.intent.needs_confirmation ? "请确认推荐款式，也可以换一件。" : "用左右箭头更换纪念品";
  $("designBtn").hidden = !session.selected_souvenir.customizable;
  renderExhibit(venue.souvenirs.findIndex(item => item.sku === session.selected_souvenir.sku));
}

function createWish(audio) {
  return run(async () => {
    const fields = {venue_id: venue.id, device_id: venue.device_id};
    let data;
    if (audio) {
      message("正在转写心愿…");
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.append(name, value);
      const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
      form.append("audio", audio, "wish." + ext);
      data = await api("/api/sessions", {method: "POST", body: form});
    } else {
      const text = $("wishInput").value.trim();
      if (!text) throw new Error("先写下你的心愿吧。");
      data = await post("/api/sessions", {...fields, user_text: text});
      $("textEntry").close();
    }
    message("");
    renderSession(data.session);
    $("experience").scrollIntoView();
    $("result").focus({preventScroll: true});
  });
}

const recorder = new HoldRecorder({
  onState(phase) {
    const active = phase === "recording";
    $("experience").classList.toggle("listening", active);
    $("recordBtn").setAttribute("aria-pressed", String(active));
    $("waveform").hidden = $("recordTimer").hidden = !active;
    $("recordLabel").textContent = active ? "松开结束" : phase === "requesting" ? "请允许录音" : "按住说话";
    $("recordHint").textContent = active ? "正在聆听" : idleHint;
    if (phase === "requesting") message("");
    clearInterval(timer);
    if (active) {
      recordingStarted = performance.now();
      $("recordTimer").textContent = "00:00";
      timer = setInterval(() => {
        const seconds = Math.min(60, Math.floor((performance.now() - recordingStarted) / 1000));
        $("recordTimer").textContent = seconds === 60 ? "01:00" : "00:" + String(seconds).padStart(2, "0");
      }, 200);
    }
    updateControls();
  },
  onAudio: createWish,
  onError: error => message(error.message, true)
});

const record = $("recordBtn");
record.onpointerdown = event => {
  if (busy || event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  record.setPointerCapture(event.pointerId);
  recorder.start();
};
record.onpointerup = event => { if (event.isPrimary) recorder.stop(); };
record.onpointercancel = event => { if (event.isPrimary) recorder.cancel(); };
record.onlostpointercapture = () => { if (recorder.holding) recorder.cancel(); };
record.oncontextmenu = event => event.preventDefault();
record.onkeydown = event => {
  if ([" ", "Enter"].includes(event.key)) {
    event.preventDefault();
    if (!event.repeat && !busy) recorder.start();
  }
};
record.onkeyup = event => { if ([" ", "Enter"].includes(event.key)) recorder.stop(); };
record.onblur = () => { if (recorder.holding) recorder.cancel(); };
window.addEventListener("blur", () => recorder.cancel());
function suspend() {
  recorder.cancel();
  writing?.abort();
  $("movie").querySelector("video").pause();
}
document.addEventListener("visibilitychange", () => { if (document.hidden) suspend(); });
window.addEventListener("pagehide", suspend);
$("wishForm").onsubmit = event => { event.preventDefault(); createWish(); };
$("wishInput").oninput = () => {
  $("charCount").textContent = $("wishInput").value.length + " / 1000";
  $("textError").textContent = "";
};
$("resetBtn").onclick = () => {
  reset();
  $("experience").scrollIntoView();
  (canRecord ? record : $("typeBtn")).focus({preventScroll: true});
};
$("venueSelect").onchange = renderVenue;

$("nfcBtn").onclick = () => run(async () => {
  clearHandoff();
  $("handoffTitle").textContent = "写入纪念品";
  openDialog($("handoff"));
  $("actionStatus").textContent = "正在获取链接…";
  const data = await api(`/api/sessions/${session.slug}/nfc`);
  nfc = data.nfc;
  $("nfcPanel").hidden = false;
  $("nfcUrl").value = nfc.url;
  $("nfcNotice").textContent = nfc.public_url_configured
    ? "将链接写到纪念品的空白贴纸上。开始登记后，款式将锁定。"
    : "这是本机预览链接。写入贴纸前，请先配置手机可访问的纪念页地址。";
  $("writeNfcBtn").hidden = !("NDEFReader" in window) || !nfc.public_url_configured;
  $("actionStatus").textContent = locked() ? "这份心愿已有绑定记录。" : "链接已准备好，尚未写入标签。";
});
$("copyNfcBtn").onclick = () => run(async () => {
  if (!navigator.clipboard) {
    $("nfcUrl").select();
    throw new Error("请手动复制选中的链接。");
  }
  await navigator.clipboard.writeText(nfc.url);
  $("actionStatus").textContent = "链接已复制。";
});
function lockChoice(binding) {
  session.nfc_bindings = [binding];
  $("classificationHint").textContent = "款式已绑定";
  $("prev").hidden = $("next").hidden = true;
}
$("writeNfcBtn").onclick = () => run(async () => {
  writing = new AbortController();
  $("cancelNfcBtn").hidden = false;
  try {
    const progress = text => { $("actionStatus").textContent = text; };
    const data = await writeAndVerify(nfc, session, progress, writing.signal, lockChoice);
    $("actionStatus").textContent = data.binding.verification;
  } finally {
    writing = null;
    $("cancelNfcBtn").hidden = true;
  }
});
$("cancelNfcBtn").onclick = () => writing?.abort();
$("nfcRegisterForm").onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const data = await post("/api/nfc/bind", {
      blessing_session_id: session.id, souvenir_sku: session.selected_souvenir.sku, nfc_uid: $("nfcUid").value.trim()
    });
    lockChoice(data.binding);
    $("actionStatus").textContent = data.binding.verification;
  });
};
$("designBtn").onclick = () => run(async () => {
  clearHandoff();
  $("handoffTitle").textContent = "3D 设计任务";
  openDialog($("handoff"));
  $("actionStatus").textContent = "正在准备设计任务…";
  const data = await post("/api/design-jobs", {slug: session.slug});
  design = data.job;
  $("designPanel").hidden = false;
  $("designPrompt").textContent = design.prompt;
  $("designNotice").textContent = design.notice;
  $("actionStatus").textContent = "";
});
$("downloadDesignBtn").onclick = () => {
  if (!design) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(design, null, 2)], {type: "application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = design.id + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

async function init() {
  for (let i = 0; i < 24; i++) {
    const spark = document.createElement("i");
    const angle = i * 2.4;
    const radius = 33 + i % 6 * 3.5;
    spark.style.cssText = `left:${50 + radius * Math.cos(angle)}%;top:${50 + radius * Math.sin(angle)}%;animation-delay:-${i * 0.83}s`;
    $("lights").append(spark);
  }
  for (let i = 0; i < 15; i++) $("waveform").append(document.createElement("i"));
  try {
    const [catalog, health] = await Promise.all([api("/api/venues"), api("/api/health")]);
    venues = catalog.venues;
    if (!venues.length) throw new Error("没有可用场景，请检查场景配置。");
    $("venueSelect").replaceChildren(...venues.map(v => new Option(v.name, v.id)));
    $("catalogNotice").textContent = catalog.notice;
    const asr = health.asr === "configured";
    canRecord = !!(asr && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    if (!canRecord) {
      $("controls").classList.add("text-first");
      $("typeBtn").className = "button primary";
      record.className = "button ghost";
      idleHint = asr ? "当前浏览器无法录音，请用文字许愿" : "语音服务未配置，可以先写下心愿";
    } else idleHint = "按住录音，松开结束 · 最长 60 秒";
    $("recordHint").textContent = idleHint;
    $("deviceStatus").textContent = `WishStone ${health.version}\n语音转写 · ${asr ? "已配置，待录音验证" : "未配置"}\n心愿分类 · 本地规则\n3D 定制 · 设计任务\n纪念页地址 · ${health.public_url_configured ? "已配置" : "仅本机预览"}`;
    renderVenue();
  } catch (error) {
    message(error.message || "场景加载失败，请刷新重试。", true);
    $("deviceStatus").textContent = "未能连接场景服务";
  }
}
init();
