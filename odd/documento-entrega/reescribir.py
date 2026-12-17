# -*- coding: utf-8 -*-
"""T4 - cuerpo del documento a espanol neutro sin jerga de oficio."""
import json, re, io, sys

EXCLUDE = {19, 20, 21, 22, 23}   # abstract en ingles: no se toca

REG = [
 (r'Vertical Slicing sobre Arquitectura Hexagonal', 'rebanadas verticales sobre arquitectura hexagonal'),
 (r'Vertical Slicing sobre Hexagonal', 'rebanadas verticales sobre arquitectura hexagonal'),
 (r'La apuesta por Vertical Slicing', 'La apuesta por las rebanadas verticales'),
 (r'\bVertical Slicing\b', 'rebanadas verticales'),
 (r'el composition root \(server\.ts\)', 'el punto unico de composicion (el archivo server.ts)'),
 (r'guard requireRole', 'comprobacion de rol'),
 (r'\bsessionVersion\b', 'version de sesion'),
 (r'\breplica set\b', 'conjunto de replicas'),
 (r'\bhealthchecks\b', 'verificaciones de estado'),
 (r'flavors de Gradle', 'variantes de compilacion de Gradle'),
 (r'\bflavors\b', 'variantes'),
 (r'workflow prod\.yml', 'flujo automatico de despliegue'),
 (r'\bworkflow\b', 'flujo de trabajo'),
 (r'\bfailover\b', 'conmutacion por falla'),
 (r'\bnpm run typecheck\b', 'la verificacion de tipos'),
 (r'\btsc --noEmit\b', 'la verificacion de tipos'),
 (r'\btypecheck\b', 'verificacion de tipos'),
 (r'\bnpm test\b', 'la ejecucion de pruebas'),
 (r'\bnpx jest\b', 'la ejecucion de pruebas'),
 (r'\bdobles en memoria\b', 'sustitutos en memoria'),
 (r'\blos pines de persistencia\b', 'las pruebas de persistencia'),
 (r'\bpines de persistencia\b', 'pruebas de persistencia'),
 (r'\blos pines\b', 'las pruebas'),
 (r'\bpines\b', 'pruebas'),
 (r'prefijo chk-', 'prefijo identificable'),
 (r'base chk-', 'base de prueba'),
 (r'\bchk-', 'prueba '),
 (r'odd/tasks/?', 'los documentos de diseno del proyecto'),
 (r'docs/backlog\.md', 'el registro de requisitos del proyecto'),
 (r'\bdocs/', 'la documentacion del proyecto '),
 (r'\(Keystore \+ MMKV\)', '(almacenamiento seguro del sistema y almacenamiento local)'),
 (r'\bSuerte\b', 'Bateria de pruebas'),
 (r'\bSuites\b', 'Baterias de pruebas'),
 (r'\(-Pbinario=adulto\|familiar\)', '(variante adulto o familiar)'),
 (r'\bsuites\b', 'baterias de pruebas'),
 (r'\bsuite\b', 'bateria de pruebas'),
 (r'\bSuite\b', 'Bateria de pruebas'),
 (r'\bTokens\b', 'Codigos'),
 (r'\btokens\b', 'codigos'),
 (r'\bToken\b', 'Codigo'),
 (r'\btoken\b', 'codigo'),
 (r'que se guardan hasheados', 'que se guardan como resumen criptografico'),
 (r'guardados hasheados', 'guardados como resumen criptografico'),
 (r'sensibles hasheados', 'sensibles resumidos criptograficamente'),
 (r'\bhashead[oa]s?\b', 'resumido criptograficamente'),
 (r'\brealtime\b', 'en tiempo real'),
 (r'run 49432790226', 'la ejecucion registrada'),
 (r'\bbuild local\b', 'compilacion local'),
 (r'\bEl Product Backlog\b', 'La lista de requisitos del producto'),
 (r'\bel Product Backlog\b', 'la lista de requisitos del producto'),
 (r'\bdel Product Backlog\b', 'de la lista de requisitos del producto'),
 (r'\bal Product Backlog\b', 'a la lista de requisitos del producto'),
 (r'\bProduct Backlog\b', 'lista de requisitos del producto'),
 (r'commits Convencionales', 'confirmaciones de codigo con formato convencional'),
 (r'\bmockups\b', 'maquetas de pantalla'),
 (r'produce dos binarios Android con flavors de Gradle \(-Pbinario=adulto\|familiar\)', 'produce dos aplicaciones instalables Android con dos variantes de compilacion (adulto y familiar)'),
 (r'\bdos binarios Android\b', 'dos aplicaciones instalables Android'),
 (r'un servidor VPS', 'un servidor virtual'),
 (r'El binario del adulto mayor y el del familiar', 'El paquete del adulto mayor y el del familiar'),
 (r'\bbinarios separados\b', 'aplicaciones separadas'),
 (r'\bbinarios?\b', 'paquetes de instalacion'),
 (r'\bBackend\b', 'Servidor'),
 (r'\bbackend\b', 'servidor'),
 (r'\bde servidor\b', 'del servidor'),
 (r'\bCI\b', 'integracion continua'),
]

