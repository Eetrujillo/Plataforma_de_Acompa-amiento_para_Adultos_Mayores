# Sistema de diseño — Plataforma de acompañamiento

Sincronizado desde los tokens reales de la aplicación, no desde `mobile-app/src/global.css`
(ese archivo pertenece a un proyecto Expo de plantilla y no es la app).

La aplicación produce **dos binarios** con temas propios e independientes: el del **adulto
mayor** (`mobile/src/adulto/tema/`) y el del **familiar o cuidador**
(`mobile/src/familiar/tema/`). Ninguno importa los tokens del otro; los colores coinciden
porque los dos se copiaron de los mismos artboards aprobados, y las escalas tipográficas,
los radios y las medidas táctiles difieren porque la audiencia difiere. Todo valor de esta
página existe en esos archivos: no hay ninguno inventado.

## Colores

Los dos binarios comparten doce colores. El adulto mayor agrega tres exclusivos del botón de
emergencia.

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `fondo` | `#FAF8F3` | Fondo de pantalla | `mobile/src/adulto/tema/colores.ts`, `mobile/src/familiar/tema/colores.ts` |
| `lienzo` | `#E9E5DB` | Fondo de la zona de contenido y del marco del teléfono | ambos |
| `superficie` | `#FFFFFF` | Tarjetas, campos y hojas | ambos |
| `tinta` | `#24313B` | Texto principal e iconos | ambos |
| `tintaSecundaria` | `#51616D` | Texto secundario, pistas y ayudas | ambos |
| `linea` | `#D9D5CB` | Bordes y separadores | ambos |
| `exito` | `#1B6B43` | Estado cumplido, confirmaciones | ambos |
| `exitoFondo` | `#E3F1E7` | Fondo del estado cumplido | ambos |
| `aviso` | `#A2570B` | Estado pendiente y avisos | ambos |
| `avisoFondo` | `#FBEEDC` | Fondo del aviso | ambos |
| `info` | `#1A5EA8` | Enlaces, información y foco | ambos |
| `infoFondo` | `#E4EEF8` | Fondo de información | ambos |
| `sos` | `#B3261E` | Botón de emergencia; **exclusivo del SOS** (SN-9) | `mobile/src/adulto/tema/colores.ts` |
| `sosProfundo` | `#951B14` | Sombra inferior del botón de emergencia | `mobile/src/adulto/tema/colores.ts` |
| `sobreSos` | `#FFFFFF` | Texto e icono sobre el botón de emergencia | `mobile/src/adulto/tema/colores.ts` |

Regla SN-9 (del tema del adulto mayor): el rojo es exclusivo del SOS; ningún otro rol
—ni el error de formulario— puede tomarlo.

### Contraste medido (fórmula de luminancia relativa de WCAG 2.2)

| Par | Razón | AA |
| --- | --- | --- |
| `tinta` sobre `fondo` | 12,54:1 | sí |
| `tinta` sobre `superficie` | 13,31:1 | sí |
| `tintaSecundaria` sobre `fondo` | 6,03:1 | sí |
| `tintaSecundaria` sobre `superficie` | 6,40:1 | sí |
| `sobreSos` sobre `sos` | 6,54:1 | sí (texto e icono) |
| `sobreSos` sobre `sosProfundo` | 8,59:1 | sí |
| `exito` sobre `exitoFondo` | 5,57:1 | sí |
| `info` sobre `infoFondo` | 5,57:1 | sí |
| `aviso` sobre `avisoFondo` | 4,70:1 | sí |
| `superficie` sobre `exito` | 6,50:1 | sí |

Umbrales del tema: `UMBRAL_AA_TEXTO` `4.5` y `UMBRAL_AA_GRANDE` `3` (texto grande:
28 o más en el adulto mayor, 26 o más en el familiar). Fuente:
`mobile/src/adulto/tema/contraste.ts` y `mobile/src/familiar/tema/contraste.ts`.

## Tipografía

No hay familia declarada en el tema: los dos binarios usan la pila de fuentes del sistema.
El escalado del texto del sistema está siempre activo (`allowFontScaling`), regla RG-6.

