# -*- coding: utf-8 -*-
"""Verificacion del rediseno de los 23 artboards (diseno, no codigo de la app)."""
import glob, os, re, sys

BASE = os.path.dirname(os.path.abspath(__file__))

TOKENS = {
    '#FAF8F3', '#E9E5DB', '#FFFFFF', '#24313B', '#51616D', '#D9D5CB',
    '#1B6B43', '#E3F1E7', '#A2570B', '#FBEEDC', '#1A5EA8', '#E4EEF8',
    '#B3261E', '#951B14',
}

# barra: destino activo esperado por archivo; None = no lleva barra
NAV_ADULTO = {
    '01-escaneo-qr.html': None, '02-consentimiento.html': None,
    '03-pasos-finales-vinculo.html': None, '04-rutina-dia.html': 'Rutina',
    '05-rutina-estados.html': 'Rutina', '06-confirmar-deshacer.html': 'Rutina',
    '07-sos-presion.html': 'Rutina', '08-sos-envio.html': 'Rutina',
    '09-auxilio-medico.html': 'Auxilio', '10-desvinculado.html': None,
}
NAV_FAMILIAR = {
    'hu-001-registro-familiar.html': None, 'hu-002-verificacion-correo.html': None,
    'hu-003-login-familiar.html': None, 'hu-004-recuperar-contrasena.html': None,
    'hu-005-panel-familiar.html': 'Inicio', 'hu-007-ficha-medica.html': 'Familia',
    'hu-008-qr-vinculacion.html': 'Familia', 'hu-011-red-cuidadores.html': 'Familia',
    'hu-011b-aceptar-invitacion.html': None, 'hu-012-desvinculacion.html': 'Familia',
    'hu-013-crear-actividad.html': 'Rutina', 'hu-017-rutina-familiar.html': 'Rutina',
    'hu-020-bitacora-alertas.html': 'Bitácora',
}

def texto(boton_html):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', boton_html)).strip()

def revisar(carpeta, esperado):
    print('=' * 78)
    print(carpeta)
    print('=' * 78)
    fallos = 0
    for nombre, activo in sorted(esperado.items()):
        ruta = os.path.join(BASE, carpeta, nombre)
        if not os.path.exists(ruta):
            print('  FALTA EL ARCHIVO', nombre); fallos += 1; continue
        t = open(ruta, encoding='utf-8').read()
        avisos = []
        # 1. barras: cuantas y cual activa
        naves = re.findall(r'<nav[^>]*class="tabs"[^>]*>(.*?)</nav>', t, re.S)
        if activo is None:
            if naves: avisos.append('tiene barra y no deberia (%d)' % len(naves))
        else:
            if not naves:
                avisos.append('NO tiene barra')
            else:
                for i, nav in enumerate(naves):
                    actual = re.findall(r'<button[^>]*aria-current="page"[^>]*>(.*?)</button>', nav, re.S)
                    act = texto(actual[0]) if actual else '(ninguno)'
                    if act != activo:
                        avisos.append('barra %d activa=%r esperado=%r' % (i, act, activo))
                    botones = re.findall(r'<button[^>]*>', nav)
                    if len(botones) != 4:
                        avisos.append('barra %d tiene %d destinos' % (i, len(botones)))
        # 2. margen lateral de .screen
        for m in re.finditer(r'\.screen\s*\{([^}]*)\}', t):
            pad = re.search(r'padding\s*:\s*([^;]+)', m.group(1))
            if pad:
                vals = pad.group(1).split()
                lateral = vals[1] if len(vals) > 1 else vals[0]
                if 'px' in lateral and int(re.sub(r'[^0-9]', '', lateral) or 0) < 24:
                    avisos.append('.screen margen lateral %s < 24' % lateral)
        # 3. colores fuera de tokens
        for h in sorted({x.upper() for x in re.findall(r'#[0-9A-Fa-f]{3,6}\b', t)}):
            if h not in TOKENS and h not in ('#FFF',):
                avisos.append('color fuera de tokens %s' % h)
        # 4b. filas de lista: sin columna fija de accion de 130 px (parte el texto)
        for m in re.finditer(r'grid-template-columns\s*:\s*([^;}\n]+)', t):
            cols = m.group(1)
            if '130px' in cols.replace(' ', ''):
                avisos.append('grid de fila con columna fija de 130 px: %s' % cols.strip()[:60])
        # 4. mayusculas sostenidas
        if 'text-transform:uppercase' in t.replace(' ', ''):
            avisos.append('usa text-transform:uppercase')
        # 5. colores escritos a mano en botones
        for m in re.finditer(r'<button[^>]*style="[^"]*color[^"]*"', t):
            avisos.append('boton con color inline: %s' % m.group(0)[:60])
        # 6. etiquetas balanceadas
        for et in ('div', 'section', 'nav', 'button'):
            ab = len(re.findall(r'<%s[\s>]' % et, t)); ci = len(re.findall(r'</%s>' % et, t))
            if ab != ci:
                avisos.append('etiquetas <%s> desbalanceadas: %d abre, %d cierra' % (et, ab, ci))
        if avisos:
            fallos += len(avisos)
            print('  [%s]' % nombre)
            for a in avisos: print('      -', a)
        else:
            print('  ok  %s' % nombre)
    return fallos

f = revisar('adulto-mayor-flujo', NAV_ADULTO) + revisar('cuidador-flujo', NAV_FAMILIAR)
print()
print('TOTAL fallos:', f)
sys.exit(1 if f else 0)
