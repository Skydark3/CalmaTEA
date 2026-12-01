# FASE 10 — Revisión final de preflight

Fecha: 17/11/2026, America/Bogota.
Dictamen: **APTO para solicitar autorización separada de despliegue**.
No autoriza publicación, activación de funcionalidades ni pruebas que escriban en producción.

## 1. Integridad

El paquete tools/phase10-preflight-2026-11-01/ permanece intacto.
Se ejecutó su verificador existente, sin regenerar su manifiesto ni sus copias:

- 38 archivos rastreados coinciden con el manifiesto, incluidos servicios críticos,
  flags, configuración, evidencia histórica y las copias candidatas.
- 8 archivos del respaldo verificados.
- SHA-256 de manifest.json coincide con manifest.sha256:
  dfe213b2fbd8a2e9b67bab793ce7e029a60d55f9e5eef49394fb06e7de15c737.
- Firebase CLI 15.32.1, Node v22.19.0; launcher, entrada, ejecutable y huella
  lib/package.json (885 archivos) coinciden con el paquete.
- Configuraciones acotadas a (default), sin hooks ni Functions:
  firebase.indexes.json, firebase.rules.json y firebase.rollback.json.

Hashes de contenido:

| Artefacto | SHA-256 |
| --- | --- |
| Reglas publicadas/respaldo | d3d6661464da65f0101bbc1304e1c452527f57d59216be8ec4e52d8cfe77029e |
| Reglas candidatas | 5eb5bc27e86afb3d5509bd6d5ace1beacb1de0f8bf4106c3b558434a0afb089f |
| Índices candidatos | 0851e25b02ee6d4084a3f0b2836e298bb96b3d3cd0ac8a877ab135b2a02480d7 |

La raíz firestore.rules/firestore.indexes.json coincide byte a byte con el candidato.
No se utiliza el candidato histórico anterior a la corrección de integridad.

## 2. Estado publicado y diferencias

Consulta real por ADC y GET de metadatos solamente, registrada en
published-readonly.json. No se consultaron documentos de aplicación.
Fecha de lectura: 17/11/2026 23:26:42 Colombia.
Release estable en las lecturas inicial/final:
ruleset e906613f-fbdc-43c0-abbc-d548cfeeac45, publicado el 08/10/2026.
Fuente y política de índices de campo coinciden con el respaldo. No hay índices
compuestos publicados.

Cambios exactos del candidato:

- users, psychologists, children y therapies: bloques sin cambios.
- activities: tipo inmutable al actualizar y denegación de borrado físico.
  Se mantienen create/read, ownership y cancelación; no se amplían lecturas infantiles.
- sessions: inicio y cierre propios vinculados, campos inmutables y timestamps de
  servidor; cierre completed requiere resultado y liberación atómica del bloqueo.
- activityResults: creación única con ID=sessionId, sesión cerrada en la misma
  operación, tipo/vínculos coherentes y métricas de esquema permitido. Sin update/delete.
- activeExecutionSessions: un documento por childId; get propio; list/update
  denegados; creación vinculada a sesión; eliminación solo para su sesión terminal
  o cerrada atómicamente. Un segundo dispositivo no puede reemplazar el bloqueo.
- El verificador de proyección no encontró otros cambios de permisos.

Único índice compuesto previsto y actualmente ausente:

    sessions / COLLECTION:
    psychologistId ASC, childId ASC, startedAt DESC

fieldOverrides permanece vacío.

## 3. Compatibilidad con implementación actual

| Componente | Evaluación |
| --- | --- |
| Inicio y bloqueo | Sesión y lock se crean en una transacción; la primera conserva el bloqueo |
| Recuperación | Misma actividad/cuenta recupera sessionId; otra actividad requiere confirmación antes de interrumpir |
| Finalización | Actualiza sesión, crea resultado con ID=sessionId y elimina el lock correspondiente en la misma transacción |
| Interrupción | Cierra sesión y libera solo su lock; no sobrescribe bloqueos más recientes |
| Reintentos | Cierre ya consolidado verifica el resultado; no crea otro resultado |
| Cancelación administrativa | Una sesión legítima puede cerrarse sin lectura infantil de una actividad ya oculta |
| Historial | Owner+childId, startedAt DESC, página de 20 y cursor; cubierto por el índice declarado |
| Métricas | Cuatro count() acotados al propietario, permisos compatibles; son descriptivas |
| Preview | Adaptadores efímeros independientes; no requieren las tres colecciones nuevas |
| Corrección Motor | Patch de configuration, sin updatedAt; no cambia tipo/referencias, compatible con la validación de activities del candidato |

