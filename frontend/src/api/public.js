import axios from 'axios';

const publicApi = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

export const verifyPublicToken = async (token) => {
  const response = await publicApi.get(`/public/verify/${encodeURIComponent(token)}`);
  return response.data;
};

export default publicApi;
