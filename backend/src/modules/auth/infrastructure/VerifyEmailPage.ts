import type { Request, Response } from 'express';

/**
 * Página destino del enlace de verificación de correo (HU-002).
 *
 * El correo arma el enlace como `${APP_URL}/verify-email?token=<token en
 * claro>` (docs/auth-api.md:128): un navegador lo abre con GET, y hasta acá
 * esa ruta no existía — el enlace caía en el 404 genérico. La confirmación
 * real sigue siendo `POST /api/auth/verify-email`; esta página es el puente
 * entre el correo y esa API.
 *
 * D1: el GET JAMÁS confirma por sí solo. Los escáneres de correo (antispam,
 * previsualizadores corporativos) hacen prefetch de los enlaces sin que nadie
 * los abra: una confirmación automática en el GET quemaría el token de un
 * solo uso sin intervención humana. La página exige el clic en el botón.
 *
 * D2: el token del query nunca se interpola en el HTML — el JS lo lee del
 * query en el momento del clic — así que un token malicioso no puede inyectar
 * markup. Sin credenciales ni sesión: la página es pública y no consulta el
 * repositorio.
 */
export function verifyEmailPageHandler(_req: Request, res: Response): void {
  res
    .status(200)
    .type('html')
    .set('Cache-Control', 'no-store')
    .send(PAGE_HTML);
}

const PAGE_HTML = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verificación de correo</title>
<style>
  :root { color-scheme: light dark; }
  body {
    font-family: system-ui, sans-serif;
    display: grid;
    place-items: center;
    min-height: 100vh;
    margin: 0;
    padding: 24px;
    background: #f5f7fa;
    color: #1f2933;
  }
  main {
    max-width: 26rem;
    width: 100%;
    background: #fff;
    border-radius: 12px;
    padding: 32px 28px;
    box-shadow: 0 2px 12px rgba(31, 41, 51, 0.08);
    text-align: center;
  }
  h1 { font-size: 1.35rem; margin: 0 0 8px; }
  p { line-height: 1.5; margin: 0 0 20px; color: #52606d; }
  #confirm {
    font: inherit;
    font-weight: 600;
    color: #fff;
    background: #2563eb;
    border: 0;
    border-radius: 8px;
    padding: 12px 24px;
    min-height: 48px;
    cursor: pointer;
    width: 100%;
  }
  #confirm:disabled { opacity: 0.6; cursor: default; }
  #status { margin-top: 20px; font-weight: 600; }
  #status.ok { color: #15803d; }
  #status.error { color: #b91c1c; }
  @media (prefers-color-scheme: dark) {
    body { background: #101828; color: #e4e7eb; }
    main { background: #1f2933; }
    p { color: #9aa5b1; }
  }
</style>
</head>
<body>
<main>
  <h1>Verificación de correo</h1>
  <p id="intro">Tocá el botón para confirmar que este correo es tuyo. Después vas a poder iniciar sesión con normalidad.</p>
  <button id="confirm" type="button">Confirmar mi correo</button>
  <p id="status" role="status"></p>
</main>
<script>
(function () {
  var button = document.getElementById('confirm');
  var status = document.getElementById('status');
  var intro = document.getElementById('intro');
  var token = new URLSearchParams(window.location.search).get('token');
  if (!token) {
    intro.textContent = 'Este enlace de verificación no es válido, ya se usó o venció. Pedí uno nuevo desde la aplicación.';
    button.style.display = 'none';
    return;
  }
  button.addEventListener('click', function () {
    button.disabled = true;
    status.textContent = '';
    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: token })
    }).then(function (response) {
      return response.json().then(function (body) {
        return { ok: response.ok, body: body };
      });
    }).then(function (result) {
      if (result.ok) {
        intro.textContent = 'Correo verificado. Ya podés iniciar sesión.';
        status.textContent = 'Listo \\u2713';
        status.className = 'ok';
        button.style.display = 'none';
      } else {
        var message = result.body && result.body.error && result.body.error.message
          ? result.body.error.message
          : 'No se pudo verificar el correo. Intentá de nuevo.';
        status.textContent = message;
        status.className = 'error';
        button.disabled = false;
      }
    }).catch(function () {
      status.textContent = 'No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.';
      status.className = 'error';
      button.disabled = false;
    });
  });
})();
</script>
</body>
</html>
`;
