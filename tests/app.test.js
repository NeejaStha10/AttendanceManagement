const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../app');

let tempDir;
let app;

test.beforeEach(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'college-attendance-test-'));
  app = createApp({ dataFile: path.join(tempDir, 'attendance.json'), sessionSecret: 'test-secret-for-session-signing' });
  await app.locals.initialize();
});

test.afterEach(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

function tokenFrom(html) {
  const match = html.match(/name="_csrf" value="([^"]+)"/);
  assert.ok(match, 'page should include an anti-CSRF token');
  return match[1];
}

async function login(username, password, expectedPath, agent = request.agent(app)) {
  const page = await agent.get('/login').expect(200);
  const response = await agent.post('/login').type('form').send({
    _csrf: tokenFrom(page.text), username, password
  }).expect(302);
  assert.equal(response.headers.location, expectedPath);
  return agent;
}

async function tokenFor(agent, url) {
  const page = await agent.get(url).expect(200);
  return tokenFrom(page.text);
}

test('login accepts email and role dashboard, rejects wrong password and enforces role permissions', async () => {
  const agent = request.agent(app);
  const loginPage = await agent.get('/login').expect(200);
  await agent.post('/login').type('form').send({
    _csrf: tokenFrom(loginPage.text), username: 'admin@example.test', password: 'bad-password'
  }).expect(401).expect(/incorrect/);
  await agent.post('/login').type('form').send({
    _csrf: tokenFrom(loginPage.text), username: 'teacher1', password: 'TeacherDemo123!'
  }).expect(302).expect('Location', '/teacher');
  await agent.get('/teacher').expect(200).expect(/Teacher dashboard/);
  await agent.get('/admin').expect(403).expect(/does not have permission/);
  const dashboard = await agent.get('/teacher');
  await agent.post('/logout').type('form').send({ _csrf: tokenFrom(dashboard.text) }).expect(302);
  await agent.get('/teacher').expect(302).expect('Location', '/login');

  await request(app).get('/admin').expect(302).expect('Location', '/login');
});

test('admin can add, edit and deactivate students while preserving attendance history', async () => {
  const agent = await login('admin', 'AdminDemo123!', '/admin');
  let token = await tokenFor(agent, '/admin/students/new');
  await agent.post('/admin/students').type('form').send({
    _csrf: token, studentId: 'S107', name: '', classId: 'class-bit-a',
    username: 'student7', email: 'student7@example.test', password: 'StudentNew123!'
  }).expect(400).expect(/required field/);

  await agent.post('/admin/students').type('form').send({
    _csrf: token, studentId: 'S107', name: 'Ira Joshi', classId: 'class-bit-a',
    username: 'student7', email: 'student7@example.test', password: 'StudentNew123!'
  }).expect(302).expect('Location', '/admin/students?notice=studentAdded');
  let list = await agent.get('/admin/students').expect(200);
  assert.match(list.text, /Ira Joshi/);
  const student = (await app.locals.store.read()).students.find((item) => item.studentId === 'S107');

  token = await tokenFor(agent, `/admin/students/${student.id}/edit`);
  await agent.post(`/admin/students/${student.id}/edit`).type('form').send({
    _csrf: token, studentId: 'S107', name: 'Ira Joshi Updated', classId: 'class-bit-b',
    username: 'student7', email: 'student7@example.test'
  }).expect(302);
  list = await agent.get('/admin/students').expect(200);
  assert.match(list.text, /Ira Joshi Updated/);

  token = tokenFrom(list.text);
  await agent.post(`/admin/students/${student.id}/delete`).type('form').send({ _csrf: token }).expect(302);
  list = await agent.get('/admin/students').expect(200);
  assert.doesNotMatch(list.text, /Ira Joshi Updated/);
  const data = await app.locals.store.read();
  assert.ok(data.students.find((item) => item.id === student.id).active === false);
  assert.equal(data.accounts.find((item) => item.id === student.accountId).active, false);
});

