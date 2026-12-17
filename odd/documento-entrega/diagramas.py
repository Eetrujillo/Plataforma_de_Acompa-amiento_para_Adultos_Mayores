# -*- coding: utf-8 -*-
"""Diagramas de casos de uso: dibujados al ancho de impresion (6.4 in) con
letra de 9.5 pt, en rejilla de dos columnas, para que se lean al tamano real."""
import os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Ellipse, FancyBboxPatch

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, 'figuras')
os.makedirs(OUT, exist_ok=True)

ANCHO = 6.4          # pulgadas: el ancho con que se inserta en el documento
FUENTE = 9.0         # puntos: tamano real sobre el papel (no se escala)
FUENTE_TITULO = 10.5

ADULTO = [
    'Vincular el teléfono con el QR',
    'Ver la rutina del día',
    'Confirmar una actividad',
    'Deshacer la confirmación',
    'Leer la bitácora del día',
    'Ver la tarjeta de auxilio médico',
    'Llamar al contacto de emergencia',
    'Activar la alerta de emergencia',
    'Conceder o revocar la ubicación',
    'Recibir el recordatorio local',
    'Re-vincular el teléfono',
]

FAMILIAR = [
    'Registrarse y confirmar el correo',
    'Iniciar sesión',
    'Recuperar la contraseña',
    'Crear el perfil y la ficha médica',
    'Generar o regenerar el código QR',
    'Invitar cuidadores y asignar',
    'Reasignar o desvincular el teléfono',
    'Crear y repetir actividades',
    'Editar y retirar actividades',
    'Aprobar las actividades',
    'Escribir una nota en la bitácora',
    'Ver la bitácora y el avance',
    'Ver las alertas y atenderlas',
    'Ubicación y aviso de desconexión',
    'Activar el modo guardia',
]


def dibujar(titulo_caja, actor, casos, archivo):
    filas = (len(casos) + 1) // 2
    alta_fila = 0.46
    paso = 0.62
    margen_sup = 0.42
    alto = margen_sup + filas * paso + 0.28

    fig, ax = plt.subplots(figsize=(ANCHO, alto), dpi=220)
    ax.set_xlim(0, ANCHO)
    ax.set_ylim(0, alto)
    ax.axis('off')

    # frontera del sistema
    x0, x1 = 1.35, ANCHO - 0.05
    ax.add_patch(FancyBboxPatch((x0, 0.22), x1 - x0, alto - 0.42,
                 boxstyle='round,pad=0.0,rounding_size=0.09',
                 linewidth=1.1, edgecolor='#1a1a1a', facecolor='#fafaf7', zorder=0))
    ax.text((x0 + x1) / 2, alto - 0.26, titulo_caja, ha='center', va='center',
            fontsize=FUENTE_TITULO, style='italic', color='#1a1a1a')

    # actor
    aw = 0.60
    ah = alto * 0.42
    ax.add_patch(plt.Circle((aw, ah + 0.30), 0.08, fill=False, lw=1.3, color='#1a1a1a'))
    ax.plot([aw, aw], [ah + 0.22, ah + 0.02], lw=1.3, color='#1a1a1a')
    ax.plot([aw - 0.13, aw + 0.13], [ah + 0.15, ah + 0.15], lw=1.3, color='#1a1a1a')
    ax.plot([aw, aw - 0.10], [ah + 0.02, ah - 0.14], lw=1.3, color='#1a1a1a')
    ax.plot([aw, aw + 0.10], [ah + 0.02, ah - 0.14], lw=1.3, color='#1a1a1a')
    ax.text(aw, ah - 0.34, actor, ha='center', va='center', fontsize=FUENTE, color='#1a1a1a')

    # rejilla de casos: dos columnas de igual ancho
    col_ancho = (x1 - x0 - 0.16) / 2
    col_cx = [x0 + col_ancho / 2 + 0.02, x0 + col_ancho * 1.5 + 0.14]
    el_ancho = col_ancho - 0.06
    el_alto = 0.36
    y_arriba = alto - margen_sup - el_alto / 2

    for i, etiqueta in enumerate(casos):
        col = i % 2
        fila = i // 2
        cx = col_cx[col]
        cy = y_arriba - fila * paso
        # conector detras (los elipses lo tapan en los cruces)
        ax.plot([aw + 0.18, x0 + 0.06 if False else cx - el_ancho / 2],
                [ah + 0.15, cy], lw=0.6, color='#8a8a8a', zorder=1)
        ax.add_patch(Ellipse((cx, cy), el_ancho, el_alto, linewidth=1.0,
                             edgecolor='#1a1a1a', facecolor='#ffffff', zorder=2))
        ax.text(cx, cy, etiqueta, ha='center', va='center', fontsize=FUENTE,
                color='#1a1a1a', zorder=3)

    fig.subplots_adjust(left=0, right=1, top=1, bottom=0)
    fig.savefig(os.path.join(OUT, archivo), format='png', facecolor='white')
    plt.close(fig)
    print('escrito', archivo, '| casos:', len(casos), '| filas:', filas, '| alto', round(alto, 2), 'in')


dibujar('Aplicación del adulto mayor', 'Persona' + chr(10) + 'adulta mayor', ADULTO, 'casos-adulto.png')
dibujar('Aplicación del familiar o cuidador', 'Familiar o' + chr(10) + 'cuidador', FAMILIAR, 'casos-familiar.png')
