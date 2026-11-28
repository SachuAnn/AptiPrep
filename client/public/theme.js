// An external script keeps the first paint in the saved theme under Helmet's CSP.
try {
  const dark = localStorage.getItem('apti-theme') !== 'light';
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#07070a' : '#f7f4ff');
} catch { document.documentElement.classList.add('dark'); }
