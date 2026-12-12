import {api} from "./nfc.js";

const $ = id => document.getElementById(id);
const fields = {role_name: "roleName", system_prompt: "systemPrompt", response_style: "responseStyle", forbidden_rules: "forbiddenRules"};
const decisions = {approved: "通过", pending: "待审", blocked: "屏蔽"};
let key = "";

function request(path, data) {
  const headers = {"X-Admin-Token": key};
  return api("/api/admin/" + path, data ? {
    method: "POST", headers: {...headers, "Content-Type": "application/json"}, body: JSON.stringify(data)
  } : {headers});
}

function element(name, text, className = "") {
  const node = document.createElement(name);
  node.className = className;
  node.textContent = text;
  return node;
}

function sessionCard(s) {
  const card = element("article", "", "session-card");
  const date = new Date(s.created_at).toLocaleString("zh-CN");
  const meta = element("div", "", "row spaced caption");
  meta.append(element("span", s.venue_name + " · " + date),
    element("span", [s.intent, s.emotion, s.safety === "pass" ? "检查通过" : "已拦截"].join(" · ")));
  const actions = element("div", "", "row");
  const link = element("a", "打开纪念页 ↗", "subtle");
  link.href = "/b/" + encodeURIComponent(s.blessing_page_slug);
  link.target = "_blank";
  link.rel = "noopener";
  if (s.review_status === "approved" && s.safety === "pass") actions.append(link);
  for (const [status, label] of Object.entries(decisions)) {
    const button = element("button", label, "button ghost");
    button.setAttribute("aria-pressed", String(status === s.review_status));
    button.disabled = status === s.review_status;
    button.onclick = async () => {
      for (const control of actions.querySelectorAll("button")) control.disabled = true;
      try {
        await request("sessions/" + encodeURIComponent(s.id) + "/review", {review_status: status});
        await refresh();
      } catch (error) {
        actions.replaceWith(element("p", error.message + "，刷新后重试。", "error"));
      }
    };
    actions.append(button);
  }
  card.append(meta, element("h3", s.asr_text), element("p", s.ai_reply_text, "caption"), actions);
  return card;
}

async function refresh() {
  $("adminMessage").textContent = "";
  const [{stats}, {sessions}] = await Promise.all([request("stats"), request("sessions?limit=30")]);
  const metrics = {"全部心愿": stats.total_sessions, "检查通过": stats.safe_sessions,
    "被拦截": stats.blocked_sessions, "审核通过": stats.approved_sessions};
  $("stats").replaceChildren(...Object.entries(metrics).map(([name, count]) => {
    const metric = element("div", name);
    metric.append(element("strong", count));
    return metric;
  }));
  $("intents").textContent = stats.top_intents.map(x => x.intent + " " + x.count).join("   ·   ");
  $("sessions").replaceChildren(...(sessions.length ? sessions.map(sessionCard) : [element("p", "暂无心愿", "caption")]));
}

async function promptSettings(save = false) {
  $("savePromptBtn").disabled = $("adminVenue").disabled = true;
  let ready = false;
  try {
    const data = save ? Object.fromEntries(Object.entries(fields).map(([name,id]) => [name, $(id).value])) : undefined;
    const response = await request("prompts/" + $("adminVenue").value, data);
    if (!save) {
      for (const [name,id] of Object.entries(fields)) $(id).value = response.prompt[name];
    }
    ready = true;
    $("promptStatus").textContent = save ? "已保存 · " + response.version : response.prompt.version;
  } catch (error) {
    $("promptStatus").textContent = error.message;
    if (!save) for (const id of Object.values(fields)) $(id).value = "";
  } finally {
    $("savePromptBtn").disabled = !save && !ready;
    $("adminVenue").disabled = false;
  }
}

$("auth").onsubmit = async event => {
  event.preventDefault();
  key = $("adminToken").value.trim();
  $("adminToken").value = "";
  $("loadBtn").disabled = true;
  try {
    const {venues} = await api("/api/venues");
    $("adminVenue").replaceChildren(...venues.map(v => new Option(v.name, v.id)));
    await refresh();
    $("login").hidden = true;
    $("dashboard").hidden = false;
    await promptSettings();
  } catch (error) {
    key = "";
    $("adminMessage").textContent = error.message;
  } finally {
    $("loadBtn").disabled = false;
  }
};
$("adminVenue").onchange = () => promptSettings();
$("savePromptBtn").onclick = () => promptSettings(true);
$("refresh").onclick = () => refresh().catch(error => { $("adminMessage").textContent = error.message; });
$("logout").onclick = () => { key = ""; location.reload(); };
window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
