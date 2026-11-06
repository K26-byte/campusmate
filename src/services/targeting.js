// Announcement targeting. A NULL target column means "everyone" for that dimension.
// Pure function: easy to unit-test without a database.
function announcementFilter(student, courseIds) {
  return {
    AND: [
      { OR: [{ targetDepartment: null }, { targetDepartment: student.department }] },
      { OR: [{ targetYear: null }, { targetYear: student.year }] },
      { OR: [{ targetSection: null }, { targetSection: student.section }] },
      { OR: [{ targetCourseId: null }, { targetCourseId: { in: courseIds } }] },
    ],
  };
}

module.exports = { announcementFilter };
