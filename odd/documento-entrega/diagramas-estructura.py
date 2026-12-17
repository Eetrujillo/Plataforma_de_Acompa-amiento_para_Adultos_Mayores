# -*- coding: utf-8 -*-
"""Cinco diagramas estructurales del documento de grado, dibujados al ancho
real de impresion (6.4 in) con letra de 9 a 10 pt, para que se lean en papel.

Figuras producidas en figuras/ (todas de 6.4 in de ancho, dpi 220):
  flujo.png            flujo de la solucion
  arquitectura.png     arquitectura hexagonal
  modelo-datos.png     colecciones principales
  dos-aplicaciones.png dos aplicaciones desde una sola base de codigo
  despliegue.png       repositorio, CI, APK, VPS, nginx, backend y Mongo

Al final se comprueba, midiendo la caja real de cada texto, que ningun rotulo
se salga de su caja ni del lienzo.
"""
import os
import struct

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Arc, Ellipse, FancyBboxPatch, Rectangle

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, 'figuras')

ANCHO = 6.4          # pulgadas: ancho real de impresion
DPI = 220
FS = 9.0             # puntos: minimo permitido
FS_T = 9.5           # titulos de grupo (tambien >= 9)
TINTA = '#111111'
GRIS = '#5a5a5a'
FONDO_GRUPO = '#f6f6f3'
FONDO_CAJA = '#ffffff'
MARGEN_TEXTO = 0.035


def redondeada(x, y, w, h, radio=0.06):
    return FancyBboxPatch((x, y), w, h,
                          boxstyle='round,pad=0.0,rounding_size=%s' % radio,
                          linewidth=1.0, edgecolor=TINTA, facecolor=FONDO_CAJA,
                          zorder=2)