### Adulto mayor

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `tipografia.titulo` | `30 px` | Título de pantalla | `mobile/src/adulto/tema/tipografia.ts` |
| `tipografia.cuerpoGrande` | `22 px` | Cuerpo destacado | idem |
| `tipografia.cuerpo` | `21 px` | Cuerpo de texto | idem |
| `tipografia.etiqueta` | `20 px` | Etiquetas y botones | idem |
| `tipografia.pisoCuerpo` | `20 px` | Mínimo de cuerpo (SN-1) | idem |
| `tipografia.pisoTitulo` | `28 px` | Mínimo de título (SN-1) | idem |
| `tipografia.interlineado` | `1.5` | Interlineado mínimo | idem |

### Familiar o cuidador

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `tipografia.titulo` | `26 px` | Título de pantalla | `mobile/src/familiar/tema/tipografia.ts` |
| `tipografia.cuerpo` | `17 px` | Cuerpo de texto | idem |
| `tipografia.cuerpoSecundario` | `16 px` | Texto secundario y ayudas | idem |
| `tipografia.interlineado` | `1.35` | Interlineado | idem |

## Espaciado

Escala idéntica en los dos binarios.

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `espaciado.xs` | `4 px` | Separación mínima | `mobile/src/adulto/tema/toque.ts`, `mobile/src/familiar/tema/toque.ts` |
| `espaciado.sm` | `8 px` | Separación de controles | ambos |
| `espaciado.md` | `12 px` | Separación interna | ambos |
| `espaciado.lg` | `16 px` | Margen de tarjeta | ambos |
| `espaciado.xl` | `20 px` | Margen de pantalla | ambos |
| `espaciado.xxl` | `28 px` | Separación entre bloques | ambos |

## Radios

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `radio.chico` (adulto) | `14 px` | Campos y controles | `mobile/src/adulto/tema/toque.ts` |
| `radio.medio` (adulto) | `18 px` | Tarjetas | idem |
| `radio.grande` (adulto) | `20 px` | Botones y hojas | idem |
| `radio.redondo` (adulto) | `999 px` | Botón de emergencia y píldoras | idem |
| `radio.chico` (familiar) | `12 px` | Campos y controles | `mobile/src/familiar/tema/toque.ts` |
| `radio.grande` (familiar) | `18 px` | Tarjetas y botones | idem |

## Áreas táctiles

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `toque.minimo` | `48 px` | Mínimo táctil (SN-2), igual en los dos binarios | ambos `toque.ts` |
| `toque.separacion` | `8 px` | Separación mínima entre controles | ambos |
| `toque.boton` (adulto) | `64 px` | Alto del botón principal | `mobile/src/adulto/tema/toque.ts` |
| `toque.botonAuxiliar` (adulto) | `64 px` | Alto del botón auxiliar | idem |
| `toque.botonMini` (adulto) | `52 px` | Alto del botón de acción | idem |
| `toque.anchoBotonMini` (adulto) | `130 px` | Ancho del botón de acción | idem |
| `toque.tarjeta` (adulto) | `96 px` | Alto mínimo de la tarjeta de actividad | idem |
| `toque.sos` (adulto) | `84 px` | Diámetro del botón de emergencia | idem |
| `toque.tarjeta` (familiar) | `72 px` | Alto mínimo de fila o tarjeta | `mobile/src/familiar/tema/toque.ts` |

## Sombras

El tema no declara tokens de sombra. Las sombras que usan los artboards aprobados son dos,
y se documentan con su fuente para no inventar otras:

| Sombra | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `hoja` | `0 10px 30px rgba(40, 35, 20, 0.14)` | Hoja o tarjeta flotante | `design/adulto-mayor-flujo/04-rutina-dia.html` |
| `sosProfundidad` | `inset 0 -6px 0 #951B14` | Relieve inferior del botón de emergencia | idem |

## Movimiento

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `movimiento.duracionMaximaMs` | `200 ms` | Techo de cualquier transición (SN-8) | `mobile/src/adulto/tema/toque.ts` |
| `reducción` | `0 ms` | Nada se anima si el sistema pide menos movimiento | comentario de `toque.ts` (SN-8) |

Curvas y escalonado: no hay ninguno declarado en el tema; no se inventan.

## Reglas de componente

