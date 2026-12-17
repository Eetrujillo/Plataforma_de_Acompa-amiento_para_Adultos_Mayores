# -*- coding: utf-8 -*-
"""Dibuja los dos diagramas de casos de uso del documento de grado."""
import os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Ellipse, FancyBboxPatch, Rectangle

BASE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE, 'figuras')
os.makedirs(OUT, exist_ok=True)

ADULTO = [
    'Vincular el telefono con el codigo QR',
    'Ver la rutina del dia',
    'Confirmar una actividad',
    'Deshacer la confirmacion',
    'Leer la bitacora del dia',
    'Ver la tarjeta de auxilio medico',
    'Llamar al contacto de emergencia',
    'Activar la alerta de emergencia',
    'Conceder o revocar la ubicacion',
    'Recibir el recordatorio local',
    'Re-vincular el telefono tras la desvinculacion',
]

FAMILIAR = [
    'Registrarse y confirmar el correo',
    'Iniciar sesion',
    'Recuperar la contrasena',
    'Crear el perfil y la ficha medica',
    'Generar o regenerar el codigo QR',
    'Invitar cuidadores y asignar el perfil',
    'Reasignar y desvincular el dispositivo',
    'Crear y repetir actividades',
    'Editar y retirar actividades',
    'Aprobar las actividades',
    'Escribir una nota en la bitacora',
    'Ver la bitacora y el avance',
    'Ver las alertas y atenderlas',
    'Ver la ubicacion y el aviso de desconexion',
    'Activar el modo guardia',
]

ACENTOS = {
    'telefono': 'teléfono', 'codigo': 'código', 'dia': 'día', 'bitacora': 'bitácora',
    'medico': 'médico', 'ubicacion': 'ubicación', 'desvinculacion': 'desvinculación',
    'contrasena': 'contraseña', 'medica': 'médica', 'sesion': 'sesión', 'Sistema': 'Sistema',
    'desconexion': 'desconexión', 'confirmacion': 'confirmación',
}

def tx(s):
    for k, v in ACENTOS.items():
        s = s.replace(k, v)
    return s

def dibujar(titulo_caja, actor, casos, archivo):
    n = len(casos)
    fig, ax = plt.subplots(figsize=(11, 1.15 + 0.62 * n), dpi=200)
    ax.set_xlim(0, 12)
    ax.set_ylim(0, 1.9 + 0.62 * n)
    ax.axis('off')

    alto = 1.75 + 0.62 * n
    # frontera del sistema
    ax.add_patch(FancyBboxPatch((3.05, 0.45), 8.55, alto - 0.9,
                 boxstyle='round,pad=0.02,rounding_size=0.12',
                 linewidth=1.4, edgecolor='#1a1a1a', facecolor='#fafaf7', zorder=0))
    ax.text(7.3, alto - 0.62, titulo_caja, ha='center', va='center',
            fontsize=11, style='italic', color='#1a1a1a')

    # actor (figura de palo)
    ax_x, ax_y = 1.35, alto - 2.4
    ax.add_patch(plt.Circle((ax_x, ax_y + 0.55), 0.17, fill=False, lw=1.5, color='#1a1a1a'))
    ax.plot([ax_x, ax_x], [ax_y + 0.38, ax_y - 0.05], lw=1.5, color='#1a1a1a')
    ax.plot([ax_x - 0.28, ax_x + 0.28], [ax_y + 0.24, ax_y + 0.24], lw=1.5, color='#1a1a1a')
    ax.plot([ax_x, ax_x - 0.22], [ax_y - 0.05, ax_y - 0.42], lw=1.5, color='#1a1a1a')
    ax.plot([ax_x, ax_x + 0.22], [ax_y - 0.05, ax_y - 0.42], lw=1.5, color='#1a1a1a')
    ax.text(ax_x, ax_y - 0.72, tx(actor), ha='center', va='center', fontsize=9.5,
            color='#1a1a1a')

    # casos de uso
    y0 = alto - 1.25
    paso = 0.62
    for i, c in enumerate(casos):
        y = y0 - i * paso
        ax.add_patch(Ellipse((7.3, y), 6.6, 0.46, linewidth=1.1,
                             edgecolor='#1a1a1a', facecolor='#ffffff', zorder=2))
        ax.text(7.3, y, tx(c), ha='center', va='center', fontsize=9.2, color='#1a1a1a', zorder=3)
        ax.plot([ax_x + 0.30, 4.0], [ax_y + 0.05, y], lw=0.8, color='#555555', zorder=1)

    fig.subplots_adjust(left=0.01, right=0.99, top=0.99, bottom=0.01)
    fig.savefig(os.path.join(OUT, archivo), format='png', bbox_inches='tight', facecolor='white')
    plt.close(fig)
    print('escrito', archivo, '| casos:', n)

dibujar('Aplicación del adulto mayor', 'Persona adulta mayor', ADULTO, 'casos-adulto.png')
dibujar('Aplicación del familiar o cuidador', 'Familiar o cuidador', FAMILIAR, 'casos-familiar.png')