class Lienzo(object):
    def __init__(self, alto):
        self.alto = alto
        self.fig, self.ax = plt.subplots(figsize=(ANCHO, alto), dpi=DPI)
        self.ax.set_xlim(0, ANCHO)
        self.ax.set_ylim(0, alto)
        self.ax.axis('off')
        self.registros = []   # (texto, artista, (x0, y0, x1, y1))
        self.hojas = []       # cajas hoja, para detectar solapes

    # --- primitivas -----------------------------------------------------
    def _texto(self, cx, cy, texto, fs, limites, negrita=False, ha='center',
               va='center', color=TINTA):
        t = self.ax.text(cx, cy, texto, ha=ha, va=va, fontsize=fs, color=color,
                         zorder=4, linespacing=1.22,
                         fontweight='bold' if negrita else 'normal')
        self.registros.append((texto, t, limites))
        return t

    def caja(self, x, y, w, h, texto, fs=FS, negrita=False, cara=FONDO_CAJA,
             radio=0.06):
        self.ax.add_patch(redondeada(x, y, w, h, radio))
        if cara != FONDO_CAJA:
            self.ax.patches[-1].set_facecolor(cara)
        self.hojas.append((x, y, x + w, y + h, texto))
        self._texto(x + w / 2.0, y + h / 2.0, texto, fs,
                    (x, y, x + w, y + h), negrita=negrita)

    def rect(self, x, y, w, h, texto, fs=FS, negrita=False):
        self.ax.add_patch(Rectangle((x, y), w, h, linewidth=1.0,
                                    edgecolor=TINTA, facecolor=FONDO_CAJA,
                                    zorder=2))
        self.hojas.append((x, y, x + w, y + h, texto))
        self._texto(x + w / 2.0, y + h / 2.0, texto, fs,
                    (x, y, x + w, y + h), negrita=negrita)

    def grupo(self, x, y, w, h, titulo, banda=0.36, fs=FS_T):
        """Marco contenedor con su titulo centrado en la banda superior."""
        self.ax.add_patch(redondeada(x, y, w, h, 0.08))
        self.ax.patches[-1].set_facecolor(FONDO_GRUPO)
        self._texto(x + w / 2.0, y + h - banda / 2.0 - 0.02, titulo, fs,
                    (x + 0.04, y + h - banda, x + w - 0.04, y + h - 0.02))

    def texto(self, x, y, texto, fs=FS, ha='left', negrita=False, color=TINTA):
        return self._texto(x, y, texto, fs, (0, 0, ANCHO, self.alto),
                           negrita=negrita, ha=ha, color=color)

    def flecha(self, p1, p2, punteada=False, doble=False, lw=1.0):
        estilo = '<|-|>' if doble else '-|>'
        ls = (0, (1.8, 1.5)) if punteada else '-'
        self.ax.annotate('', xy=p2, xytext=p1,
                         arrowprops=dict(arrowstyle=estilo, lw=lw,
                                         color=TINTA, linestyle=ls,
                                         shrinkA=0, shrinkB=0,
                                         mutation_scale=9), zorder=2)

    def linea(self, xs, ys, punteada=False, lw=0.9):
        ls = (0, (1.8, 1.5)) if punteada else '-'
        self.ax.plot(xs, ys, color=TINTA, lw=lw, linestyle=ls, zorder=2,
                     solid_capstyle='butt')

    def cilindro(self, cx, y0, w, h, texto, ry=0.11, fs=FS):
        rx = w / 2.0
        self.ax.add_patch(Rectangle((cx - rx, y0 + ry), w, h - 2 * ry,
                                    facecolor=FONDO_CAJA, edgecolor='none',
                                    zorder=2))
        self.ax.plot([cx - rx, cx - rx], [y0 + ry, y0 + h - ry],
                     color=TINTA, lw=1.0, zorder=3)
        self.ax.plot([cx + rx, cx + rx], [y0 + ry, y0 + h - ry],
                     color=TINTA, lw=1.0, zorder=3)
        self.ax.add_patch(Arc((cx, y0 + ry), w, 2 * ry, theta1=180, theta2=360,
                              color=TINTA, lw=1.0, zorder=3))
        self.ax.add_patch(Ellipse((cx, y0 + h - ry), w, 2 * ry,
                                  facecolor=FONDO_CAJA, edgecolor=TINTA,
                                  lw=1.0, zorder=3))
        self._texto(cx, y0 + h / 2.0 - ry / 2.0, texto, fs,
                    (cx - rx, y0 + ry, cx + rx, y0 + h - 2 * ry))
        self.hojas.append((cx - rx, y0, cx + rx, y0 + h, texto))

    # --- cierre ---------------------------------------------------------
    def comprobar(self, nombre):
        self.fig.canvas.draw()
        r = self.fig.canvas.get_renderer()
        inv = self.ax.transData.inverted()
        fallos = []
        for etiqueta, t, (x0, y0, x1, y1) in self.registros:
            bb = t.get_window_extent(renderer=r)
            ax0, ay0 = inv.transform((bb.x0, bb.y0))
            ax1, ay1 = inv.transform((bb.x1, bb.y1))
            chico = (ax0 < x0 + MARGEN_TEXTO or ax1 > x1 - MARGEN_TEXTO or
                     ay0 < y0 + MARGEN_TEXTO or ay1 > y1 - MARGEN_TEXTO)
            fuera = ax0 < 0.02 or ax1 > ANCHO - 0.02 or ay0 < 0.02 or ay1 > self.alto - 0.02
            if chico or fuera:
                fallos.append((etiqueta,
                               (round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3)),
                               (round(ax0, 3), round(ay0, 3), round(ax1, 3), round(ay1, 3)),
                               'FUERA DEL LIENZO' if fuera else 'no cabe en su caja'))
        return fallos

    def guardar(self, archivo):
        self.fig.subplots_adjust(left=0, right=1, top=1, bottom=0)
        alto = self.alto
        fallos = self.comprobar(archivo)
        ruta = os.path.join(OUT, archivo)
        self.fig.savefig(ruta, format='png', dpi=DPI, facecolor='white')
        plt.close(self.fig)
        px = ancho_px(ruta)
        print('%-20s alto=%.2f in  %dx%d px  ->  %.3f x %.3f in  %s' % (
            archivo, alto, px[0], px[1], px[0] / float(DPI), px[1] / float(DPI),
            'OK' if not fallos else 'REVISAR %d rotulo(s)' % len(fallos)))
        for f in fallos:
            linea = '    ! %-40s caja=%s texto=%s  %s' % (
                f[0].replace('\n', ' / '), f[1], f[2], f[3])
            print(linea.encode('ascii', 'replace').decode('ascii'))
        # solapes entre cajas hoja
        for i in range(len(self.hojas)):
            a = self.hojas[i]
            for j in range(i + 1, len(self.hojas)):
                b = self.hojas[j]
                if (min(a[2], b[2]) - max(a[0], b[0]) > 0.01 and
                        min(a[3], b[3]) - max(a[1], b[1]) > 0.01):
                    par = u'%s / %s' % (a[4], b[4])
                    print(('    ! solape: ' + par.replace('\n', ' '))
                          .encode('ascii', 'replace').decode('ascii'))
                    fallos.append(('solape', par, par, 'cajas superpuestas'))
        return fallos