test('admin manages linked teachers and unique class sections without class deletion', async () => {
  const agent = await login('admin', 'AdminDemo123!', '/admin');
  let token = await tokenFor(agent, '/admin/teachers/new');
  await agent.post('/admin/teachers').type('form').send({
    _csrf: token, teacherId: 'T003', name: '', username: 'teacher3',
    email: 'teacher3@example.test', password: 'TeacherNew123!'
  }).expect(400).expect(/required field/);
  await agent.post('/admin/teachers').type('form').send({
    _csrf: token, teacherId: 'T003', name: 'Rita Shah', username: 'teacher3',
    email: 'teacher3@example.test', password: 'TeacherNew123!'
  }).expect(302);
  let page = await agent.get('/admin/teachers').expect(200);
  assert.match(page.text, /Rita Shah/);
  const teacher = (await app.locals.store.read()).teachers.find((item) => item.teacherId === 'T003');
  token = await tokenFor(agent, `/admin/teachers/${teacher.id}/edit`);
  await agent.post(`/admin/teachers/${teacher.id}/edit`).type('form').send({
    _csrf: token, teacherId: 'T003', name: 'Rita Shah Updated', username: 'teacher3',
    email: 'teacher3@example.test'
  }).expect(302);
  page = await agent.get('/admin/teachers').expect(200);
  token = tokenFrom(page.text);
  await agent.post(`/admin/teachers/${teacher.id}/delete`).type('form').send({ _csrf: token }).expect(302);
  assert.doesNotMatch((await agent.get('/admin/teachers')).text, /Rita Shah Updated/);
  const disabledAccount = request.agent(app);
  const loginPage = await disabledAccount.get('/login').expect(200);
  await disabledAccount.post('/login').type('form').send({
    _csrf: tokenFrom(loginPage.text), username: 'teacher3', password: 'TeacherNew123!'
  }).expect(401).expect(/incorrect/);

  token = await tokenFor(agent, '/admin/classes/new');
  await agent.post('/admin/classes').type('form').send({ _csrf: token, className: '', section: 'A' })
    .expect(400).expect(/Enter both a class name and section/);
  await agent.post('/admin/classes').type('form').send({ _csrf: token, className: 'BIT', section: 'a' })
    .expect(400).expect(/already exists/);
  const classSubmissions = await Promise.all([1, 2].map(() => agent.post('/admin/classes').type('form').send({
    _csrf: token, className: 'BBA', section: 'A'
  })));
  assert.deepEqual(classSubmissions.map((response) => response.status).sort(), [302, 400]);
  const classSection = (await app.locals.store.read()).classes.find((item) => item.className === 'BBA');
  token = await tokenFor(agent, `/admin/classes/${classSection.id}/edit`);
  await agent.post(`/admin/classes/${classSection.id}/edit`).type('form').send({
    _csrf: token, className: 'BBA', section: 'B'
  }).expect(302);
  page = await agent.get('/admin/classes').expect(200);
  assert.match(page.text, /BBA/);
  assert.match(page.text, /not deletable/);
});

test('teacher marks explicit statuses, duplicate dates are rejected, and edits update student history and percentage', async () => {
  const teacher = await login('teacher1', 'TeacherDemo123!', '/teacher');
  const selection = await teacher.get('/teacher/attendance?classId=class-bit-a&date=2026-12-05').expect(200);
  assert.match(selection.text, /S101/);
  let token = tokenFrom(selection.text);
  await teacher.post('/teacher/attendance').type('form').send({
    _csrf: token, classId: 'class-bit-a', date: '', 'status[student-1]': 'Present'
  }).expect(400).expect(/valid date/);
  await teacher.post('/teacher/attendance').type('form').send({
    _csrf: token, classId: 'class-bit-a', date: '2026-12-05',
    'status[student-1]': 'Present', 'status[student-2]': 'Absent'
  }).expect(400).expect(/every listed student/);
  await teacher.post('/teacher/attendance').type('form').send({
    _csrf: token, classId: 'class-bit-a', date: '2026-12-05',
    'status[student-1]': 'Late', 'status[student-2]': 'Absent', 'status[student-3]': 'Present'
  }).expect(400).expect(/every listed student/);
  const attendanceSubmissions = await Promise.all([1, 2].map(() => teacher.post('/teacher/attendance').type('form').send({
    _csrf: token, classId: 'class-bit-a', date: '2026-12-05',
    'status[student-1]': 'Present', 'status[student-2]': 'Absent', 'status[student-3]': 'Present'
  })));
  assert.deepEqual(attendanceSubmissions.map((response) => response.status).sort(), [302, 400]);
  const data = await app.locals.store.read();
  const addedSession = data.sessions.find((item) => item.classId === 'class-bit-a' && item.date === '2026-12-05');
  assert.ok(addedSession);

  const duplicate = await teacher.get('/teacher/attendance?classId=class-bit-a&date=2026-12-05').expect(200);
  assert.match(duplicate.text, /already recorded/);
  assert.match(duplicate.text, /open the saved session to edit it/);
  await teacher.post('/teacher/attendance').type('form').send({
    _csrf: token, classId: 'class-bit-a', date: '2026-12-05',
    'status[student-1]': 'Present', 'status[student-2]': 'Absent', 'status[student-3]': 'Present'
  }).expect(400).expect(/already exists/);

  const studentAgent = await login('student1', 'StudentDemo123!', '/student');
  let history = await studentAgent.get('/student/attendance').expect(200);
  assert.match(history.text, /2026-12-05/);
  assert.match(history.text, /100%/);

  const editPage = await teacher.get(`/teacher/attendance/edit?sessionId=${addedSession.id}`).expect(200);
  token = tokenFrom(editPage.text);
  await teacher.post(`/teacher/attendance/${addedSession.id}/edit`).type('form').send({
    _csrf: token,
    [`status[${addedSession.records[0].id}]`]: 'Late',
    [`status[${addedSession.records[1].id}]`]: 'Absent',
    [`status[${addedSession.records[2].id}]`]: 'Present'
  }).expect(400).expect(/every saved record/);
  await teacher.post(`/teacher/attendance/${addedSession.id}/edit`).type('form').send({
    _csrf: token,
    [`status[${addedSession.records[0].id}]`]: 'Absent',
    [`status[${addedSession.records[1].id}]`]: 'Absent',
    [`status[${addedSession.records[2].id}]`]: 'Present'
  }).expect(302).expect('Location', new RegExp('notice=attendanceUpdated'));
  history = await studentAgent.get('/student/attendance').expect(200);
  assert.match(history.text, /2026-12-05/);
  assert.match(history.text, /66\.67%/);
});

