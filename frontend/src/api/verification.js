import axiosInstance from './axios';

export const getVerificationQueue = async (params) => {
  const response = await axiosInstance.get('/verification/queue', { params });
  return response.data;
};

export const makeDecision = async (activityId, decisionData) => {
  const response = await axiosInstance.post(`/verification/${activityId}/decision`, decisionData);
  return response.data;
};
