import {renderArt, renderTags} from "./art.js";
import {api} from "./nfc.js";

const $ = id => document.getElementById(id);
async function load() {
  try {
    const slug = window.location.pathname.split("/").filter(Boolean).pop();
    const {session} = await api(`/api/sessions/${encodeURIComponent(slug)}`);
    const item = session.selected_souvenir;
    $("venueTitle").textContent = session.venue_name;
    $("date").dateTime = session.created_at;
    $("date").textContent = new Date(session.created_at).toLocaleDateString("zh-CN", {
      year: "numeric", month: "2-digit", day: "2-digit"
    });
    $("wishText").textContent = session.asr_text;
    $("replyText").textContent = session.ai_reply_text;
    renderTags($("memoryTags"), session.intent.labels.map(item => item.label));
    if (session.user_audio_url) {
      $("wishAudio").src = session.user_audio_url;
      $("wishAudio").hidden = false;
    }
    if (item) {
      renderArt($("memoryArt"), item);
      $("souvenirName").textContent = item.name;
    } else {
      $("medallion").hidden = true;
    }
    $("loadState").hidden = true;
    $("memoryContent").hidden = $("saveArea").hidden = false;
    $("saveCard").onclick = saveCard;
  } catch (error) {
    $("loadState").textContent = error.message || "暂时无法打开这份心愿";
  }
}
load();

// Render only the visible text and local illustration. No link, UID, audio or EXIF.
async function saveCard() {
  const save = $("saveCard");
  save.disabled = true;
  try {
    const {makeCard} = await import("./card.js");
    const blob = await makeCard({
      venue: $("venueTitle").textContent, date: $("date").textContent,
      title: $("souvenirName").textContent, art: $("memoryArt").firstElementChild,
      wish: $("wishText").textContent, reply: $("replyText").textContent
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = "WishStone.png";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $("saveStatus").textContent = "已生成图片，含心愿文字和祝福。";
  } catch {
    $("saveStatus").textContent = "暂时无法生成图片，请用浏览器截图保存。";
  } finally {
    save.disabled = false;
  }
}