FIXES = [
 (17, 'del producto poblado por treinta historias', 'del producto poblada por treinta historias'),
 (17, '118 baterías de pruebas de pruebas', '118 baterías de pruebas'),
 (17, 'más de 850 casos de prueba', '910 casos de prueba'),
 (87, 'dos puntos de entrada independientes (index.adulto.js / index.familiar.js)', 'dos puntos de entrada independientes, uno por aplicación'),
 (211, 'Gates de integración continua', 'Controles de integración continua'),
 (72, 'nueve módulos —auth, seniors, pairing, network, activities, logbook, sos, location y device—, cada uno con tres capas: domain/ (entidades y reglas), application/ (casos de uso y puertos) e infrastructure/ (adaptadores Mongoose, rutas Express)',
      'nueve módulos —autenticación, perfiles, vinculación, red de cuidadores, actividades, bitácora, emergencias, ubicación y dispositivo—, cada uno con tres capas: dominio (entidades y reglas), aplicación (casos de uso y puertos) e infraestructura (adaptadores de persistencia y rutas HTTP)'),
 (120, 'servidor multi-stage detrás de nginx', 'servidor construido en varias etapas detrás de nginx'),
 (120, 'el push a la rama prod reconstruye los contenedores en el VPS', 'cada envio a la rama de produccion reconstruye los contenedores en el servidor virtual'),
 (123, 'desde la rama prod', 'desde la rama de produccion'),
 (198, 'en cada push a la rama prod', 'en cada envio a la rama de produccion'),
 (198, 'en verde (la ejecución registrada, 19 s', 'en verde (19 s'),
 (211, 'condición de merge', 'condición de integración'),
 (217, '(push FCM)', '(notificaciones push con Firebase Cloud Messaging)'),
]

OVR = {
 89: 'Figura 4. Dos aplicaciones, una base. Fuente: elaboración propia.',
 136: 'Figura 6. Pruebas del servidor en verde. Fuente: ejecución de las pruebas contra la base real.',
 138: 'Figura 7. Baterías de pruebas de las aplicaciones en verde. Fuente: ejecución de las pruebas de las aplicaciones.',
 243: 'Figura 27. Verificación de tipos del servidor y de las aplicaciones. Fuente: resultado de la verificación de tipos en los dos proyectos.',
 207: 'Notificaciones push con Firebase Cloud Messaging como siguiente incremento: el contrato del canal de notificaciones ya está definido y hoy su única entrega es el registro en el servidor; el proyecto de Firebase y su implementación cierran el aviso con la aplicación cerrada. El trabajo consiste en implementar ese canal contra el servicio de mensajería, registrar el identificador del dispositivo y cargar la credencial del proyecto de Firebase en el entorno desplegado; con eso, las alertas SOS, las alertas de omisión y los avisos de desconexión llegarían con la aplicación cerrada, que es el único caso que hoy depende del canal en tiempo real.',
 221: 'Anexo A. Contratos de la interfaz HTTP del servidor, con el inventario de rutas por módulo.',
 222: 'Anexo B. Corridas completas de las pruebas automatizadas (Figuras 6, 7 y 28).',
 223: 'Anexo C. Manual de despliegue y operación del sistema.',
 224: 'Anexo D. Capturas ampliadas de las pantallas de ambas aplicaciones.',
 225: 'Anexo E. Evaluación de accesibilidad, facilidad de aprendizaje y protección contra errores (objetivo 4), con sus dos instrumentos y sus resultados.',
}

# acentos que el mapa de reemplazo escribe sin tilde
ACENTOS = {
 'composicion':'composición','comprobacion':'comprobación','version de sesion':'versión de sesión',
 'replicas':'réplicas','compilacion':'compilación','automatico':'automático','conmutacion':'conmutación',
 'verificacion de tipos':'verificación de tipos','ejecucion':'ejecución','diseno':'diseño',
 'documentacion':'documentación','Bateria':'Batería','baterias':'baterías','bateria':'batería',
 'Codigos':'Códigos','codigos':'códigos','Codigo':'Código','criptografico':'criptográfico',
 'criptograficamente':'criptográficamente','instalacion':'instalación','integracion':'integración',
 'aplicacion':'aplicación','envio':'envío','produccion':'producción',
}

