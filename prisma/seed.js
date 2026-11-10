// Fictional demo data only. Run: npm run reset
require("dotenv").config();
const bcrypt = require("bcrypt");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const day = (offset) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
};

async function main() {
  const passwordHash = await bcrypt.hash("password123", 10);

  const admin = await prisma.user.create({
    data: { email: "admin@demo.edu", name: "Admin One", role: "admin", passwordHash },
  });
  const faculty = await prisma.user.create({
    data: { email: "faculty@demo.edu", name: "Dr. Rao", role: "faculty", department: "CSE", passwordHash },
  });
  const asha = await prisma.user.create({
    data: { email: "asha@demo.edu", name: "Asha K", role: "student", rollNo: "21CS001",
            department: "CSE", year: 2, section: "A", passwordHash },
  });
  const ravi = await prisma.user.create({
    data: { email: "ravi@demo.edu", name: "Ravi M", role: "student", rollNo: "21CS002",
            department: "CSE", year: 2, section: "B", passwordHash },
  });

  const physics = await prisma.course.create({
    data: { code: "PHY101", name: "Physics", department: "CSE", year: 2, facultyId: faculty.id },
  });
  const dbms = await prisma.course.create({
    data: { code: "CS201", name: "DBMS", department: "CSE", year: 2, facultyId: faculty.id },
  });

  for (const s of [asha, ravi]) {
    for (const c of [physics, dbms]) {
      await prisma.enrollment.create({ data: { studentId: s.id, courseId: c.id } });
    }
  }

  // Physics, 20 sessions. Asha present 15/20 (exactly 75%). Ravi present 10/20 (50%).
  for (let i = 0; i < 20; i++) {
    await prisma.attendanceRecord.create({
      data: { studentId: asha.id, courseId: physics.id, onDate: day(i - 20), present: i % 4 !== 3 },
    });
    await prisma.attendanceRecord.create({
      data: { studentId: ravi.id, courseId: physics.id, onDate: day(i - 20), present: i % 2 === 0 },
    });
  }

  await prisma.announcement.create({
    data: { authorId: faculty.id, title: "Lab moved", body: "Physics lab moved to Room 204.",
            targetDepartment: "CSE", targetYear: 2, targetSection: "A" },
  });

  await prisma.timetableEvent.create({
    data: { kind: "exam", title: "Physics Internal 1", courseId: physics.id,
            startsAt: new Date(Date.now() + 5 * 86400000) },
  });

  // Physics (max 30): Asha 24 -> 27, Ravi 18 -> 15.   DBMS (max 50): Asha 19, Ravi 40.
  const phy1 = await prisma.assessment.create({ data: { courseId: physics.id, name: "Internal 1", maxMarks: 30 } });
  const phy2 = await prisma.assessment.create({ data: { courseId: physics.id, name: "Internal 2", maxMarks: 30 } });
  const dbms1 = await prisma.assessment.create({ data: { courseId: dbms.id, name: "Internal 1", maxMarks: 50 } });
  await prisma.mark.createMany({
    data: [
      { assessmentId: phy1.id, studentId: asha.id, obtained: 24 },
      { assessmentId: phy1.id, studentId: ravi.id, obtained: 18 },
      { assessmentId: phy2.id, studentId: asha.id, obtained: 27 },
      { assessmentId: phy2.id, studentId: ravi.id, obtained: 15 },
      { assessmentId: dbms1.id, studentId: asha.id, obtained: 19 },
      { assessmentId: dbms1.id, studentId: ravi.id, obtained: 40 },
    ],
  });

  console.log("Seeded. Logins: admin@ / faculty@ / asha@ / ravi@ demo.edu  password: password123");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
