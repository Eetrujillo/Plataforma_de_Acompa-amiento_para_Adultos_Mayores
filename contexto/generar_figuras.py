# -*- coding: utf-8 -*-
"""Genera las figuras del documento: flujo de la solución y cronograma."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

C_BOX = "#dbe9f5"
C_EDGE = "#3a6ea5"
C_TXT = "#1a1a1a"

def caja(ax, x, y, w, h, titulo, sub, color=C_BOX):
    p = FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.02",
                       linewidth=1.4, edgecolor=C_EDGE, facecolor=color)
    ax.add_patch(p)
    ax.text(x + w / 2, y + h * 0.62, titulo, ha="center", va="center",
            fontsize=10.5, fontweight="bold", color=C_TXT, wrap=True)
    ax.text(x + w / 2, y + h * 0.28, sub, ha="center", va="center",
            fontsize=8.5, color="#444444", wrap=True)

def flecha(ax, x1, y1, x2, y2):
    a = FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>",
                        mutation_scale=16, linewidth=1.4, color=C_EDGE)
    ax.add_patch(a)

def figura1():
    fig, ax = plt.subplots(figsize=(9, 4.6), dpi=200)
    ax.set_xlim(0, 10); ax.set_ylim(0, 6); ax.axis("off")
    caja(ax, 0.3, 4.3, 4.0, 1.3,
         "Aplicación móvil de la persona\nadulta mayor (Android)",
         "Agenda del día · Recordatorios · Botón de ayuda (SOS)")
    caja(ax, 5.7, 4.3, 4.0, 1.3,
         "Plataforma web del familiar\no cuidador",
         "Panel de avance del día · Centro de alertas")
    caja(ax, 3.0, 2.3, 4.0, 1.3,
         "Interfaz de programación central",
         "Autenticación · Consentimiento registrado · Reglas de negocio")
    caja(ax, 3.0, 0.3, 4.0, 1.3,
         "Base de datos",
         "Rutinas, cumplimiento, alertas y consentimientos")
    flecha(ax, 2.3, 4.3, 4.2, 3.6)
    flecha(ax, 7.7, 4.3, 5.8, 3.6)
    flecha(ax, 5.0, 2.3, 5.0, 1.6)
    fig.savefig("fig1_flujo.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)

def figura2():
    filas = [
        ("Fase 1 · Requisitos",                 1, 2,  "#7fa8c9"),
        ("Fase 2 · Arquitectura y datos",       3, 3,  "#7fa8c9"),
        ("Sprint 1 · Fundaciones e identidad",  6, 2,  "#8fbf8f"),
        ("Sprint 2 · Núcleo y vinculación",      8, 3,  "#8fbf8f"),
        ("Sprint 3 · Emergencias y cierre",     11, 3,  "#8fbf8f"),
        ("Cierre documental",                  14, 2,  "#d9b46a"),
        ("Sustentación",                       16, 1,  "#d9b46a"),
    ]
    fig, ax = plt.subplots(figsize=(9.5, 3.8), dpi=200)
    for i, (nombre, ini, dur, color) in enumerate(reversed(filas)):
        ax.barh(i, dur, left=ini - 0.5, height=0.55, color=color,
                edgecolor="#555555", linewidth=0.8)
        ax.text(ini - 0.5 + dur / 2, i, f"Sem. {ini}" + (f"–{ini + dur - 1}" if dur > 1 else ""),
                ha="center", va="center", fontsize=8.5, color="#222222")
    ax.set_yticks(range(len(filas)))
    ax.set_yticklabels([f[0] for f in reversed(filas)], fontsize=9)
    ax.set_xticks(range(1, 17))
    ax.set_xticklabels(range(1, 17), fontsize=8)
    ax.set_xlabel("Semana del periodo académico", fontsize=9)
    ax.set_xlim(0.5, 16.5)
    for borde in ("top", "right"):
        ax.spines[borde].set_visible(False)
    ax.grid(axis="x", linestyle=":", linewidth=0.5, alpha=0.6)
    fig.savefig("fig2_cronograma.png", bbox_inches="tight", facecolor="white")
    plt.close(fig)

if __name__ == "__main__":
    figura1()
    figura2()
    print("Figuras generadas: fig1_flujo.png, fig2_cronograma.png")