def acentos(t):
    for k, v in ACENTOS.items():
        t = re.sub(r'\b' + re.escape(k) + r'\b', v, t)
    return t

bs = json.load(open('bloques.json', encoding='utf-8'))
nuevos_p, nuevos_t, avisos = {}, {}, []

def aplicar(t):
    for pat, rep in REG:
        t = re.sub(pat, rep, t)
    return acentos(t)

for i, b in enumerate(bs):
    if b['k'] == 'p':
        if i in EXCLUDE or b.get('img') or b['style'].startswith('Cover'):
            continue
        orig = b['text']
        if i in OVR:
            new = OVR[i]
        else:
            new = aplicar(orig)
            for j, old, rep in FIXES:
                if j == i:
                    if old not in new:
                        avisos.append('FIX no encontrado en %d: %s' % (i, old[:70]))
                    new = new.replace(old, rep)
        if new != orig:
            nuevos_p[str(i)] = new
    elif b['k'] == 't':
        rows2 = [[acentos(aplicar(c)) for c in row] for row in b['rows']]
        if rows2 != b['rows']:
            nuevos_t[str(i)] = rows2

# correccion puntual de cifra en el abstract en ingles (unico cambio alli)
for i, b in enumerate(bs):
    if b['k'] == 'p' and i in EXCLUDE:
        t = nuevos_p.get(str(i), b['text'])
        t2 = t.replace('over 850 test cases', '910 test cases')
        if t2 != t:
            nuevos_p[str(i)] = t2

# --- POST: cifras de prueba y mapa actualizados tras el rediseno (aplica a TODO, inclusive el abstract y las tablas)
POST = [
 ('118 baterías de pruebas', '121 baterías de pruebas'),
 ('118 baterías', '121 baterías'),
 ('118 test suites', '121 test suites'),
 ('118 suites', '121 suites'),
 ('1.378', '1.435'),
 ('(20,2 s)', '(26,9 s)'),
 ('20,2 segundos', '26,9 segundos'),
 ('(OpenStreetMap sobre react-native-maps)', '(teselas de OpenStreetMap con Leaflet en un WebView)'),
]

for i, b in enumerate(bs):
    if b['k'] == 'p':
        cur = nuevos_p.get(str(i), b['text'])
        n2 = cur
        for a, rep in POST:
            n2 = n2.replace(a, rep)
        if n2 != cur:
            nuevos_p[str(i)] = n2
    elif b['k'] == 't':
        rows = nuevos_t.get(str(i), b['rows'])
        r2 = [[
            (lambda c: [__import__('functools').reduce(lambda x, kv: x.replace(*kv), POST, c)][0])(c)
            for c in row] for row in rows]
        if r2 != rows:
            nuevos_t[str(i)] = r2

json.dump({'p': nuevos_p, 't': nuevos_t}, open('reescritura.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)
print('parrafos reescritos:', len(nuevos_p), '| tablas reescritas:', len(nuevos_t))
for a in avisos: print('  !!', a)

JERGA = ['backend','Backend','suite','Suite','replica set','token','Token','realtime','Vertical Slicing','composition root','requireRole','sessionVersion','healthcheck','flavor','workflow','failover','typecheck','tsc --noEmit','npm test','npx jest','pines','chk-','odd/tasks','docs/','MMKV','Product Backlog','mockups','VPS','binario','Suerte','merge','push a la rama','hashead']
quedan = {}
for i, b in enumerate(bs):
    if b['k'] == 'p':
        if i in EXCLUDE or b['style'].startswith('Cover'): continue
        txt = nuevos_p.get(str(i), b['text'])
    else:
        txt = '\n'.join(' | '.join(r) for r in nuevos_t.get(str(i), b['rows']))
    for t in JERGA:
        n = len(re.findall(re.escape(t), txt))
        if n: quedan.setdefault(t, []).append(i)
print('--- jerga que queda ---')
for t, ids in sorted(quedan.items()): print('  %s: %d bloques %s' % (t, len(ids), ids[:10]))
malos = []
for k, new in nuevos_p.items():
    old = bs[int(k)]['text']
    if set(re.findall(r'\d+', old)) != set(re.findall(r'\d+', new)):
        malos.append(int(k))
print('--- bloques donde cambio el conjunto de numeros ---', malos)
