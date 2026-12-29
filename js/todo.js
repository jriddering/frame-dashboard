"use strict";
// Google Tasks, both ways. The key comes from scripts/setup_todo.py and stays in this browser; it opens tasks and nothing else.
// The lists are only ever held in memory.
const TODO_MS = 60 * 1000;             // how often the open To-do page looks for changes
const TASKS_API = "https://tasks.googleapis.com/tasks/v1/";
const SETTLE_MS = 10 * 1000;           // Google can take a moment to show a change it has accepted
const todo = { lists: null, pick: null, ticked: {}, busy: {}, edits: 0, loading: false, trouble: "", at: 0, token: "", until: 0 };

function readTodoKey() { try { return JSON.parse(localStorage.getItem("todoKey")); } catch (e) { return null; } }
async function importTodoKey() {
  if (!/; wv\)/.test(navigator.userAgent)) return;      // only the frame ever receives the key
  try {
    const k = await (await fetch("http://127.0.0.1:8772/todo.json")).json();
    if (!k.refresh_token) return;
    localStorage.setItem("todoKey", JSON.stringify(k));
    todo.token = "";
    await fetch("http://127.0.0.1:8772/saved");
  } catch (e) { /* normal: nothing is being sent */ }
}

async function todoToken() {
  if (todo.token && Date.now() < todo.until) return todo.token;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", ...readTodoKey() }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error === "invalid_grant" ? "signin" : "google");
  todo.until = Date.now() + (j.expires_in - 60) * 1000;
  return todo.token = j.access_token;
}
async function tasksApi(path, options, again) {
  const r = await fetch(TASKS_API + path, { cache: "no-store", ...options, headers: { Authorization: "Bearer " + await todoToken(), "Content-Type": "application/json" } });
  if (r.status === 401 && !again) { todo.token = ""; return tasksApi(path, options, true); }
  if (!r.ok) throw new Error("google");
  return r.json();
}
async function allPages(path) {
  let items = [], page = "";
  do {
    const j = await tasksApi(path + (path.includes("?") ? "&" : "?") + "maxResults=100" + (page && "&pageToken=" + encodeURIComponent(page)));
    items = items.concat(j.items || []);
    page = j.nextPageToken;
  } while (page);
  return items;
}

async function loadTodo() {
  if (todo.loading || !readTodoKey()) return;
  todo.loading = true;
  const edits = todo.edits;
  try {
    const lists = await Promise.all((await allPages("users/@me/lists")).map(async l => ({ id: l.id, title: l.title, tasks: await allPages("lists/" + encodeURIComponent(l.id) + "/tasks?showCompleted=false") })));
    if (edits === todo.edits) {        // something tapped while this was loading is newer than what came back
      todo.lists = lists;
      todo.at = Date.now();
      todo.trouble = "";
      // Unchecked again on the phone
      lists.forEach(l => l.tasks.forEach(t => { if (todo.ticked[t.id] && Date.now() - todo.ticked[t.id].at > SETTLE_MS) delete todo.ticked[t.id]; }));
    }
  } catch (e) { todo.trouble = e.message === "signin" ? "signin" : "load"; }
  todo.loading = false;
  if (tab === "todo") renderTodo();
}

