"use strict";
// Google Tasks, both ways (see google.js for the key). The lists are only ever held in memory.
const TODO_MS = 60 * 1000;             // how often the open To-do page looks for changes
const TASKS_API = "https://tasks.googleapis.com/tasks/v1/";
const SETTLE_MS = 10 * 1000;           // Google can take a moment to show a change it has accepted
const todo = { lists: null, pick: null, ticked: {}, busy: {}, open: {}, edits: 0, loading: false, trouble: "", at: 0 };

async function loadTodo() {
  if (todo.loading || !readGoogleKey()) return;
  todo.loading = true;
  const edits = todo.edits;
  try {
    const lists = await Promise.all((await googlePages(TASKS_API + "users/@me/lists?maxResults=100")).map(async l => ({ id: l.id, title: l.title, tasks: await googlePages(TASKS_API + "lists/" + encodeURIComponent(l.id) + "/tasks?showCompleted=false&maxResults=100") })));
    if (edits === todo.edits) {        // something tapped while this was loading is newer than what came back
      todo.lists = lists;
      todo.at = Date.now();
      todo.trouble = "";
      // Unchecked again on the phone
      lists.forEach(l => l.tasks.forEach(t => { if (todo.ticked[t.id] && Date.now() - todo.ticked[t.id].at > SETTLE_MS) delete todo.ticked[t.id]; }));
    }
    health.note("todo", true);
  } catch (e) { todo.trouble = e.message === "signin" ? "signin" : "load"; health.note("todo", false, e.message); }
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
    await googleApi(TASKS_API + "lists/" + encodeURIComponent(list.id) + "/tasks/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ status: undo ? "needsAction" : "completed" }) });
    todo.edits++;
  } catch (e) {
    todo.trouble = e.message === "signin" ? "signin" : "save";
    mark(undo);
  }
  delete todo.busy[id];
}

const todoList = () => todo.lists && (todo.lists.find(l => l.id === todo.pick) || todo.lists[0]);
const openTasks = l => l.tasks.map(t => t.notes ? { ...t, notes: t.notes.trim() } : t).filter(t => !todo.ticked[t.id] && (t.title || t.notes));
// Subtasks are counted on their parent's row instead.
function topCount(l) {
  const all = todoRows(l), ids = new Set(all.map(t => t.id));
  return all.filter(t => !todo.ticked[t.id] && !ids.has(t.parent)).length;
}
// The order they are in on the phone, with each subtask under its parent.
function todoRows(l) {
  const all = openTasks(l).concat(Object.values(todo.ticked).filter(x => x.list === l.id).map(x => x.task));
  const by = (a, b) => a.position < b.position ? -1 : a.position > b.position ? 1 : 0, ids = new Set(all.map(t => t.id));
  return all.filter(t => !ids.has(t.parent)).sort(by).flatMap(t => [t, ...all.filter(c => c.parent === t.id).sort(by)]);
}
// Google keeps two dates: the day you plan to do a task ("due" in its data) and the deadline. It shares no times and no stars.
const plannedDay = t => t.due ? t.due.slice(0, 10) : "";
const deadlineDay = t => t.deadline && t.deadline.date && t.deadline.date.year ? t.deadline.date.year + "-" + pad(t.deadline.date.month) + "-" + pad(t.deadline.date.day) : "";
function dayWords(d) {
  const now = isoDay(new Date());
  return d === now ? "today" : d === addDays(now, 1) ? "tomorrow" : d === addDays(now, -1) ? "yesterday" : weekday(d) + ", " + shortDate(d);
}
function taskDates(t) {
  const now = isoDay(new Date()), line = (d, ahead, past) => !d ? "" : "<span" + (d < now ? ' class="alert"' : d === now ? ' class="now"' : ' class="soft"') + ">" + (d < now ? past : ahead) + dayWords(d) + "</span>";
  return line(deadlineDay(t), "Due ", "Was due ") + line(plannedDay(t), "Planned for ", "Was planned for ");
}
function subtaskLine(subs, open) {
  const left = subs.filter(t => !todo.ticked[t.id]), now = isoDay(new Date()), late = left.filter(t => [plannedDay(t), deadlineDay(t)].some(d => d && d <= now)).length;
  return '<span class="fold">' + (left.length ? (open ? "Hide " : "") + left.length + (left.length === 1 ? " subtask" : " subtasks") : "All subtasks done") + (late && !open ? ', <span class="alert">' + late + " for today or earlier</span>" : "") + (open ? " ▴" : " ▾") + "</span>";
}
// The circle checks a task off. The name opens its subtasks or long note, or checks it off when it has neither.
function taskRow(t, subs, isSub) {
  const on = !!todo.ticked[t.id], open = !!todo.open[t.id], long = t.title && t.notes && (t.notes.length > 100 || t.notes.split("\n").length > 2), folds = subs.length || long, id = esc(t.id);
  return '<div class="task' + (isSub ? " sub" : "") + (on ? " done" : "") + '"><button class="tick" role="checkbox" aria-checked="' + on + '" aria-label="' + esc(t.title || t.notes) + '" data-task="' + id + '"><i><svg viewBox="0 0 24 24"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg></i></button><button class="what" ' +
    (folds ? 'data-fold="' + id + '" aria-expanded="' + open + '"' : 'data-task="' + id + '"') + '><span class="name"><span class="title">' + esc(t.title || t.notes) + "</span>" + (t.title && t.notes ? '<small class="' + (open ? "all" : "") + '">' + esc(t.notes) + "</small>" : "") +
    (subs.length ? subtaskLine(subs, open) : long ? '<span class="fold">' + (open ? "Show less ▴" : "Show more ▾") + "</span>" : "") + '</span><span class="when">' + (on ? '<span class="soft">Done, tap ' + (folds ? "the circle " : "") + "to undo</span>" : taskDates(t)) + "</span></button></div>";
}