Los archivos críticos ya rastreados por el manifiesto permanecen idénticos.
El nuevo método Motor no formaba parte de ese manifiesto: se revisó por separado.
Su integración nativa contra las reglas publicadas respaldadas ya aprobó
(tools/motor-config-emulator/REPORT.md); se reutilizó esa evidencia, no se repitió.
El candidato solo endurece tipo/borrado en activities; el patch Motor no afecta
esos campos. No requiere un índice ni modificar reglas.

## 4. Pruebas ejecutadas en esta revisión

- Verificador local del paquete y comprobación del hash de su manifiesto: aprobados.
- Verificadores offline de metadatos: **10/10**.
- Firestore Rules, candidato exacto: **32/32**.
- E2E focalizados, demo-calmatea-local exclusivamente:
  - Bloqueo, recuperación y concurrencia: **17/17**, incluido cierre de los ocho
    motores después de completed/cancelled por el profesional y reintentos.
  - Historial profesional: **1/1**.
  - Métricas: **1/1**.
  - Flujo integral niño → sesión/resultado → historial → conteos: **1/1**.
  - Total E2E: **20 casos**, cuatro suites.
- Salida final emulators:exec: **0**; emuladores apagados, cero listeners restantes.
- Cero advertencias de límites de expresiones/accesos identificadas en el log.
  Los permission-denied de las pruebas negativas son esperados, no fallos.

Evidencia: emulator-tests.log.
SHA-256: 6e677383dee1396fdf57ded162f9f8b6cbbf99a8057fdcac2980a3618d2ede4d.

No se repitieron toda la suite Flutter, los doce E2E completos ni Android:
no hubo cambios Dart, en motores, servicios críticos, flags o reglas.
Las pruebas usaron únicamente fixtures transitorios dentro del emulador; no se
crearon cuentas/pacientes/terapias/actividades reales.
No se recompiló ni reinstaló la app existente.

## 5. Riesgos y límites

1. El índice no está publicado y el emulador no certifica índices, cuotas, latencia
   ni propagación reales. Debe alcanzar READY antes de las reglas y lecturas nuevas.
2. Los cuatro count() son consultas independientes, no una instantánea atómica.
   El agregador comprueba no negatividad y suma de estados, reintenta una vez y
   muestra error si persiste incoherencia. Puede existir desfase transitorio aun
   con suma coherente: no presentar estas métricas como exactitud clínica instantánea.
3. Recuperar una sesión no equivale a recuperar cada interacción/progreso visual.
   Los locks inconsistentes bloquean de forma controlada; no hay TTL o limpieza masiva.
4. Un corte con respuesta ambigua exige lectura/reconciliación; no repetir con un
   ID nuevo ni borrar el lock sin verificar la sesión correspondiente.
5. Las métricas proceden del cliente autenticado. Las reglas validan identidad,
   vínculos y esquema; no certifican una ejecución clínica ni evidencia antifraude.
6. Rollback al respaldo restaura también permisos antiguos de activities que
   permitían cambiar tipo y borrar físicamente. Este intercambio debe aceptarse
   expresamente; no confundir rollback exacto con un candidato endurecido alternativo.
7. El respaldo es de reglas/índices, no de documentos. No promete recuperación de
   datos borrados. Este plan no borra ni modifica datos.
8. ADC de lectura no demuestra IAM de despliegue. Cualquier cambio de release,
   índices, CLI o archivos exige parar y renovar revisión antes de publicar.
9. La huella CLI congelada no incluye todas sus dependencias transitivas.
10. No se inspeccionó el contenido de sesiones/locks reales en esta tarea; no se
    afirma que esas colecciones estén vacías. La prueba controlada requerirá
    autorizar lecturas/escrituras concretas sobre el paciente ficticio.

## 6. Secuencia propuesta — NO ejecutada

Todo comando deploy y toda activación/prueba real necesitan autorización adicional.
Desde C:/TEA, usar solo las configuraciones congeladas, nunca deploy genérico.

1. Confirmar alcance y responsables; preservar el respaldo y el build Preview seguro.
   Repetir verify-local y read-published --preflight inmediatamente antes de publicar.

    node tools/phase10-preflight-2026-11-01/verify-local.cjs
    node tools/phase10-preflight-2026-11-01/read-published.cjs --preflight