def ancho_px(ruta):
    with open(ruta, 'rb') as fh:
        cab = fh.read(24)
    w, h = struct.unpack('>II', cab[16:24])
    return w, h


def rejilla(x, w, n, sep):
    """Reparte n columnas iguales dentro de un ancho w."""
    ancho = (w - sep * (n - 1)) / float(n)
    return [x + i * (ancho + sep) for i in range(n)], ancho


# ---------------------------------------------------------------- 1. flujo
def fig_flujo():
    alto = 5.96
    L = Lienzo(alto)

    # Fila A: app del adulto mayor, con sus colas offline
    hA = 1.00
    yA = alto - 0.06 - hA
    L.grupo(0.05, yA, 6.30, hA, u'Adulto mayor \u00b7 APK 1 (sin credenciales)')
    xs, w = rejilla(0.17, 6.06, 4, 0.10)
    for x, txt in zip(xs, [u'Canje del QR de\nvinculaci\u00f3n',
                           u'Rutina del d\u00eda \u00b7\nconfirmar y deshacer',
                           u'Banda SOS \u00b7 ficha\nm\u00e9dica \u00b7 Llamar',
                           u'Colas offline:\ncach\u00e9 \u00b7 SOS sin red']):
        L.caja(x, yA + 0.11, w, hA - 0.46, txt)

    # Fila B: backend con sus nueve modulos
    hB = 1.70
    yB = yA - 0.36 - hB
    L.grupo(0.05, yB, 6.30, hB,
            u'Backend API \u00b7 Node.js 20 + Express \u00b7 hexagonal (9 m\u00f3dulos)')
    modulos = ['auth', 'seniors', 'pairing',
               'network', 'activities', 'logbook',
               'sos', 'location', 'device']
    xs, w = rejilla(0.17, 6.06, 3, 0.16)
    hfila = 0.34
    sep_fila = 0.08
    for i, mod in enumerate(modulos):
        col, fila = i % 3, i // 3
        y = yB + hB - 0.36 - 0.06 - hfila - fila * (hfila + sep_fila)
        L.caja(xs[col], y, w, hfila, mod)

    # Fila C: MongoDB y Socket.IO
    hC = 0.52
    yC = yB - 0.36 - hC
    L.caja(0.05, yC, 3.05, hC, u'MongoDB 7 \u00b7 replica set rs0')
    L.caja(3.30, yC, 3.05, hC, u'Socket.IO 4 \u00b7 avisos en tiempo real')

    # Fila D: panel del familiar o cuidador
    hD = 1.58
    yD = yC - 0.36 - hD
    L.grupo(0.05, yD, 6.30, hD,
            u'Familiar o cuidador \u00b7 APK 2 (panel dual) \u00b7 consume la API por HTTPS')
    paneles = [u'Registro y sesi\u00f3n', u'Perfil y ficha m\u00e9dica',
               u'QR del adulto /\nQR del cuidador',
               u'Actividades: crear \u00b7\naprobar \u00b7 retirar',
               u'Centro de alertas\nSOS + mapa',
               u'Bit\u00e1cora y\nubicaci\u00f3n del d\u00eda']
    xs, w = rejilla(0.17, 6.06, 3, 0.16)
    hp = 0.48
    for i, txt in enumerate(paneles):
        col, fila = i % 3, i // 3
        y = yD + hD - 0.36 - 0.06 - hp - fila * (hp + 0.10)
        L.caja(xs[col], y, w, hp, txt)

    # Flechas entre filas, con su rotulo al costado
    y_med = (yA + yB + hB) / 2.0
    L.flecha((1.30, yA), (1.30, yB + hB))
    L.texto(1.45, y_med, u'HTTPS (sin credenciales)', fs=FS)

    y_med = (yB + yC + hC) / 2.0
    L.flecha((1.55, yB), (1.55, yC + hC))
    L.texto(1.70, y_med, u'Mongoose', fs=FS)
    L.flecha((4.82, yB), (4.82, yC + hC))
    L.texto(4.97, y_med, u'eventos', fs=FS)

    y_med = (yC + yD + hD) / 2.0
    L.flecha((4.82, yC), (4.82, yD + hD))
    L.texto(4.97, y_med, u'avisos en vivo', fs=FS)

    return L.guardar('flujo.png')