function renderTodo() {
  const el = $("todo"), key = readGoogleKey(), list = todoList();
  const again = "Google needs you to sign in again. Run the Google setup on the laptop.";
  el.classList.toggle("many", !!list && todo.lists.length > 1);
  if (!key || !list) {
    el.innerHTML = '<div class="panel">' + (!key ? "The to-do list is not connected on this screen" : todo.trouble === "signin" ? again : todo.trouble ? "Could not reach Google Tasks. Trying again every minute." : todo.lists ? "There are no lists in Google Tasks yet" : "Loading your list") + "</div>";
    return;
  }
  const old = el.querySelector(".tasks"), top = old && old.dataset.list === list.id ? old.scrollTop : 0, side = el.querySelector(".list"), sideTop = side ? side.scrollTop : 0;
  const rows = todoRows(list), ids = new Set(rows.map(t => t.id)), tops = rows.filter(t => !ids.has(t.parent)), left = topCount(list);
  const trouble = { signin: again, load: "Could not reach Google Tasks. This is the list from " + timeOf(todo.at) + ".", save: "That change could not be saved. Please try again." }[todo.trouble];
  el.innerHTML = (todo.lists.length > 1 ? '<div class="panel list">' + todo.lists.map(l => '<button data-tasklist="' + esc(l.id) + '"' + (l === list ? " aria-current" : "") + "><span>" + esc(l.title) + '</span><span class="val soft num">' + (topCount(l) || "") + "</span></button>").join("") + "</div>" : "") +
    '<div class="panel todobox"><header><h1>' + esc(list.title) + '</h1><span class="soft">' + (left ? left + " to do" : "") + "</span></header>" + (trouble ? '<p class="old">' + esc(trouble) + "</p>" : "") +
    '<div class="tasks" data-list="' + esc(list.id) + '">' + (tops.map(t => {
      const subs = rows.filter(c => c.parent === t.id);
      return taskRow(t, subs, false) + (todo.open[t.id] ? subs.map(c => taskRow(c, [], true)).join("") : "");
    }).join("") || '<p class="none soft">Nothing to do. Add something in Google Tasks on your phone.</p>') + "</div></div>";
  el.querySelector(".tasks").scrollTop = top;
  if (todo.lists.length > 1) el.querySelector(".list").scrollTop = sideTop;
}
