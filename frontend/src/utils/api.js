import axios from 'axios';

// Auto-detect API URL based on environment
const getApiUrl = () => {
  // If VUE_APP_DEPLOY_URL is set, use it (for production via Netlify)
  if (process.env.VUE_APP_DEPLOY_URL) {
    return process.env.VUE_APP_DEPLOY_URL;
  }
  
  // For local development, detect if running on localhost
  const hostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    // Use localhost with Netlify Dev port
    return 'http://localhost:8888/.netlify/functions/server';
  }
  
  // Fallback to production URL if nothing else matches
  return 'https://finbud.net/.netlify/functions/server';
};

const API_BASE_URL = getApiUrl();

// Create an axios instance with default configuration
const api = (axios.create || (() => axios))({
  baseURL: API_BASE_URL,
  withCredentials: true, // This ensures cookies are sent with every request
  headers: {
    'Content-Type': 'application/json',
  }
});

// Add a request interceptor
api.interceptors?.request.use(
  config => {
    // You can add any request modifications here
    return config;
  },
  error => {
    return Promise.reject(error);
  }
);

// Add a response interceptor
api.interceptors?.response.use(
  response => {
    return response;
  },
  error => {
    // Handle authentication errors
    if (error.response && error.response.status === 401) {
      // Redirect to login page if not authenticated
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Many older components call the backend with the global axios instance. Send
// the session cookie on those requests (the backend now requires login for
// user data), but never to third-party hosts, whose CORS rules forbid it.
const isBackendUrl = (url = '') => !/^https?:\/\//i.test(url) || url.startsWith(API_BASE_URL);
if (axios.interceptors?.request) {
  axios.interceptors.request.use((config) => {
    if (isBackendUrl(config.url) && config.withCredentials === undefined) config.withCredentials = true;
    return config;
  });
}

export default api;
export { API_BASE_URL }; 