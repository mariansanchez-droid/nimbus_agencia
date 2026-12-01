/* =========================================================
   Nimbus Agencia Creativa - Lógica del carrito
   Lee los productos guardados en localStorage, los pinta en
   la página, permite cambiar cantidades / eliminar / vaciar
   y calcula el total del "Resumen de compra".

   NUEVO: al pulsar "Continuar con la compra" el pedido se envía
   a Google Sheets (Apps Script), se muestra la alerta de pedido
   apartado y el carrito queda limpio.

   Formato esperado en localStorage (clave "carrito"):
   [
     {
       "producto": "Papel picado",
       "categoria": "Decoración",
       "descripcion": "Diseños personalizados para eventos...",
       "precio": 150,
       "imagen": "img/papel-picado.png",
       "cantidad": 1
     }
   ]
   Se aceptan también los nombres: nombre/titulo, categoría,
   descripción, precioDesde, img, qty. Si no hay "cantidad", se asume 1.
   ========================================================= */

(function () {
  'use strict';

  // ---------- Configuración ----------
  var CLAVE_CARRITO = 'carrito';   // Cambia aquí si usas otra clave en tu menú
  var PAGINA_MENU = 'menu.html';

  // URL de la aplicación web de Apps Script (termina en /exec)
  var URL_WEB_APP = 'https://script.google.com/macros/s/AKfycbzPoaFB3cLU62aQrU5oS6B1e5IPIVz7BLk5Hbg-P5PE6RKNAu5SCPw5WXZDFsbtBg38/exec';

  // ---------- Referencias al DOM ----------
  var contenido = document.getElementById('carrito-contenido');
  var vacio = document.getElementById('carrito-vacio');
  var lista = document.getElementById('cart-items');
  var totalEl = document.getElementById('summary-total');
  var conteoEl = document.getElementById('summary-count');
  var btnVaciar = document.getElementById('btn-vaciar');
  var btnCheckout = document.getElementById('btn-checkout');

  var enviando = false;

  // ---------- Utilidades ----------
  var formatoMoneda = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN'
  });

  function aNumero(valor) {
    if (typeof valor === 'number') return isFinite(valor) ? valor : 0;
    var n = parseFloat(String(valor == null ? '' : valor).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function normalizar(item) {
    if (!item || typeof item !== 'object') return null;
    var nombre = item.producto || item.nombre || item.titulo || '';
    if (!nombre) return null;

    var cantidad = Math.floor(aNumero(item.cantidad != null ? item.cantidad : item.qty));
    return {
      producto: String(nombre),
      categoria: String(item.categoria || item['categoría'] || ''),
      descripcion: String(item.descripcion || item['descripción'] || ''),
      precio: aNumero(item.precio != null ? item.precio : item.precioDesde),
      imagen: String(item.imagen || item.img || ''),
      cantidad: cantidad > 0 ? cantidad : 1
    };
  }

  function leerCarrito() {
    try {
      var crudo = localStorage.getItem(CLAVE_CARRITO);
      if (!crudo) return [];
      var datos = JSON.parse(crudo);
      if (datos && !Array.isArray(datos) && Array.isArray(datos.productos)) {
        datos = datos.productos;
      }
      if (!Array.isArray(datos)) return [];
      return datos.map(normalizar).filter(Boolean);
    } catch (e) {
      return [];
    }
  }

  function guardarCarrito(carrito) {
    try {
      localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
    } catch (e) { /* almacenamiento no disponible */ }
  }

  // Crea un elemento con clase y texto (textContent evita inyección de HTML)
  function el(etiqueta, clase, texto) {
    var nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto != null) nodo.textContent = texto;
    return nodo;
  }

  // ---------- Cuadro de diálogo propio ----------
  // Reemplaza alert() y confirm(): el encabezado "file:///... says" de los
  // cuadros nativos lo pone el navegador y no se puede cambiar.
  var TITULO_DIALOGO = 'Nimbus Agencia Creativa';

  (function inyectarEstilosDialogo() {
    var css =
      '.nb-dlg{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(28,28,58,.55);}' +
      '.nb-dlg__caja{width:100%;max-width:400px;background:#fff;color:#1c1c3a;border:3px solid #ff2d8a;border-radius:20px;padding:26px 24px;' +
      'box-shadow:0 18px 48px rgba(0,0,0,.28);font-family:"Baloo 2",system-ui,sans-serif;text-align:center;}' +
      '.nb-dlg__titulo{font-size:1.3rem;font-weight:800;color:#ff2d8a;margin:0 0 10px;}' +
      '.nb-dlg__texto{margin:0 0 20px;line-height:1.45;white-space:pre-line;font-weight:500;}' +
      '.nb-dlg__botones{display:flex;justify-content:center;gap:10px;flex-wrap:wrap;}' +
      '.nb-dlg__btn{font:inherit;font-weight:700;cursor:pointer;border-radius:999px;padding:10px 26px;border:2px solid #ff2d8a;background:#fff;color:#ff2d8a;}' +
      '.nb-dlg__btn--ok{background:#ff2d8a;color:#fff;}' +
      '.nb-dlg__campo{width:100%;box-sizing:border-box;margin:0 0 8px;padding:12px 16px;border-radius:999px;border:2px solid #ff2d8a;' +
      'font:inherit;font-weight:600;text-align:center;color:#1c1c3a;outline:none;}' +
      '.nb-dlg__campo:focus{border-color:#ffa500;}' +
      '.nb-dlg__error{min-height:1.2em;margin:0 0 14px;font-size:.9rem;font-weight:600;color:#d6246e;}';
    var estilo = document.createElement('style');
    estilo.textContent = css;
    document.head.appendChild(estilo);
  })();

  // Muestra un mensaje. Con { confirmar: true } devuelve una promesa true/false.
  function dialogo(mensaje, opciones) {
    opciones = opciones || {};
    return new Promise(function (resolver) {
      var fondo = el('div', 'nb-dlg');
      var caja = el('div', 'nb-dlg__caja');
      caja.setAttribute('role', 'dialog');
      caja.setAttribute('aria-modal', 'true');
      caja.appendChild(el('div', 'nb-dlg__titulo', opciones.titulo || TITULO_DIALOGO));
      caja.appendChild(el('p', 'nb-dlg__texto', mensaje));

      // Campo de texto opcional (por ejemplo, para el teléfono)
      var campo = null;
      var errorEl = null;
      if (opciones.pedirTexto) {
        campo = document.createElement('input');
        campo.type = opciones.tipoCampo || 'text';
        campo.className = 'nb-dlg__campo';
        campo.placeholder = opciones.placeholder || '';
        campo.autocomplete = 'tel';
        campo.inputMode = opciones.inputMode || 'text';
        caja.appendChild(campo);
        errorEl = el('p', 'nb-dlg__error', '');
        errorEl.setAttribute('role', 'alert');
        caja.appendChild(errorEl);
      }

      var botones = el('div', 'nb-dlg__botones');
      var cancelar = null;
      if (opciones.confirmar || opciones.pedirTexto) {
        cancelar = el('button', 'nb-dlg__btn', 'Cancelar');
        cancelar.type = 'button';
        botones.appendChild(cancelar);
      }
      var aceptar = el('button', 'nb-dlg__btn nb-dlg__btn--ok', opciones.textoOk || 'Aceptar');
      aceptar.type = 'button';
      botones.appendChild(aceptar);
      caja.appendChild(botones);
      fondo.appendChild(caja);
      document.body.appendChild(fondo);

      function cerrar(valor) {
        document.removeEventListener('keydown', teclas);
        if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
        resolver(valor);
      }
      function aceptarValor() {
        if (campo) {
          var msg = opciones.validar ? opciones.validar(campo.value) : '';
          if (msg) { errorEl.textContent = msg; campo.focus(); return; }
          cerrar(campo.value);
        } else {
          cerrar(true);
        }
      }
      function cancelarValor() {
        if (campo) cerrar(null);
        else cerrar(!opciones.confirmar);
      }
      function teclas(e) {
        if (e.key === 'Escape') cancelarValor();
        if (e.key === 'Enter') aceptarValor();
      }
      aceptar.addEventListener('click', aceptarValor);
      if (cancelar) cancelar.addEventListener('click', cancelarValor);
      document.addEventListener('keydown', teclas);
      (campo || aceptar).focus();
    });
  }

  var ICONO_BASURA =
    '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M5 7h14M10 7V5a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2m-9 0 1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // ---------- Construcción de una fila ----------
  function crearFila(item, indice, esUltima) {
    var fila = el('div', 'cart-row' + (esUltima ? ' cart-row--last' : ''));
    fila.setAttribute('data-index', indice);

    // Producto (imagen + info)
    var producto = el('div', 'cart-row__product');
    if (item.imagen) {
      var contImg = el('div', 'cart-row__image');
      var img = document.createElement('img');
      img.src = item.imagen;
      img.alt = item.producto;
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:inherit;';
      contImg.appendChild(img);
      producto.appendChild(contImg);
    } else {
      var ph = el('div', 'cart-row__image');
      ph.setAttribute('aria-label', 'Sin imagen para ' + item.producto);
      producto.appendChild(ph);
    }

    var info = el('div', 'cart-row__info');
    info.appendChild(el('h3', 'cart-row__title', item.producto));
    if (item.categoria) info.appendChild(el('span', 'cart-row__category', item.categoria));
    if (item.descripcion) info.appendChild(el('p', 'cart-row__description', item.descripcion));
    producto.appendChild(info);
    fila.appendChild(producto);

    // Cantidad + eliminar
    var cant = el('div', 'cart-row__qty');
    var control = el('div', 'qty-control');

    var menos = el('button', 'qty-control__btn', '−');
    menos.type = 'button';
    menos.setAttribute('data-accion', 'menos');
    menos.setAttribute('aria-label', 'Disminuir cantidad');

    var valor = el('span', 'qty-control__value', String(item.cantidad));

    var mas = el('button', 'qty-control__btn', '+');
    mas.type = 'button';
    mas.setAttribute('data-accion', 'mas');
    mas.setAttribute('aria-label', 'Aumentar cantidad');

    control.appendChild(menos);
    control.appendChild(valor);
    control.appendChild(mas);
    cant.appendChild(control);

    var borrar = el('button', 'cart-row__delete');
    borrar.type = 'button';
    borrar.setAttribute('data-accion', 'eliminar');
    borrar.setAttribute('aria-label', 'Eliminar ' + item.producto);
    borrar.innerHTML = ICONO_BASURA; // contenido fijo, sin datos del usuario
    cant.appendChild(borrar);
    fila.appendChild(cant);

    // Precio y total
    var precio = el('span', 'cart-row__price', formatoMoneda.format(item.precio));
    precio.setAttribute('data-label', 'Precio');
    var total = el('span', 'cart-row__total', formatoMoneda.format(item.precio * item.cantidad));
    total.setAttribute('data-label', 'Total');
    fila.appendChild(precio);
    fila.appendChild(total);

    return fila;
  }

  // ---------- Render general ----------
  function render() {
    var carrito = leerCarrito();

    if (carrito.length === 0) {
      contenido.hidden = true;
      vacio.hidden = false;
      return;
    }

    vacio.hidden = true;
    contenido.hidden = false;

    lista.innerHTML = '';
    var suma = 0;
    var unidades = 0;

    carrito.forEach(function (item, i) {
      lista.appendChild(crearFila(item, i, i === carrito.length - 1));
      suma += item.precio * item.cantidad;
      unidades += item.cantidad;
    });

    totalEl.textContent = formatoMoneda.format(suma);
    conteoEl.textContent = '(' + unidades + (unidades === 1 ? ' producto)' : ' productos)');
  }

  // ---------- Registro del pedido en Google Sheets ----------
  function bloquearCheckout(bloquear) {
    enviando = bloquear;
    btnCheckout.setAttribute('aria-disabled', bloquear ? 'true' : 'false');
    btnCheckout.style.pointerEvents = bloquear ? 'none' : '';
    btnCheckout.style.opacity = bloquear ? '0.6' : '';
    btnCheckout.firstChild.textContent = bloquear
      ? 'Registrando pedido... '
      : 'Continuar con la compra ';
  }

  var pidiendoTelefono = false;

  // Deja solo los dígitos; acepta lada +52 / 52 al inicio. Devuelve '' si no es válido.
  function normalizarTelefono(texto) {
    var d = String(texto || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('52') === 0) d = d.slice(2);
    return d.length === 10 ? d : '';
  }

  function registrarPedido() {
    if (enviando || pidiendoTelefono) return;

    var carrito = leerCarrito();
    if (carrito.length === 0) {
      render();
      return;
    }

    if (!URL_WEB_APP || URL_WEB_APP.indexOf('https://script.google.com/') !== 0) {
      dialogo('Falta configurar la URL del servicio de pedidos (URL_WEB_APP en carrito.js).');
      return;
    }

    // Antes de registrar, se pide un número de teléfono de contacto
    pidiendoTelefono = true;
    dialogo('Para apartar tu pedido, escribe tu número de teléfono (10 dígitos).', {
      pedirTexto: true,
      tipoCampo: 'tel',
      inputMode: 'tel',
      placeholder: 'Ej. 2221234567',
      textoOk: 'Continuar',
      validar: function (valor) {
        return normalizarTelefono(valor) ? '' : 'Escribe un teléfono válido de 10 dígitos.';
      }
    }).then(function (tel) {
      pidiendoTelefono = false;
      if (tel === null) return; // canceló: el carrito se conserva
      enviarPedido(carrito, normalizarTelefono(tel));
    });
  }

  function enviarPedido(carrito, telefono) {
    // Solo se envía lo necesario para el registro
    var items = carrito.map(function (i) {
      return { producto: i.producto, cantidad: i.cantidad, precio: i.precio };
    });

    bloquearCheckout(true);

    // text/plain evita la petición previa (preflight) de CORS, que Apps Script no soporta
    fetch(URL_WEB_APP, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ carrito: items, telefono: telefono }),
      redirect: 'follow'
    })
      .then(function (resp) {
        if (!resp.ok) throw new Error('Error de red (' + resp.status + ')');
        return resp.json();
      })
      .then(function (res) {
        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'Respuesta inválida del servidor');
        }
        // Carrito limpio antes de mostrar la alerta
        guardarCarrito([]);
        render();
        dialogo(
          '¡Pedido apartado!\n\n' +
          'Número de pedido: ' + res.pedido + '\n' +
          'Total: ' + formatoMoneda.format(res.total) + '\n\n' +
          '¡Gracias por tu confianza!'
        );
      })
      .catch(function (err) {
        // El carrito se conserva para poder reintentar
        dialogo('No pudimos registrar tu pedido. Inténtalo de nuevo.\n\n' + err.message);
      })
      .then(function () {
        bloquearCheckout(false);
      });
  }

  // ---------- Eventos ----------
  lista.addEventListener('click', function (e) {
    var boton = e.target.closest('[data-accion]');
    if (!boton) return;
    var fila = boton.closest('.cart-row');
    var indice = parseInt(fila.getAttribute('data-index'), 10);
    var carrito = leerCarrito();
    if (!carrito[indice]) return;

    var accion = boton.getAttribute('data-accion');
    if (accion === 'mas') {
      carrito[indice].cantidad += 1;
    } else if (accion === 'menos') {
      carrito[indice].cantidad = Math.max(1, carrito[indice].cantidad - 1);
    } else if (accion === 'eliminar') {
      carrito.splice(indice, 1);
    }

    guardarCarrito(carrito);
    render();
  });

  btnVaciar.addEventListener('click', function () {
    dialogo('¿Seguro que quieres vaciar tu carrito?', { confirmar: true, textoOk: 'Sí, vaciar' })
      .then(function (acepto) {
        if (acepto) {
          guardarCarrito([]);
          render();
        }
      });
  });

  btnCheckout.addEventListener('click', function (e) {
    e.preventDefault();
    registrarPedido();
  });

  // Si el carrito cambia en otra pestaña, se actualiza aquí
  window.addEventListener('storage', function (e) {
    if (e.key === CLAVE_CARRITO) render();
  });

  // Enlaces de regreso al menú
  Array.prototype.forEach.call(document.querySelectorAll('[data-ir-menu]'), function (a) {
    a.setAttribute('href', PAGINA_MENU);
  });

  render();
})();