# --------------------------------------------------------- 2. arquitectura
def fig_arquitectura():
    alto = 5.74
    L = Lienzo(alto)
    IX0, IW = 0.05, 4.50     # columna de capas

    # Conduccion (drivers)
    hG = 1.00
    yG = alto - 0.06 - hG
    L.grupo(IX0, yG, IW, hG, u'Conducci\u00f3n (drivers)')
    xs, w = rejilla(IX0 + 0.12, IW - 0.24, 2, 0.15)
    for x, txt in zip(xs, [u'Apps m\u00f3viles (Axios)', u'Pruebas']):
        L.caja(x, yG + 0.10, w, hG - 0.48, txt)

    # Infraestructura - adaptadores
    hI = 1.30
    yI = yG - 0.44 - hI
    L.grupo(IX0, yI, IW, hI, u'Infraestructura \u2014 adaptadores')
    xs, w = rejilla(IX0 + 0.12, IW - 0.24, 2, 0.15)
    ha = 0.34
    for fila, par in enumerate([(u'Socket.IO realtime', u'Rutas Express (controladores)'),
                                (u'Mail \u00b7 QR \u00b7 Push', u'Repositorios Mongoose')]):
        y = yI + hI - 0.36 - 0.06 - ha - fila * (ha + 0.10)
        for col, txt in enumerate(par):
            L.caja(xs[col], y, w, ha, txt)

    # Aplicacion
    hA = 1.06
    yA = yI - 0.44 - hA
    L.grupo(IX0, yA, IW, hA, u'Aplicaci\u00f3n \u2014 casos de uso y puertos')
    L.caja(IX0 + 0.12, yA + 0.10, IW - 0.24, hA - 0.48,
           u'auth \u00b7 seniors \u00b7 pairing \u00b7 network \u00b7 activities\n'
           u'logbook \u00b7 sos \u00b7 location \u00b7 device')

    # Dominio
    hD = 1.00
    yD = yA - 0.44 - hD
    L.grupo(IX0, yD, IW, hD, u'Dominio \u2014 reglas puras, sin infraestructura')
    L.caja(IX0 + 0.12, yD + 0.10, IW - 0.24, hD - 0.48,
           u'Aprobaci\u00f3n \u00b7 soft-delete \u00b7 una SOS abierta\n'
           u'hora de pared \u00b7 roles y v\u00ednculos')

    # MongoDB, a la derecha de la infraestructura
    x_rep = xs[1] + w
    L.cilindro(5.60, yI - 0.10, 1.45, 1.30, u'MongoDB 7\nreplica set rs0')
    L.flecha((x_rep, yI + hI - 0.36 - 0.06 - ha - (ha + 0.10) + ha / 2.0),
             (5.60 - 0.725, yI - 0.10 + 0.65))

    # Flechas entre capas
    L.flecha((xs[1] + w / 2.0, yG), (xs[1] + w / 2.0, yI + hI))
    L.texto(xs[1] + w / 2.0 + 0.12, (yG + yI + hI) / 2.0, u'entrada HTTP')

    L.flecha((1.10, yI), (1.10, yA + hA), punteada=True, doble=True)
    L.texto(1.24, (yI + yA + hA) / 2.0, u'puertos (interfaces)')

    L.flecha((2.30, yA), (2.30, yD + hD))
    L.texto(2.44, (yA + yD + hD) / 2.0, u'reglas de negocio')

    return L.guardar('arquitectura.png')



