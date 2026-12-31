// Aplica el tema antes de pintar (oscuro por defecto). Script clásico, sin datos personales.
// Claves de almacenamiento con prefijo "hogar:" (el origen github.io se comparte con otra app).
try { if (localStorage.getItem("hogar:tema") === "claro") document.documentElement.classList.add("claro"); } catch (e) { /* sin almacenamiento */ }
// GitHub Pages no permite la cabecera frame-ancestors: si alguien mete la app en un marco, no se muestra.
if (window.top !== window.self) { document.documentElement.style.display = "none"; try { window.top.location = window.self.location.href; } catch (e) { /* marco de otro sitio */ } }
