import axiosInstance from './axios';

export const getMyPortfolio = async ({ allowMissing = false } = {}) => {
  const response = await axiosInstance.get('/portfolio/mine', {
    params: allowMissing ? { allow_missing: true } : undefined,
  });
  return response.data;
};

export const generatePortfolio = async () => {
  const response = await axiosInstance.post('/portfolio/generate');
  return response.data;
};
