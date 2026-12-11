const bcrypt = require('bcryptjs');

async function createSeedData() {
  const accounts = [
    { id: 'account-admin', username: 'admin', email: 'admin@example.test', password: 'AdminDemo123!', role: 'admin', linkedId: 'admin-1' },
    { id: 'account-teacher-1', username: 'teacher1', email: 'teacher1@example.test', password: 'TeacherDemo123!', role: 'teacher', linkedId: 'teacher-1' },
    { id: 'account-teacher-2', username: 'teacher2', email: 'teacher2@example.test', password: 'TeacherDemo123!', role: 'teacher', linkedId: 'teacher-2' },
    { id: 'account-student-1', username: 'student1', email: 'student1@example.test', password: 'StudentDemo123!', role: 'student', linkedId: 'student-1' },
    { id: 'account-student-2', username: 'student2', email: 'student2@example.test', password: 'StudentDemo123!', role: 'student', linkedId: 'student-2' },
    { id: 'account-student-3', username: 'student3', email: 'student3@example.test', password: 'StudentDemo123!', role: 'student', linkedId: 'student-3' },
    { id: 'account-student-4', username: 'student4', email: 'student4@example.test', password: 'StudentDemo123!', role: 'student', linkedId: 'student-4' },
    { id: 'account-student-5', username: 'student5', email: 'student5@example.test', password: 'StudentDemo123!', role: 'student', linkedId: 'student-5' },
    { id: 'account-student-6', username: 'student6', email: 'student6@example.test', password: 'StudentDemo123!', role: 'student', linkedId: 'student-6' }
  ];

  const hashedAccounts = await Promise.all(accounts.map(async (account) => {
    const { password, ...details } = account;
    return { ...details, passwordHash: await bcrypt.hash(password, 10), active: true };
  }));

  return {
    accounts: hashedAccounts,
    teachers: [
      { id: 'teacher-1', teacherId: 'T001', name: 'Maya Rai', accountId: 'account-teacher-1', active: true },
      { id: 'teacher-2', teacherId: 'T002', name: 'Arun Lee', accountId: 'account-teacher-2', active: true }
    ],
    students: [
      { id: 'student-1', studentId: 'S101', name: 'Asha Rai', classId: 'class-bit-a', accountId: 'account-student-1', active: true },
      { id: 'student-2', studentId: 'S102', name: 'Sam Karki', classId: 'class-bit-a', accountId: 'account-student-2', active: true },
      { id: 'student-3', studentId: 'S103', name: 'Mina Shrestha', classId: 'class-bit-a', accountId: 'account-student-3', active: true },
      { id: 'student-4', studentId: 'S104', name: 'Nabin Tamang', classId: 'class-bit-b', accountId: 'account-student-4', active: true },
      { id: 'student-5', studentId: 'S105', name: 'Sita Gurung', classId: 'class-bit-b', accountId: 'account-student-5', active: true },
      { id: 'student-6', studentId: 'S106', name: 'Rohan Lama', classId: 'class-bit-b', accountId: 'account-student-6', active: true }
    ],
    classes: [
      { id: 'class-bit-a', className: 'BIT', section: 'A' },
      { id: 'class-bit-b', className: 'BIT', section: 'B' }
    ],
    sessions: [
      {
        id: 'session-bit-a-2026-12-01',
        classId: 'class-bit-a',
        date: '2026-12-01',
        teacherId: 'teacher-1',
        records: [
          { id: 'record-101-1', studentId: 'student-1', status: 'Present' },
          { id: 'record-102-1', studentId: 'student-2', status: 'Absent' },
          { id: 'record-103-1', studentId: 'student-3', status: 'Present' }
        ]
      },
      {
        id: 'session-bit-a-2026-12-03',
        classId: 'class-bit-a',
        date: '2026-12-03',
        teacherId: 'teacher-1',
        records: [
          { id: 'record-101-2', studentId: 'student-1', status: 'Present' },
          { id: 'record-102-2', studentId: 'student-2', status: 'Present' },
          { id: 'record-103-2', studentId: 'student-3', status: 'Absent' }
        ]
      },
      {
        id: 'session-bit-b-2026-12-03',
        classId: 'class-bit-b',
        date: '2026-12-03',
        teacherId: 'teacher-2',
        records: [
          { id: 'record-104-1', studentId: 'student-4', status: 'Present' },
          { id: 'record-105-1', studentId: 'student-5', status: 'Present' },
          { id: 'record-106-1', studentId: 'student-6', status: 'Absent' }
        ]
      }
    ]
  };
}

module.exports = { createSeedData };
