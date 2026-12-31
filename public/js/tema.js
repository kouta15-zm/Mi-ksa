// Aplica el tema antes de pintar (oscuro por defecto). Script clásico, sin datos personales.
try { if (localStorage.getItem("hogar.tema") === "claro") document.documentElement.classList.add("claro"); } catch (e) { /* sin almacenamiento */ }
