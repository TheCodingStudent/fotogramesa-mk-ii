// === Funciones compartidas por todas las páginas ===
window.flying = window.flying || false;


function showAlert(message) {
  const modal = document.getElementById('customAlert');
  if (!modal) return alert(message);

  document.getElementById('alertMessage').textContent = message;
  modal.style.display = 'flex';
  document.getElementById('alertOkBtn').onclick = () => { modal.style.display = 'none'; };
}


// RELOJ DEL HUD EN LA BARRA DE NAVEGACION
(function startHudClock() {
  const clock = document.getElementById('hud-clock');
  if (!clock) return;
  const tick = () => { clock.textContent = new Date().toLocaleTimeString('es-MX', { hour12: false }); };
  tick();
  setInterval(tick, 1000);
})();


function goTo(url) {
  if (window.flying) {
    showAlert("No puedes cambiar de página mientras el vuelo está en curso.");
    return;
  }

  if (window.location.pathname.endsWith('/' + url)) return;
  window.location.href = url;
}