test('students only see their own records and get a clear no-record state', async () => {
  const studentAgent = await login('student1', 'StudentDemo123!', '/student');
  const page = await studentAgent.get('/student/attendance?studentId=student-2').expect(200);
  assert.match(page.text, /Asha Rai/);
  assert.doesNotMatch(page.text, /Sam Karki/);
  assert.match(page.text, /Present/);
  await studentAgent.get('/teacher/reports').expect(403);

  await app.locals.store.update((data) => {
    data.sessions.forEach((session) => {
      session.records = session.records.filter((record) => record.studentId !== 'student-6');
    });
  });
  const emptyStudent = await login('student6', 'StudentDemo123!', '/student');
  const dashboard = await emptyStudent.get('/student').expect(200);
  assert.match(dashboard.text, /N\/A/);
  assert.match(dashboard.text, /No recorded sessions/);
  assert.match((await emptyStudent.get('/student/attendance')).text, /No attendance records/);
});

test('teacher report filters dates, totals records, and rejects reversed ranges', async () => {
  const agent = await login('teacher1', 'TeacherDemo123!', '/teacher');
  const report = await agent.get('/teacher/reports?classId=class-bit-a&startDate=2026-12-01&endDate=2026-12-03').expect(200);
  assert.match(report.text, /2 recorded sessions/);
  assert.match(report.text, /Asha Rai/);
  assert.match(report.text, /2<\/td>/);
  const invalid = await agent.get('/teacher/reports?classId=class-bit-a&startDate=2026-12-04&endDate=2026-12-03').expect(200);
  assert.match(invalid.text, /the start date must be on or before the end date/i);
  const empty = await agent.get('/teacher/reports?classId=class-bit-a&startDate=2027-01-01&endDate=2027-01-02').expect(200);
  assert.match(empty.text, /No attendance records were found/);
});

test('teacher search matches name and ID case-insensitively and rejects empty queries', async () => {
  const agent = await login('teacher1', 'TeacherDemo123!', '/teacher');
  assert.match((await agent.get('/teacher/search?q=asha')).text, /Asha Rai/);
  assert.match((await agent.get('/teacher/search?q=s101')).text, /Asha Rai/);
  assert.match((await agent.get('/teacher/search?q=S999')).text, /No students matched/);
  assert.match((await agent.get('/teacher/search?q=')).text, /Enter a student name or ID/);
});

test('changing a student class does not remove that student from an existing session', async () => {
  const admin = await login('admin', 'AdminDemo123!', '/admin');
  const student = (await app.locals.store.read()).students.find((item) => item.studentId === 'S101');
  let token = await tokenFor(admin, `/admin/students/${student.id}/edit`);
  await admin.post(`/admin/students/${student.id}/edit`).type('form').send({
    _csrf: token, studentId: 'S101', name: 'Asha Rai', classId: 'class-bit-b',
    username: 'student1', email: 'student1@example.test'
  }).expect(302);

  const teacher = await login('teacher1', 'TeacherDemo123!', '/teacher');
  const session = (await app.locals.store.read()).sessions.find((item) => item.id === 'session-bit-a-2026-12-01');
  const page = await teacher.get(`/teacher/attendance/edit?sessionId=${session.id}`).expect(200);
  assert.match(page.text, /Asha Rai/);
  assert.match(page.text, /S101/);
});
