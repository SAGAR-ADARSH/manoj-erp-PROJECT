import * as teacherService from '../services/teacher.service.js';
import { sendSuccess, sendCreated } from '../utils/response.js';
import asyncHandler from '../utils/asyncHandler.js';

export const dashboard = asyncHandler(async (req, res) => {
  const data = await teacherService.getDashboard(req.user.id);
  return sendSuccess(res, data, 'Teacher dashboard');
});

export const subjects = asyncHandler(async (req, res) => {
  const data = await teacherService.getSubjects(req.user.id, req.query);
  return sendSuccess(res, data, 'Subjects');
});

export const createSubject = asyncHandler(async (req, res) => {
  const data = await teacherService.createSubject(req.user.id, req.body);
  return sendCreated(res, data, 'Subject created');
});

export const updateSubject = asyncHandler(async (req, res) => {
  const data = await teacherService.updateSubject(req.user.id, req.params.id, req.body);
  return sendSuccess(res, data, 'Subject updated');
});

export const deleteSubject = asyncHandler(async (req, res) => {
  const data = await teacherService.deleteSubject(req.user.id, req.params.id);
  return sendSuccess(res, data, 'Subject deleted');
});

export const students = asyncHandler(async (req, res) => {
  const data = await teacherService.getStudents(req.user.id, req.query);
  return sendSuccess(res, data, 'Students');
});

export const attendance = asyncHandler(async (req, res) => {
  const data = await teacherService.getAttendance(req.user.id, req.query);
  return sendSuccess(res, data, 'Attendance');
});

export const bulkAttendance = asyncHandler(async (req, res) => {
  const data = await teacherService.bulkAttendance(req.user.id, req.body);
  return sendCreated(res, data, 'Attendance saved');
});

export const reconcileAttendance = asyncHandler(async (req, res) => {
  const data = await teacherService.reconcileAttendance(req.user.id, req.body);
  return sendSuccess(res, data, 'Attendance updated');
});

export const assignments = asyncHandler(async (req, res) => {
  const data = await teacherService.getAssignments(req.user.id, req.query);
  return sendSuccess(res, data, 'Assignments');
});

export const createAssignment = asyncHandler(async (req, res) => {
  const data = await teacherService.createAssignment(req.user.id, req.body, req.file);
  return sendCreated(res, data, 'Assignment created');
});

export const submissions = asyncHandler(async (req, res) => {
  const data = await teacherService.getSubmissions(req.user.id, {
    ...req.query,
    assignmentId: req.params.id ?? req.query.assignmentId,
  });
  return sendSuccess(res, data, 'Submissions');
});

export const allSubmissions = asyncHandler(async (req, res) => {
  const data = await teacherService.getSubmissions(req.user.id, req.query);
  return sendSuccess(res, data, 'Submissions');
});

export const gradeSubmission = asyncHandler(async (req, res) => {
  const data = await teacherService.gradeSubmission(req.user.id, req.params.id, req.body);
  return sendSuccess(res, data, 'Submission graded');
});

export const quizzes = asyncHandler(async (req, res) => {
  const data = await teacherService.getQuizzes(req.user.id, req.query);
  return sendSuccess(res, data, 'Quizzes');
});

export const createQuiz = asyncHandler(async (req, res) => {
  const data = await teacherService.createQuiz(req.user.id, req.body);
  return sendCreated(res, data, 'Quiz created');
});

export const setQuizScore = asyncHandler(async (req, res) => {
  const data = await teacherService.setQuizScore(req.user.id, req.params.id, req.body);
  return sendSuccess(res, data, 'Quiz score updated');
});

export const internalMarks = asyncHandler(async (req, res) => {
  const data = await teacherService.setInternalMarks(req.user.id, req.body);
  return sendSuccess(res, data, 'Internal marks saved');
});

export const getInternals = asyncHandler(async (req, res) => {
  const data = await teacherService.getInternals(req.user.id, req.query);
  return sendSuccess(res, data, 'Internal marks');
});

export const examMarks = asyncHandler(async (req, res) => {
  const data = await teacherService.setExamMarks(req.user.id, req.body);
  return sendSuccess(res, data, 'Exam marks saved');
});

export const getExamResults = asyncHandler(async (req, res) => {
  const data = await teacherService.getExamResults(req.user.id, req.query);
  return sendSuccess(res, data, 'Exam results');
});

export const labMarks = asyncHandler(async (req, res) => {
  const data = await teacherService.setLabMarks(req.user.id, req.body);
  return sendSuccess(res, data, 'Lab marks saved');
});

export const getLabMarks = asyncHandler(async (req, res) => {
  const data = await teacherService.getLabMarks(req.user.id, req.query);
  return sendSuccess(res, data, 'Lab marks');
});

export const notes = asyncHandler(async (req, res) => {
  const data = await teacherService.getNotes(req.user.id, req.query);
  return sendSuccess(res, data, 'Notes');
});

export const createNote = asyncHandler(async (req, res) => {
  const data = await teacherService.createNote(req.user.id, req.body, req.file);
  return sendCreated(res, data, 'Note uploaded');
});

export const notices = asyncHandler(async (req, res) => {
  const data = await teacherService.getNotices(req.query);
  return sendSuccess(res, data, 'Notices');
});

export const createNotice = asyncHandler(async (req, res) => {
  const data = await teacherService.createNotice(req.user.id, req.body);
  return sendCreated(res, data, 'Notice published');
});

export const exams = asyncHandler(async (req, res) => {
  const data = await teacherService.getExams(req.user.id, req.query);
  return sendSuccess(res, data, 'Exams');
});

export const createExam = asyncHandler(async (req, res) => {
  const data = await teacherService.createExam(req.user.id, req.body);
  return sendCreated(res, data, 'Exam scheduled');
});

export const syllabus = asyncHandler(async (req, res) => {
  const data = await teacherService.getSyllabus(req.user.id, req.params.subjectId);
  return sendSuccess(res, data, 'Syllabus');
});

export const setSyllabus = asyncHandler(async (req, res) => {
  const data = await teacherService.setSyllabus(req.user.id, req.params.subjectId, req.body.modules);
  return sendSuccess(res, data, 'Syllabus saved');
});

export default {
  dashboard,
  subjects,
  createSubject,
  updateSubject,
  deleteSubject,
  students,
  attendance,
  bulkAttendance,
  reconcileAttendance,
  assignments,
  createAssignment,
  submissions,
  allSubmissions,
  gradeSubmission,
  quizzes,
  createQuiz,
  setQuizScore,
  internalMarks,
  getInternals,
  examMarks,
  getExamResults,
  labMarks,
  getLabMarks,
  notes,
  createNote,
  notices,
  createNotice,
  exams,
  createExam,
  syllabus,
  setSyllabus,
};
