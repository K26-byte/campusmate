// Merge timetable events and personal tasks into one time-sorted list.
function mergeCalendar(events, tasks) {
  const items = [
    ...events.map((e) => ({
      type: e.kind,                // class | exam | deadline | event
      id: e.id,
      title: e.title,
      at: e.startsAt.toISOString(),
      endsAt: e.endsAt ? e.endsAt.toISOString() : null,
      location: e.location || null,
      course: e.course ? e.course.code : null,
    })),
    ...tasks.map((t) => ({
      type: "task",
      id: t.id,
      title: t.title,
      at: t.dueAt.toISOString(),
      done: t.done,
    })),
  ];
  return items.sort((a, b) => a.at.localeCompare(b.at));
}

module.exports = { mergeCalendar };
