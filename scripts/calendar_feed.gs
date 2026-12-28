// Google Apps Script: gives the dashboard every calendar that is ticked in Google Calendar, with its colors.
// Paste into a new project at script.google.com and deploy as a web app. It only reads.
const MONTHS_BACK = 1, MONTHS_AHEAD = 6;     // same as scripts/cal.py
const ZONE = "America/Denver";
// Google's event colors by number. An event with none uses its calendar's color.
const COLORS = { 1: "#7986cb", 2: "#33b679", 3: "#8e24aa", 4: "#e67c73", 5: "#f6bf26", 6: "#f4511e", 7: "#039be5", 8: "#616161", 9: "#3f51b5", 10: "#0b8043", 11: "#d50000" };

function doGet() {
  const now = new Date(), out = [];
  const from = new Date(now.getFullYear(), now.getMonth() - MONTHS_BACK, 1), to = new Date(now.getFullYear(), now.getMonth() + MONTHS_AHEAD + 1, 1);
  const day = d => Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd");
  const time = d => Utilities.formatDate(d, ZONE, "yyyy-MM-dd'T'HH:mm:ssXXX");
  CalendarApp.getAllCalendars().filter(c => c.isSelected() && !c.isHidden()).forEach(c => {
    const base = c.getColor();
    c.getEvents(from, to).forEach(e => {
      if (e.getMyStatus() === CalendarApp.GuestStatus.NO) return;      // invitations you declined
      const all = e.isAllDayEvent();
      out.push({ title: e.getTitle() || "Busy", allDay: all, place: e.getLocation() || "", color: COLORS[e.getColor()] || base,
        start: all ? day(e.getAllDayStartDate()) : time(e.getStartTime()), end: all ? day(e.getAllDayEndDate()) : time(e.getEndTime()) });
    });
  });
  return ContentService.createTextOutput(JSON.stringify({ events: out })).setMimeType(ContentService.MimeType.JSON);
}