# --------------------------------------------------------- 3. modelo-datos
def fig_modelo_datos():
    tarjetas = [
        ('users', [u'email', u'passwordHash', u'sessionVersion', u'consentimiento']),
        ('seniors', [u'fullName', u'timezone', u'fichaMedica', u'deviceHeartbeat']),
        ('seniorlinks', [u'seniorId', u'userId', u'rol', u'estado']),
        ('activities', [u'seniorId', u'titulo', u'reglaRepeticion', u'deletedAt']),
        ('logentries', [u'seniorId', u'body', u'createdAt', u'authorRole']),
        ('sosalerts', [u'seniorId', u'status', u'activatedAt', u'location']),
        ('locationpoints', [u'seniorId', u'coords', u'createdAt']),
        ('tokens', [u'hash (SHA-256)', u'tipo', u'expiraEn']),
        ('Relaciones', [u'seniorId \u2192 seniors', u'userId \u2192 users',
                        u'series \u2192 occurrences']),
    ]
    h = 1.42
    sep_v = 0.22
    alto = 3 * h + 2 * sep_v + 0.16
    L = Lienzo(alto)
    xs, w = rejilla(0.05, 6.30, 3, 0.15)
    for i, (nombre, campos) in enumerate(tarjetas):
        col, fila = i % 3, i // 3
        x = xs[col]
        y = alto - 0.08 - h - fila * (h + sep_v)
        L.ax.add_patch(redondeada(x, y, w, h, 0.07))
        # banda del encabezado
        L.ax.add_patch(Rectangle((x + 0.02, y + h - 0.32), w - 0.04, 0.30,
                                 linewidth=0.0, facecolor='#ecece8', zorder=3))
        L._texto(x + w / 2.0, y + h - 0.17, nombre, FS_T,
                 (x + 0.04, y + h - 0.34, x + w - 0.04, y + h - 0.02),
                 negrita=True)
        # campos
        yf = y + h - 0.50
        for campo in campos:
            L._texto(x + 0.12, yf, campo, FS,
                     (x + 0.04, yf - 0.115, x + w - 0.04, yf + 0.115), ha='left')
            yf -= 0.23
    return L.guardar('modelo-datos.png')


# ---------------------------------------------------- 4. dos aplicaciones
def fig_dos_aplicaciones():
    alto = 4.28
    L = Lienzo(alto)

    # Base de codigo comun
    xg, wg = 0.05, 2.40
    yg, hg = 0.10, alto - 0.16
    L.grupo(xg, yg, wg, hg, u'Base de c\u00f3digo com\u00fan\n(React Native + TypeScript)',
            banda=0.56)
    piezas = [u'Cliente HTTP (Axios)', u'Sesi\u00f3n Keystore + MMKV',
              u'Realtime socket.io-client', u'Modelos de dominio']
    hp = 0.68
    sep = 0.20
    y_tope = yg + hg - 0.56 - 0.10
    for i, txt in enumerate(piezas):
        L.caja(xg + 0.12, y_tope - hp - i * (hp + sep), wg - 0.24, hp, txt)

    # Las dos apps
    xa, wa = 2.90, 3.45
    y_ad = 2.38
    h_ad = alto - 0.10 - y_ad
    L.grupo(xa, y_ad, wa, h_ad, u'APK adulto (flavor -Pbinario=adulto)')
    L.caja(xa + 0.12, y_ad + 0.12, 1.20, h_ad - 0.56, u'index.adulto.js')
    L.caja(xa + 1.47, y_ad + 0.12, wa - 1.59, h_ad - 0.56,
           u'Rutina \u00b7 SOS \u00b7 ficha\nm\u00e9dica \u00b7 QR \u00b7 bit\u00e1cora\ny ubicaci\u00f3n')
    L.flecha((xa + 1.32, y_ad + 0.12 + (h_ad - 0.56) / 2.0),
             (xa + 1.47, y_ad + 0.12 + (h_ad - 0.56) / 2.0))

    y_fa = 0.10
    h_fa = 1.84
    L.grupo(xa, y_fa, wa, h_fa, u'APK familiar (flavor -Pbinario=familiar)')
    L.caja(xa + 0.12, y_fa + 0.12, 1.20, h_fa - 0.56, u'index.familiar.js')
    L.caja(xa + 1.47, y_fa + 0.12, wa - 1.59, h_fa - 0.56,
           u'Panel \u00b7 actividades \u00b7 QR\n\u00b7 centro SOS + mapa\n\u00b7 bit\u00e1cora')
    L.flecha((xa + 1.32, y_fa + 0.12 + (h_fa - 0.56) / 2.0),
             (xa + 1.47, y_fa + 0.12 + (h_fa - 0.56) / 2.0))

    # La base alimenta a las dos apps; las apps no comparten pantallas
    L.flecha((xg + wg, y_ad + 0.55), (xa, y_ad + 0.55))
    L.flecha((xg + wg, y_fa + 0.55), (xa, y_fa + 0.55))
    L.flecha((xa + 0.35, y_fa + h_fa), (xa + 0.35, y_ad), punteada=True, doble=True)
    L.texto(xa + 0.48, (y_fa + h_fa + y_ad) / 2.0,
            u'no comparte pantallas ni navegaci\u00f3n')

    return L.guardar('dos-aplicaciones.png')


