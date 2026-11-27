import * as studentService from '../services/student.service.js';
import { sendSuccess, sendCreated } from '../utils/response.js';
import asyncHandler from '../utils/asyncHandler.js';

export const dashboard = asyncHandler(async (req, res) => {
  const data = await studentService.getDashboard(req.user.id);
  return sendSuccess(res, data, 'Student dashboard');
});

export const subjects = asyncHandler(async (req, res) => {
  const data = await studentService.getSubjects(req.user.id, req.query);
  return sendSuccess(res, data, 'Subjects');
});

export const subject = asyncHandler(async (req, res) => {
  const data = await studentService.getSubject(req.user.id, req.params.id);
  return sendSuccess(res, data, 'Subject detail');
});

export const attendance = asyncHandler(async (req, res) => {
  const data = await studentService.getAttendance(req.user.id, req.query);
  return sendSuccess(res, data, 'Attendance');
});

export const assignments = asyncHandler(async (req, res) => {
  const data = await studentService.getAssignments(req.user.id, req.query);
  return sendSuccess(res, data, 'Assignments');
});

export const submitAssignment = asyncHandler(async (req, res) => {
  const data = await studentService.submitAssignment(req.user.id, req.params.id, {
    file: req.file,
    remarks: req.body.remarks,
  });
  return sendCreated(res, data, 'Assignment submitted');
});

export const quizzes = asyncHandler(async (req, res) => {
  const data = await studentService.getQuizzes(req.user.id, req.query);
  return sendSuccess(res, data, 'Quizzes');
});

export const quizPaper = asyncHandler(async (req, res) => {
  const data = await studentService.getQuizPaper(req.user.id, req.params.id);
  return sendSuccess(res, data, 'Quiz paper');
});

export const attemptQuiz = asyncHandler(async (req, res) => {
  const data = await studentService.attemptQuiz(req.user.id, req.params.id, req.body.answers);
  return sendCreated(res, data, 'Quiz submitted and graded');
});

export const exams = asyncHandler(async (req, res) => {
  const data = await studentService.getExams(req.user.id, req.query);
  return sendSuccess(res, data, 'Exams');
});

export const sgpaCgpa = asyncHandler(async (req, res) => {
  const data = await studentService.getSgpaCgpa(req.user.id);
  return sendSuccess(res, data, 'SGPA / CGPA');
});

export const marks = asyncHandler(async (req, res) => {
  const data = await studentService.getMarks(req.user.id, req.query);
  return sendSuccess(res, data, 'Marks');
});

export const notes = asyncHandler(async (req, res) => {
  const data = await studentService.getNotes(req.user.id, req.query);
  return sendSuccess(res, data, 'Notes');
});

export const notices = asyncHandler(async (req, res) => {
  const data = await studentService.getNotices(req.query);
  return sendSuccess(res, data, 'Notices');
});

export const syllabus = asyncHandler(async (req, res) => {
  const data = await studentService.getSyllabus(req.user.id, req.params.subjectId);
  return sendSuccess(res, data, 'Syllabus');
});

export const progress = asyncHandler(async (req, res) => {
  const data = await studentService.getProgress(req.user.id);
  return sendSuccess(res, data, 'Progress');
});

export const notifications = asyncHandler(async (req, res) => {
  const data = await studentService.getNotifications(req.user.id);
  return sendSuccess(res, data, 'Notifications');
});

export const readNotifications = asyncHandler(async (req, res) => {
  const data = await studentService.markNotificationsRead(req.user.id);
  return sendSuccess(res, data, 'Notifications marked read');
});

export const updateProfile = asyncHandler(async (req, res) => {
  const data = await studentService.updateProfile(req.user.id, req.body);
  return sendSuccess(res, data, 'Profile updated');
});

export default {
  dashboard,
  subjects,
  subject,
  attendance,
  assignments,
  submitAssignment,
  quizzes,
  quizPaper,
  attemptQuiz,
  exams,
  sgpaCgpa,
  marks,
  notes,
  notices,
  syllabus,
  progress,
  notifications,
  readNotifications,
  updateProfile,
};
