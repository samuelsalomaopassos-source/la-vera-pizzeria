// Roda no <head>, antes de pintar: marca que há JS e, na primeira visita da sessão, liga a abertura
// (a brasa acende a fatia do V no próprio título; nada cobre a página). Com movimento reduzido, não há abertura.
(function () {
  var d = document.documentElement;
  d.classList.add('js');
  try {
    var reduzido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!sessionStorage.getItem('lavera-abertura')) {
      if (!reduzido) d.classList.add('abertura-ativa');
      sessionStorage.setItem('lavera-abertura', '1');
    }
  } catch (e) { /* sem sessionStorage: sem abertura */ }
})();
