import * as adminService from '../services/admin.service.js';
import { sendSuccess, sendCreated } from '../utils/response.js';
import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../utils/AppError.js';

export const dashboard = asyncHandler(async (_req, res) => {
  const data = await adminService.getDashboard();
  return sendSuccess(res, data, 'Admin dashboard');
});

export const users = asyncHandler(async (req, res) => {
  const data = await adminService.listUsers(req.query);
  return sendSuccess(res, data, 'Users');
});

export const createUser = asyncHandler(async (req, res) => {
  const data = await adminService.createUser(req.body);
  return sendCreated(res, data, 'Account created');
});

export const setUserStatus = asyncHandler(async (req, res) => {
  const data = await adminService.setUserStatus(req.params.id, req.body.isActive);
  return sendSuccess(res, data, data.isActive ? 'Account enabled' : 'Account disabled');
});

export const importCsv = asyncHandler(async (req, res) => {
  if (!req.file) throw AppError.badRequest('Upload a .csv file in the "file" field');
  const data = await adminService.importUsersCsv(req.file.buffer, req.body.role);
  return sendCreated(res, data, `${data.createdCount} account(s) created`);
});

export const subjects = asyncHandler(async (req, res) => {
  const data = await adminService.listSubjects(req.query);
  return sendSuccess(res, data, 'Subjects');
});

export const createSubject = asyncHandler(async (req, res) => {
  const data = await adminService.createSubject(req.body);
  return sendCreated(res, data, 'Subject created');
});

export const assignTeacher = asyncHandler(async (req, res) => {
  const data = await adminService.assignTeacher(req.params.id, req.body.teacherId);
  return sendSuccess(res, data, 'Teacher assigned');
});

export const bulkEnroll = asyncHandler(async (req, res) => {
  const data = await adminService.bulkEnroll(req.body);
  return sendCreated(res, data, `${data.enrolledNow} enrolment(s) added`);
});

export const notices = asyncHandler(async (req, res) => {
  const data = await adminService.listNotices(req.query);
  return sendSuccess(res, data, 'Notices');
});

export const createNotice = asyncHandler(async (req, res) => {
  const data = await adminService.createNotice(req.user.id, req.body);
  return sendCreated(res, data, 'Notice published');
});

export const deleteNotice = asyncHandler(async (req, res) => {
  const data = await adminService.deleteNotice(req.params.id);
  return sendSuccess(res, data, 'Notice deleted');
});

export default {
  dashboard,
  users,
  createUser,
  setUserStatus,
  importCsv,
  subjects,
  createSubject,
  assignTeacher,
  bulkEnroll,
  notices,
  createNotice,
  deleteNotice,
};