- **SN-1** — cuerpo del adulto mayor de 20 puntos o más y títulos de 28 o más, con escalado
  del sistema siempre activo. Fuente: `mobile/src/adulto/tema/tipografia.ts`.
- **SN-2** — área táctil mínima de 48 por 48 y separación de 8 entre controles; el área
  puede ser mayor que el dibujo, porque cuenta el relleno. Fuente: `toque.ts` (adulto).
- **SN-3** — el contraste se mide con la fórmula de luminancia relativa sobre los pares que
  la pantalla usa; no se estima. Fuente: `contraste.ts`.
- **SN-8** — transiciones de 200 ms como techo y ninguna si el sistema pide menos. Fuente:
  `toque.ts` (adulto).
- **SN-9** — el rojo es exclusivo del botón de emergencia. Fuente: `colores.ts` (adulto).
- **RG-6** — escalado del texto activo en cada texto también en el binario del familiar, y su
  contraste se mide con la misma matemática, en su propio tema. Fuente:
  `mobile/src/familiar/tema/`.
- **Botón de emergencia** — `sos` de fondo, `sobreSos` para el icono y el texto, 84 de
  diámetro, relieve interior de `sosProfundo`, siempre visible en la aplicación del adulto.
- **Tarjeta de actividad** — `superficie` sobre `fondo`, borde `linea`, alto mínimo 96, área
  táctil completa (la tarjeta entera es el control).
- **Aviso de estado** — los pares `exito`/`exitoFondo`, `aviso`/`avisoFondo` e
  `info`/`infoFondo`; el estado nunca se comunica sólo con color (texto o icono además).

## Navegación inferior

Las dos aplicaciones usan una **barra de pestañas fija al pie** para moverse entre sus funciones. No
se inventa: son los destinos que ya declara el navegador de cada binario.

### App del adulto mayor — cuatro destinos fijos

| Destino | Ícono | Pantalla a la que lleva | Activo en |
| --- | --- | --- | --- |
| Rutina | lista con marca | rutina del día | rutina, estados, confirmar, SOS en curso |
| Auxilio | tarjeta con cruz | tarjeta de auxilio médico | tarjeta de auxilio |
| Bitácora | cuaderno | bitácora del día | bitácora |
| Ubicación | pin | consentimiento y envío de ubicación | ubicación |

La barra se apoya **encima** del borde inferior, debajo de la barra fija del SOS: el orden vertical
es contenido que se desplaza, barra del SOS (pista + Llamar + SOS), barra de pestañas, y el área
segura del sistema. El SOS sigue visible en todas las pantallas; la barra no lo tapa ni lo reemplaza.

- Cuatro columnas de **igual ancho**, altura mínima 84 px, separación de 8 px entre destinos.
- Cada destino lleva **ícono y etiqueta de texto** (nunca ícono solo, regla 8 de la skill senior),
  etiqueta de 20 px, ícono de 28 px arriba de la etiqueta.
- Activo: texto en `tinta` con peso 700, ícono en `tinta` y barra indicadora de 4 px arriba de la
  etiqueta; inactivo: `tintaSecundaria`. Se marca con `aria-current="page"`.
- Área táctil de cada destino igual a toda su columna (mínimo 48×48, sobra).
- **Sin barra** en las pantallas previas a la sesión o fuera de ella: escaneo del QR, consentimiento,
  pasos finales de vinculación y desvinculación detectada.

### App del familiar o cuidador — cuatro destinos

| Destino | Activo en |
| --- | --- |
| Inicio | panel del familiar |
| Rutina | rutina del familiar, crear o editar actividad |
| Bitácora | bitácora y centro de alertas |
| Familia | ficha médica, QR de vinculación, red de cuidadores, desvinculación |

- El diseño ya lo trae en el panel (`hu-005-panel-familiar.html`): se replica igual en las demás
  pantallas de la sesión y se agrega en las que faltan.
- Cuatro columnas iguales, alto mínimo 64 px, etiqueta de 16 px, ícono de 24 px encima, activo con
  `aria-current="page"` y peso 700.
- **Sin barra** en registro, verificación de correo, inicio de sesión, recuperación de contraseña y
  aceptación de invitación.

### Anatomía de la barra

