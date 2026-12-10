import axios from 'axios';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000',
});

// Restore auth + household from localStorage on module load, so the very first
// request after a page reload is already authenticated.
const savedToken = localStorage.getItem('token');
if (savedToken) {
  api.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`;
}
const savedHid = localStorage.getItem('householdId');
if (savedHid) {
  api.defaults.headers.common['x-household-id'] = savedHid;
}

export function setToken(token) {
  if (token) {
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    localStorage.setItem('token', token);
  } else {
    delete api.defaults.headers.common['Authorization'];
    localStorage.removeItem('token');
  }
}

export function setHousehold(id) {
  if (id) {
    api.defaults.headers.common['x-household-id'] = id;
    localStorage.setItem('householdId', id);
  } else {
    delete api.defaults.headers.common['x-household-id'];
    localStorage.removeItem('householdId');
  }
}

// 👇 THIS is the line that was missing — named export
export { api };

// 👇 keep the default export too, in case any file does `import api from './api'`
export default api;