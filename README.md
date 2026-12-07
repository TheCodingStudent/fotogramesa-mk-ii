# Fotogramesa MK II

Simulador web de una mesa de fotogrametría: calcula un plan de vuelo
(cobertura, GSD, traslapes, número de fotos) sobre una mesa de 160 × 80 cm
y simula el recorrido de la cámara con un dron animado.

Es una página **100 % estática** (HTML, CSS y JavaScript), sin servidor.

## Uso

- Abre `index.html` directamente en el navegador, o
- publícala en cualquier hosting estático (por ejemplo GitHub Pages).

Durante el vuelo se pide permiso para usar la cámara del dispositivo. Si no
hay cámara o se niega el permiso, se generan fotos simuladas.

## Estructura

| Archivo | Contenido |
|---|---|
| `index.html` | Plan de vuelo y simulación |
| `instructions.html`, `presentation.html`, `partners.html`, `topography.html`, `darlenne.html`, `thanks.html` | Páginas informativas |
| `static/config.js` | Parámetros de cámara, mesa, motores y límites |
| `static/common.js` | Navegación y alertas compartidas |
| `static/script.js` | Cálculo del plan de vuelo, dibujo en canvas y simulación |
| `static/style.css` | Estilos |