2. Publicar exclusivamente el índice aprobado, sin force ni eliminaciones:

    firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-preflight-2026-11-01/firebase.indexes.json --only firestore:indexes --non-interactive

3. Esperar y comprobar READY por GET. No avanzar por el mero éxito de deploy.
   Si hay índices adicionales, NEEDS_REPAIR o drift, detenerse.

    node tools/phase10-preflight-2026-11-01/read-published.cjs --ready

4. Con el índice READY, publicar exclusivamente las reglas candidatas:

    firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-preflight-2026-11-01/firebase.rules.json --only firestore:rules --non-interactive

5. Verificar fuente exacta, proyecto/base, índice READY y política de campo:

    node tools/phase10-preflight-2026-11-01/read-published.cjs --candidate

6. Solicitar otra autorización para un Debug controlado en Medium_Phone_API_37.0
   y para sus escrituras de sesiones/resultados/locks. Usar solo las cuentas y
   el paciente ficticio existentes, login manual y actividades ya autorizadas.
   Sin crear cuentas/pacientes/terapias/actividades.
7. Activación gradual, no automática al desplegar: ejecución persistente con Preview
   desactivado; después historial y métricas de manera independiente. No publicar
   release ni distribuir de forma general. No activar nada en esta revisión.

## 7. Recuperación propuesta — NO ejecutada

- Detener nuevos ensayos persistentes y volver a un build Preview seguro.
- Si es seguro y está autorizado, cerrar explícitamente sesiones controladas
  pendientes antes de revocar permisos. No usar limpiezas masivas ni timestamps
  del cliente para forzar cierres.
- Ante urgencia, revocar con rollback exacto de reglas, conservando documentos y
  locks para revisión posterior. Habrá sesiones que no podrán cerrarse mientras
  estén vigentes las reglas antiguas; no fingir que fueron interrumpidas.
- La autorización de rollback deberá reconocer los permisos legacy restaurados.

    node tools/phase10-preflight-2026-11-01/verify-local.cjs
    firebase.cmd deploy --project calmatea-4c781 --config C:/TEA/tools/phase10-preflight-2026-11-01/firebase.rollback.json --only firestore:rules --non-interactive
    node tools/phase10-preflight-2026-11-01/read-published.cjs --rollback

- No eliminar el índice aditivo ni borrar resultados, sesiones o bloqueos.
- Reanudar solo tras diagnóstico, revisión y nueva autorización; comparar siempre
  el contenido/hash del ruleset, no asumir que conserva el mismo identificador.

## 8. Criterios para cerrar FASE 10

1. Publicación autorizada: reglas candidatas exactas e índice requerido READY.
2. Los ocho motores, con las cuentas existentes, completan persistencia real:
   una sesión completed, un resultado ID=sessionId con métricas válidas y
   eliminación únicamente de su lock; sin modificar actividad/paciente/terapia.
3. Interrupción confirmada, reinicio/proceso terminado y recuperación reutilizan
   la sesión; otra actividad no desplaza el primer lock sin confirmación.
4. Concurrencia y reintentos reales no generan resultados duplicados ni liberan
   un lock nuevo; conectividad ambigua se reconcilia mediante lectura.
5. Cancelación/completed administrativa durante ejecución permite cerrar la sesión
   legítima, pero no iniciar una nueva sobre una actividad retirada.
6. Historial muestra solo sesiones/resultados propios, orden y paginación correctos.
   Métricas reflejan lo persistido y gestionan desfases/errores sin datos ficticios.
7. Controles negativos de aislamiento autorizados sin usar pacientes reales:
   otros pacientes/profesionales y cuentas sin vínculo no acceden ni escriben.
8. Privacidad comprobada: resultados sin notas/respuestas sensibles innecesarias,
   sin IDs/credenciales/datos clínicos en logs de validación.
9. Preview conserva ausencia de escrituras y la reversión está disponible.
10. Informe final con IDs técnicos de pruebas, resultados exactos, limitaciones
    aceptadas y aprobación del usuario. La tablet Lenovo y FASE 11 siguen fuera
    de esta autorización; cualquier validación posterior requiere su propio alcance.

## 9. Alcance de los cambios locales

Solo se añadieron este informe/evidencia, el runner de pruebas focalizadas y
firebase.phase10-review-emulator.json. El paquete congelado, código Dart, flags,
reglas e índices originales no se alteraron. Metadatos reales: solo GET.
No se desplegó ni activó nada y no hubo escrituras en documentos de producción.