// Checked items stay in place, crossed out, until you leave the page, so a wrong tap can be undone.
async function tickTask(id) {
  const list = todoList(), task = todoRows(list).find(t => t.id === id);
  if (!task || todo.busy[id]) return;
  const undo = !!todo.ticked[id];
  const mark = on => {
    if (on) todo.ticked[id] = { list: list.id, task, at: Date.now() };
    else {
      delete todo.ticked[id];
      const now = todo.lists.find(l => l.id === list.id);
      if (now && !now.tasks.some(t => t.id === id)) now.tasks.push(task);
    }
    todo.edits++;
    if (tab === "todo") renderTodo();
  };
  todo.busy[id] = true;
  mark(!undo);
  try {
    await tasksApi("lists/" + encodeURIComponent(list.id) + "/tasks/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ status: undo ? "needsAction" : "completed" }) });
    todo.edits++;
  } catch (e) {
    todo.trouble = e.message === "signin" ? "signin" : "save";
    mark(undo);
  }
  delete todo.busy[id];
}

const todoList = () => todo.lists && (todo.lists.find(l => l.id === todo.pick) || todo.lists[0]);
const openTasks = l => l.tasks.filter(t => !todo.ticked[t.id] && (t.title || t.notes));
// The order they are in on the phone, with each subtask under its parent.
function todoRows(l) {
  const all = openTasks(l).concat(Object.values(todo.ticked).filter(x => x.list === l.id).map(x => x.task));
  const by = (a, b) => a.position < b.position ? -1 : a.position > b.position ? 1 : 0, ids = new Set(all.map(t => t.id));
  return all.filter(t => !ids.has(t.parent)).sort(by).flatMap(t => [t, ...all.filter(c => c.parent === t.id).sort(by)]);
}
function dueText(t) {
  if (!t.due) return "";
  const d = t.due.slice(0, 10), now = isoDay(new Date());
  if (d < now) return '<span class="alert">Was due ' + shortDate(d) + "</span>";
  return d === now ? '<span class="now">Today</span>' : '<span class="soft">' + (d === addDays(now, 1) ? "Tomorrow" : weekday(d) + ", " + shortDate(d)) + "</span>";
}

function renderTodo() {
  const el = $("todo"), key = readTodoKey(), list = todoList();
  const again = "Google needs you to sign in again. Run the To-do setup on the laptop.";
  el.classList.toggle("many", !!list && todo.lists.length > 1);
  if (!key || !list) {
    el.innerHTML = '<div class="panel">' + (!key ? "The to-do list is not connected on this screen" : todo.trouble === "signin" ? again : todo.trouble ? "Could not reach Google Tasks. Trying again every minute." : todo.lists ? "There are no lists in Google Tasks yet" : "Loading your list") + "</div>";
    return;
  }
  const old = el.querySelector(".tasks"), top = old && old.dataset.list === list.id ? old.scrollTop : 0, side = el.querySelector(".list"), sideTop = side ? side.scrollTop : 0;
  const rows = todoRows(list), left = openTasks(list).length, ids = new Set(rows.map(t => t.id));
  const trouble = { signin: again, load: "Could not reach Google Tasks. This is the list from " + timeOf(todo.at) + ".", save: "That change could not be saved. Please try again." }[todo.trouble];
  el.innerHTML = (todo.lists.length > 1 ? '<div class="panel list">' + todo.lists.map(l => '<button data-tasklist="' + esc(l.id) + '"' + (l === list ? " aria-current" : "") + "><span>" + esc(l.title) + '</span><span class="val soft num">' + (openTasks(l).length || "") + "</span></button>").join("") + "</div>" : "") +
    '<div class="panel todobox"><header><h1>' + esc(list.title) + '</h1><span class="soft">' + (left ? left + " to do" : "") + "</span></header>" + (trouble ? '<p class="old">' + esc(trouble) + "</p>" : "") +
    '<div class="tasks" data-list="' + esc(list.id) + '">' + (rows.map(t => {
      const on = !!todo.ticked[t.id];
      return '<button role="checkbox" aria-checked="' + on + '" data-task="' + esc(t.id) + '"' + (ids.has(t.parent) ? ' class="sub"' : "") + '><i><svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></i><span class="what">' + esc(t.title || t.notes) + (t.title && t.notes ? "<small>" + esc(t.notes) + "</small>" : "") + "</span>" + (on ? '<span class="soft">Done, tap to undo</span>' : dueText(t)) + "</button>";
    }).join("") || '<p class="none soft">Nothing to do. Add something in Google Tasks on your phone.</p>') + "</div></div>";
  el.querySelector(".tasks").scrollTop = top;
  if (todo.lists.length > 1) el.querySelector(".list").scrollTop = sideTop;
}
