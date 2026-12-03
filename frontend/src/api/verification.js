import axiosInstance from './axios';

export const getVerificationQueue = async (params) => {
  const response = await axiosInstance.get('/verification/queue', { params });
  return response.data;
};

export const getVerificationHistory = async (params) => {
  const response = await axiosInstance.get('/verification/history', { params });
  return response.data;
};

export const getVerificationStudents = async (params) => {
  const response = await axiosInstance.get('/verification/students', { params });
  return response.data;
};

export const getStudentActivities = async (studentId, params) => {
  const response = await axiosInstance.get(`/verification/students/${studentId}/activities`, { params });
  return response.data;
};

export const makeDecision = async (activityId, decisionData) => {
  const response = await axiosInstance.post(`/verification/${activityId}/decision`, decisionData);
  return response.data;
};

export const bulkDecision = async (payload) => {
  const response = await axiosInstance.post('/verification/bulk-decision', payload);
  return response.data;
};
