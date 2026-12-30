var apiMeta = document.querySelector('meta[name="pluma-api"]');
window.PLUMA_API = apiMeta ? apiMeta.content.trim().replace(/\/$/, '') : '';

var schoolMeta = document.querySelector('meta[name="pluma-school"]');
window.PLUMA_SCHOOL = schoolMeta ? schoolMeta.content.trim().toLowerCase() : '';

var lite = false;
try {
  lite = localStorage.getItem('pluma.lite') === 'true';
  var th = JSON.parse(localStorage.getItem('pluma.theme') || '"light"');
  document.documentElement.setAttribute('data-theme', th === 'dark' ? 'dark' : 'light');
} catch (e) {}

if (!lite) {
  var fl = document.createElement('link');
  fl.rel = 'stylesheet';
  fl.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Lexend:wght@400;500;600&display=swap';
  document.head.appendChild(fl);
}