```
nav.tabs  →  display:grid; grid-template-columns:repeat(4,1fr); gap:8px;
             background:superficie; border-top:1px solid linea;
             padding: 8px 12px + área segura
nav.tabs button →  columna centrada (ícono arriba, etiqueta abajo), min-height 64 (familiar) /
                   84 (adulto), fondo transparente, borde none, radio 14, font: inherit
nav.tabs button[aria-current="page"] →  color:tinta; font-weight:700
```

## Aire, márgenes y ritmo

Regla de oro: **ningún texto a menos de 16 px de un borde**. Corrige el defecto visto en los
artboards anteriores (texto a 8-10 px del borde).

| Uso | Valor | Fuente |
| --- | --- | --- |
| Margen lateral de pantalla | `24 px` | `espaciado.xl` + 4 |
| Aire superior bajo la barra de estado | `16 px` | `espaciado.lg` |
| Aire inferior antes de la barra de pestañas | `16 px` | `espaciado.lg` |
| Relleno de tarjeta | `18 px 20 px` | `espaciado.lg` + `espaciado.xl` |
| Relleno de aviso o banner | `14 px 18 px` | `espaciado.md` + `espaciado.lg` |
| Separación entre bloques | `16 px` | `espaciado.lg` |
| Separación entre controles | `12 px` | `espaciado.md` |
| Altura de línea | `1.5` (adulto) · `1.4` (familiar) | `tipografia.interlineado` |
| Relleno mínimo de cualquier caja con texto | `14 px` vertical y `18 px` horizontal | esta regla |

## Patrón de opciones y listas

Todas las opciones de una pantalla comparten **una sola anatomía**: lo que cambia es el contenido,
no la forma. Así se acaba la asimetría.

- **Fila de lista** (tarjeta, destino, actividad): una rejilla de **dos columnas**
  `52 px 1fr`. La primera lleva el ícono o el estado (52×52, radio 50 %), la segunda el texto
  (título de 21 px en 700 y debajo el estado en 20 px). Alto mínimo **96 px** (adulto) /
  **72 px** (familiar). Relleno `18 px 20 px`, radio 18 px, borde 2 px `linea`, fondo `superficie`.
- **La acción de una fila va debajo del texto, dentro de la tarjeta**, en una segunda fila que
  ocupa el ancho del relleno: botón de la altura única que corresponda (52 px adulto · 48 px
  familiar), radio 14, uno solo por tarjeta. No hay columna de acción a la derecha: con 390 px de
  pantalla le deja al texto unos 90 px y lo parte una palabra por línea (defecto verificado).
- El texto de una fila nunca queda con menos de **240 px** de ancho a 390 px de pantalla.
- **Rejilla de botones**: `display:grid; grid-template-columns:1fr 1fr; gap:12px`. Los dos botones
  ocupan el mismo ancho, aunque el texto de uno sea más corto. Cuando hay un solo botón ocupa una de
  las dos columnas, nunca todo el ancho.
- **Un solo control primario por pantalla**. El primario es verde (`exito`) con texto blanco; los
  demás son secundarios (`superficie` con borde `tinta`).
- **Alturas y radios únicos**: primario y secundario `64 px` de alto y radio 18 px; el botón pequeño
  `52 px` de alto y `130 px` de ancho, radio 14 px. Cualquier otra altura es un defecto.
- Sin estilos de color escritos a mano en el HTML: siempre `var(--token)`. Los únicos grises
  permitidos son `tintaSecundaria` para texto de apoyo y `linea` para bordes.
- **Sin texto en mayúsculas sostenidas**: las etiquetas de sección van en minúscula con peso 700 y
  20 px (adulto) / 15 px (familiar).
- Un ícono nunca va solo: siempre acompaña a un texto que dice lo mismo.

## Reglas de texto en pantalla

- Cuerpo de 21 px y mínimo 20 px en el adulto mayor; títulos de 30 px y mínimo 28. Alto de línea 1.5.
- El texto de una tarjeta nunca toca el borde: si falta espacio se parte en dos líneas o se acorta la
  frase; no se achica por debajo del piso (regla 1 de la skill senior).
- Una sola familia tipográfica, sin itálicas ni versalitas.
- Los estados se dicen con texto además de color e ícono.