# ------------------------------------------------------------ 5. despliegue
def fig_despliegue():
    alto = 5.16
    L = Lienzo(alto)

    # geometria del VPS (Docker Compose): de abajo hacia arriba
    xv, wv = 2.45, 3.90
    yv = 0.12
    h_mo = 0.92
    y_mo = yv + 0.14
    h_be = 0.76
    y_be = y_mo + h_mo + 0.38
    h_ng = 0.70
    y_ng = y_be + h_be + 0.40
    hv = y_ng + h_ng + 0.40 - yv

    # Repositorio y workflow, a la izquierda
    hw = 0.60
    y_repo = alto - 0.08 - hw
    y_wf = y_ng + h_ng / 2.0 - hw / 2.0
    L.caja(0.05, y_repo, 2.15, hw, u'Repositorio Git \u00b7 GitHub Actions')
    L.caja(0.05, y_wf, 2.15, hw, u'Workflow deploy \u00b7 SSH al VPS')
    L.flecha((0.45, y_repo), (0.45, y_wf + hw))
    L.texto(0.58, (y_repo + y_wf + hw) / 2.0, u'push a prod')

    # APK, arriba a la derecha
    L.caja(2.60, y_repo, 1.80, hw, u'APK adulto mayor')
    L.caja(4.55, y_repo, 1.80, hw, u'APK familiar')

    L.grupo(xv, yv, wv, hv, u'VPS (Docker Compose)')
    L.caja(xv + 0.18, y_ng, wv - 0.36, h_ng,
           u'nginx 1.27 \u00b7 proxy inverso\nde la API')
    L.caja(xv + 0.18, y_be, wv - 0.36, h_be,
           u'backend (contenedor)\nNode.js 20 + Express \u00b7 puerto 3500')
    L.cilindro(xv + wv / 2.0, y_mo, 2.10, h_mo, u'mongo:7\nreplica set rs0')

    # Flechas dentro del VPS
    xc = xv + 0.18 + (wv - 0.36) / 2.0
    L.flecha((xc, y_ng), (xc, y_be + h_be))
    L.texto(xc + 0.12, (y_ng + y_be + h_be) / 2.0, u'ruta /')
    L.flecha((xv + wv / 2.0, y_be), (xv + wv / 2.0, y_mo + h_mo))

    # Entradas al VPS
    L.flecha((2.20, y_wf + hw / 2.0), (xv + 0.18, y_wf + hw / 2.0))
    L.flecha((3.50, y_repo), (3.50, y_ng + h_ng))
    L.texto(3.62, (y_repo + y_ng + h_ng) / 2.0, u'HTTPS')
    L.flecha((5.45, y_repo), (5.45, y_ng + h_ng))
    L.texto(5.57, (y_repo + y_ng + h_ng) / 2.0, u'HTTPS')

    return L.guardar('despliegue.png')


def main():
    os.makedirs(OUT, exist_ok=True)
    fallos = []
    fallos += fig_flujo()
    fallos += fig_arquitectura()
    fallos += fig_modelo_datos()
    fallos += fig_dos_aplicaciones()
    fallos += fig_despliegue()
    print('\nrotulos con problema:', len(fallos))
    return 0 if not fallos else 1


import sys
sys.exit(main())
