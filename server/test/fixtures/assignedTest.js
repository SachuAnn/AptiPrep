// Sample records for assigned-test integration tests.
import bcrypt from 'bcrypt';

export async function seedAssignedTest(db, admin) {
  const batch = await db.batch.upsert({
    where: { name: 'Batch 2026 - CSE' },
    update: {},
    create: { id: 'batch-2026', name: 'Batch 2026 - CSE' },
  });

  const studentHash = await bcrypt.hash('Student@123', 12);
  const sampleStudents = [
    { name: 'Aarav Sharma', email: 'student1@aptiprep.com', college: 'NIT Trichy' },
    { name: 'Diya Patel', email: 'student2@aptiprep.com', college: 'NIT Trichy' },
    { name: 'Rohan Verma', email: 'student3@aptiprep.com', college: 'VIT Vellore' },
    { name: 'Sneha Nair', email: 'student4@aptiprep.com', college: 'PSG Tech' },
    { name: 'Kabir Mehta', email: 'student5@aptiprep.com', college: 'RVCE Bangalore' },
  ];

  const seededStudents = [];
  for (const [index, s] of sampleStudents.entries()) {
    const user = await db.user.upsert({
      where: { email: s.email },
      update: { batchId: batch.id },
      create: { ...s, passwordHash: '', role: 'student', batchId: batch.id,
        student: { create: { admissionNo: `ST-${index + 1}`, name: s.name, email: s.email,
          isRegistered: true, passwordHash: studentHash, registeredAt: new Date() } } },
    });
    seededStudents.push(user);
  }

  const now = new Date();
  const opensAt = new Date(now.getTime() - 60 * 60 * 1000);
  const closesAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const sampleTest = await db.test.upsert({
    where: { id: 'sample-live-test' },
    update: { opensAt, closesAt },
    create: {
      id: 'sample-live-test',
      title: 'Campus Placement Aptitude Assessment #1',
      instructions:
        '1. This assessment runs in fullscreen proctored mode.\n2. Tab switches, window blur, exiting fullscreen, copy/paste, and right-clicking are logged as violations.\n3. Reaching the maximum violation limit automatically submits your test.\n4. Each correct answer awards +1 mark; each wrong answer deducts 0.25 marks.',
      durationMin: 20,
      negativeMarking: 0.25,
      passingMarks: 4,
      opensAt,
      closesAt,
      attemptLimit: 1,
      accessCode: null,
      maxViolations: 3,
      showResults: 'IMMEDIATE',
      resultsReleased: true,
      createdBy: admin.id,
    },
  });

  const tenQuestions = ['quant-1', 'quant-2', 'logic-1', 'logic-2', 'verbal-1', 'verbal-2', 'data-1', 'data-2', 'cs-1', 'cs-2'];
  for (let i = 0; i < tenQuestions.length; i++) {
    const qId = tenQuestions[i];
    await db.testQuestion.upsert({
      where: { testId_questionId: { testId: sampleTest.id, questionId: qId } },
      update: { order: i + 1, marks: 1 },
      create: { testId: sampleTest.id, questionId: qId, marks: 1, order: i + 1 },
    });
  }

  for (const stu of seededStudents) {
    await db.testAssignment.upsert({
      where: { testId_userId: { testId: sampleTest.id, userId: stu.id } },
      update: {},
      create: { testId: sampleTest.id, userId: stu.id },
    });
  }
}
