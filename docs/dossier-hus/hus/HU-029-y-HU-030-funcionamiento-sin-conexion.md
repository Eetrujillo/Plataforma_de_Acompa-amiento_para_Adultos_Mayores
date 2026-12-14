# HU-029 y HU-030 · Funcionamiento sin conexión (cola local, solo cliente)

## Resumen

Lo que el teléfono del adulto mayor deba enviar (cumplimientos de actividades, notas de estado, la ubicación pendiente) se guarda primero en una cola local dentro del dispositivo; si no hay red, espera; cuando la señal vuelve, la cola se vacía enviando todo en orden, y el aviso de desconexión (HU-028) entra en acción mientras tanto.

## Quién la usa

El adulto mayor, sin darse cuenta: su aplicación sigue funcionando igual con o sin señal; el familiar solo nota que los datos llegan tarde cuando la conexión regresa.

## Qué problema resuelve y por qué se decidió

En las zonas rurales del Cauca la cobertura es irregular. Sin esta capacidad, una conexión inestable convertiría la agenda en algo también inestable: un cumplimiento que no se registra se convierte en una falsa alerta por omisión, y una ubicación perdida en una emergencia fallida. El anteproyecto la integra **de forma explícita en el alcance** ("Funcionamiento sin conexión con cola local, HU-029 a HU-030", sección 5.2, Tabla 1) y la asigna al sprint 2, junto con las actividades y la bitácora, "porque es la infraestructura que ambas necesitan".

## Cómo está hecho

- **Todo el trabajo es del cliente móvil** (React Native): la cola vive en el almacenamiento local del teléfono y la sincronización es un proceso de la aplicación, no del servidor.
- **Del servidor** no se agrega nada: la sincronización es cola FIFO (primero entra, primero sale) sobre los mismos endpoints ya existentes; el servidor tampoco puede saber que un mensaje llegó "con retraso" salvo por su propia marca de tiempo.
- La conectividad a la API por HTTPS y el aviso de desconexión del servidor (HU-028) complementan la otra cara del problema (informar al familiar de la caída de señal).

## Decisiones de diseño y su justificación

| Decisión | Por qué |
| --- | --- |
| La cola es del cliente, no del servidor | El servidor no puede retener datos que no han llegado; la cola tiene que vivir donde nace el dato (el teléfono). |
| Se construye junto a actividades y bitácora | El anteproyecto lo declara así en su Tabla 2: no es un módulo aislado, es la infraestructura que sostiene el uso cotidiano. |
| La sincronización respeta el orden de envío | El cumplimiento de "a las 8" no puede llegar después de que el servidor procese el de "a las 9": el orden de la rutina es parte del registro. |
| El aviso de desconexión se deriva del silencio del latido (HU-028) | La cola y el latido se coordinan: mientras hay cola pendiente, es señal de que faltó conexión; el familiar puede enterarse sin esperar a que la app se sincronice. |

## Estado

Cliente móvil pendiente; este es uno de los entregables clave de la aplicación del adulto mayor. Al cierre de este análisis no había lógica de servidor que implementar (por diseño).

## Con qué se conecta

- Alimenta HU-019 (cumplimientos entre varios intentos), HU-021 (el envío de ubicación pendiente) y HU-009/HU-012 (vínculo y desvinculación: la cola no envía datos si el vínculo ya no existe).
- El anteproyecto la declara en los límites de conectividad de la sección 5.6.
